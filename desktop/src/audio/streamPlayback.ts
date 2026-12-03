import type { DemuxedAudio } from './audioDemux';
import type { StreamDecoderEvent, StreamDecoderRequest, StreamMedia } from './streamDecoder.worker';

/**
 * Gap-free playback for files too long to decode whole (bufferPlayback.ts caps that at
 * 15 min / 60 MB - a two-hour recording would be ~2.5 GB of samples).
 *
 * The file is split into packets up front (audioDemux.ts), and a WebCodecs AudioDecoder in
 * a worker (streamDecoder.worker.ts) decodes a few seconds ahead of the playhead. Each
 * couple of seconds of output becomes an AudioBuffer, scheduled to start exactly where the
 * previous one ends, so the audio is continuous while only ~12 s of it sits in memory.
 * Like BufferPlayback it feeds the DSP graph and never touches the <audio> element, whose
 * reads drop audio on WebKitGTK.
 *
 * Play, seek and speed changes start a fresh run of the decoder at the new position;
 * pause stops it.
 *
 * A song still downloading (in-app YouTube in the Linux window) starts from its first part and
 * `grow`s as the rest arrives; the decoder waits at the end of what is there (audit I3). A seek
 * into a part that hasn't arrived waits there and calls `onWait`; the player can then fetch that
 * part on its own and `replace` the media with it - media that starts partway into the song.
 */

/** Decoded and scheduled ahead of the playhead; covers main-thread stalls and throttled timers. */
const AHEAD_S = 12;
const START_LEAD_S = 0.05;

let worker: Worker | null = null;
let nextId = 0;
const handlers = new Map<number, (e: StreamDecoderEvent) => void>();

const decoderWorker = (): Worker => {
  if (worker) return worker;
  worker = new Worker(new URL('./streamDecoder.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<StreamDecoderEvent>) => {
    const key = e.data.type === 'probed' ? e.data.probe : e.data.run;
    handlers.get(key)?.(e.data);
  };
  return worker;
};

const send = (request: StreamDecoderRequest, transfer: Transferable[] = []) => {
  decoderWorker().postMessage(request, transfer);
};

const decoderConfig = (media: DemuxedAudio): AudioDecoderConfig => {
  return {
    codec: media.codec,
    sampleRate: media.sampleRate,
    numberOfChannels: media.channels,
    ...(media.description ? { description: media.description } : {}),
  };
};

/** Whether the worker can decode this file (WebCodecs, and this codec, in this WebKit). */
export const canStream = (media: DemuxedAudio): Promise<boolean> => {
  if (typeof Worker === 'undefined' || typeof AudioDecoder === 'undefined') return Promise.resolve(false);
  const probe = ++nextId;
  return new Promise((resolve) => {
    handlers.set(probe, (e) => {
      handlers.delete(probe);
      resolve(e.type === 'probed' && e.supported);
    });
    try {
      send({ type: 'probe', probe, config: decoderConfig(media) });
    } catch {
      handlers.delete(probe);
      resolve(false);
    }
  });
};

/** One continuous run of decoding and scheduling, from a start position. */
class Run {
  private readonly id = ++nextId;
  /** Context time the next chunk starts at; null until the first one is scheduled. */
  private nextWhen: number | null = null;
  private readonly segments: { when: number; offset: number; duration: number; source: AudioBufferSourceNode }[] = [];
  private playing = 0;
  private drained = false;
  private stopped = false;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    media: number,
    private readonly target: number,
    private readonly rate: number,
    private readonly onEnd: () => void,
    private readonly onError: (message: string) => void,
  ) {
    handlers.set(this.id, (e) => this.handle(e));
    send({ type: 'start', media, run: this.id, target, contextRate: ctx.sampleRate });
    this.timer = setInterval(() => this.need(), 1000);
    this.need();
  }

  position(): number {
    const now = this.ctx.currentTime;
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const s = this.segments[i];
      if (s.when <= now) return s.offset + Math.min(s.duration, (now - s.when) * this.rate);
    }
    return this.segments[0]?.offset ?? this.target;
  }

  /** Ask the worker for audio up to AHEAD_S past the playhead. */
  private need() {
    if (!this.stopped && !this.drained) send({ type: 'need', run: this.id, until: this.position() + AHEAD_S });
  }

  private handle(e: StreamDecoderEvent) {
    if (this.stopped) return;
    if (e.type === 'chunk') this.schedule(e.planes, e.sampleRate, e.offset);
    else if (e.type === 'end') {
      this.drained = true;
      if (this.playing === 0) this.finish();
    } else if (e.type === 'error') {
      this.stop();
      this.onError(e.message);
    }
  }

  private schedule(planes: Float32Array<ArrayBuffer>[], sampleRate: number, offset: number) {
    const frames = planes[0].length;
    const buffer = this.ctx.createBuffer(planes.length, frames, sampleRate);
    planes.forEach((samples, c) => buffer.copyToChannel(samples, c));

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = this.rate;
    source.connect(this.out);

    const now = this.ctx.currentTime;
    // First chunk, or decoding fell behind: start just ahead of now, on a sample boundary.
    if (this.nextWhen === null || this.nextWhen < now + 0.005) {
      this.nextWhen = Math.ceil((now + START_LEAD_S) * this.ctx.sampleRate) / this.ctx.sampleRate;
    }
    const when = this.nextWhen;
    const duration = frames / sampleRate;
    this.segments.push({ when, offset, duration, source });
    this.nextWhen = when + duration / this.rate;
    this.playing++;
    source.onended = () => {
      this.playing--;
      // Keep the one that just ended while nothing newer has started: position() needs it.
      while (this.segments.length > 1 && this.segments[1].when <= this.ctx.currentTime) this.segments.shift();
      if (this.drained && this.playing === 0) this.finish();
      else this.need();
    };
    source.start(when);
  }

  private finish() {
    if (this.stopped) return;
    this.stop();
    this.onEnd();
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.timer);
    handlers.delete(this.id);
    send({ type: 'stop', run: this.id });
    for (const { source } of this.segments) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Not started yet.
      }
      source.disconnect();
    }
    this.segments.length = 0;
  }
}

const streamMedia = (media: DemuxedAudio, complete: boolean): { data: StreamMedia; buffers: ArrayBuffer[] } => {
  const data: StreamMedia = {
    config: decoderConfig(media),
    codec: media.codec,
    bytes: media.bytes as Uint8Array<ArrayBuffer>,
    offsets: media.offsets as Uint32Array<ArrayBuffer>,
    sizes: media.sizes as Uint32Array<ArrayBuffer>,
    starts: media.starts as Float64Array<ArrayBuffer>,
    count: media.count,
    duration: media.duration,
    complete,
  };
  const buffers = new Set<ArrayBuffer>([data.bytes.buffer, data.offsets.buffer, data.sizes.buffer, data.starts.buffer]);
  return { data, buffers: [...buffers] };
};

/** Same surface as BufferPlayback, so player.ts can drive either. */
export class StreamPlayback {
  private readonly gain: GainNode;
  /** Crossfades ramp this one; `gain` is the user's volume. */
  private readonly fader: GainNode;
  /** The file's id in the worker, which holds its packets. */
  private readonly mediaId = ++nextId;
  private readonly length: number;
  /** Where the media starts: 0, or partway in for a stretch fetched for a seek. */
  private from: number;
  /** Where the media ends (seconds into the song); less than `length` while it downloads. */
  private available: number;
  /** The media runs to the end of the song. */
  private complete: boolean;
  private run: Run | null = null;
  private offset = 0;
  private rate = 1;
  private finished = false;
  private wantPlaying = false;
  private starting: Promise<void> | null = null;
  private disposed = false;
  /** A position outside the media (a resume point, a seek): playing waits until it's here. */
  private startAt: number | null = null;
  private readonly onWait?: () => void;

  /**
   * Hands `media`'s buffers to the worker: they're unusable here afterwards. `downloading`:
   * `media` is the first part of a file still arriving, `totalSeconds` long once it's all here;
   * `onWait` is told when a position outside the media is asked for.
   */
  constructor(
    private readonly ctx: AudioContext,
    input: AudioNode,
    media: DemuxedAudio,
    private readonly onEnded: () => void,
    private readonly onError: (message: string) => void,
    downloading?: { totalSeconds: number; onWait?: () => void },
  ) {
    this.gain = ctx.createGain();
    this.fader = ctx.createGain();
    this.gain.connect(this.fader);
    this.fader.connect(input);
    this.complete = !downloading;
    this.from = media.count ? media.starts[0] : 0;
    this.available = media.duration;
    this.length = downloading ? Math.max(downloading.totalSeconds, media.duration) : media.duration;
    this.onWait = downloading?.onWait;
    const { data, buffers } = streamMedia(media, this.complete);
    send({ type: 'open', media: this.mediaId, data }, buffers);
  }

  /**
   * More of the downloading file: the same media as before with packets added at the end.
   * `complete` once it reaches the end of the song.
   */
  grow(media: DemuxedAudio, complete: boolean): void {
    if (this.disposed || this.complete) return;
    this.complete = complete;
    this.available = media.duration;
    const { data, buffers } = streamMedia(media, complete);
    send({ type: 'grow', media: this.mediaId, data }, buffers);
    if (this.startAt !== null && this.has(this.startAt)) {
      this.offset = Math.min(this.startAt, this.available);
      this.startAt = null;
      if (this.wantPlaying) void this.play();
    }
  }

  /**
   * Other media in place of this one: another stretch of the song, for a position the current one
   * doesn't hold. Carries on from where it was (or the position it waits for), playing or not.
   */
  replace(media: DemuxedAudio, complete: boolean): void {
    if (this.disposed) return;
    const at = this.startAt ?? this.currentTime;
    this.run?.stop();
    this.run = null;
    this.complete = complete;
    this.from = media.count ? media.starts[0] : 0;
    this.available = media.duration;
    const { data, buffers } = streamMedia(media, complete);
    send({ type: 'open', media: this.mediaId, data }, buffers);
    this.place(at);
  }

  /** Whether `seconds` can play from the media now (within a second of its end while it grows). */
  private has(seconds: number): boolean {
    return seconds >= this.from && (this.complete || seconds <= this.available - 1);
  }

  /** Play was pressed, but the start position hasn't downloaded yet. */
  get waiting(): boolean {
    return this.startAt !== null && this.wantPlaying;
  }

  /** The position waited for (playing or paused), or null. */
  get wanted(): number | null {
    return this.startAt;
  }

  /** Seconds that can play now: the whole song once downloaded. */
  get playable(): number {
    return this.complete ? this.length : this.available;
  }

  get duration(): number {
    return this.length;
  }

  get paused(): boolean {
    return !this.run;
  }

  get ended(): boolean {
    return this.finished;
  }

  get currentTime(): number {
    return this.run ? Math.min(this.duration, this.run.position()) : this.offset;
  }

  play(): Promise<void> {
    this.wantPlaying = true;
    if (this.run) return Promise.resolve();
    // A start still under way may have given up (it was waiting for a position that has since
    // arrived): try again once it's done.
    if (this.starting) return this.starting.then(() => (this.run || !this.wantPlaying ? undefined : this.play()));
    this.starting = this.start().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  private async start(): Promise<void> {
    if (this.finished || this.offset >= this.duration) {
      // Played to the end: again from the top, which a stretch from partway in doesn't hold.
      this.finished = false;
      this.place(0, false);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    if (!this.wantPlaying || this.run || this.disposed || this.startAt !== null) return;
    if (this.ctx.state !== 'running')
      throw new DOMException('Audio is blocked until you press play', 'NotAllowedError');
    const run: Run = new Run(
      this.ctx,
      this.gain,
      this.mediaId,
      this.offset,
      this.rate,
      () => {
        if (this.run !== run) return;
        this.run = null;
        this.offset = this.duration;
        this.finished = true;
        this.wantPlaying = false;
        this.onEnded();
      },
      (message) => {
        if (this.run !== run) return;
        this.offset = run.position();
        this.run = null;
        this.wantPlaying = false;
        this.onError(message);
      },
    );
    this.run = run;
  }

  pause(): void {
    this.wantPlaying = false;
    if (!this.run) return;
    this.offset = this.currentTime;
    this.run.stop();
    this.run = null;
  }

  /**
   * While the song downloads, a position outside what has arrived (a click far along the waveform,
   * fast-forward on a long song, a resume point) goes there and waits for that part, rather than
   * landing just before the end of what's here - which looked like the seek did nothing.
   */
  seek(seconds: number): void {
    const playing = this.wantPlaying;
    this.pause();
    this.finished = false;
    this.wantPlaying = playing;
    this.place(seconds);
  }

  /**
   * Moves to `seconds` with nothing running, waiting there when the media doesn't hold it, and
   * plays from there if it was playing (`resume`).
   */
  private place(seconds: number, resume = true): void {
    const target = Math.max(0, Math.min(seconds, this.duration));
    this.offset = target;
    this.startAt = this.has(target) ? null : target;
    if (this.startAt !== null) this.onWait?.();
    if (resume && this.wantPlaying) void this.play();
  }

  setVolume(v: number): void {
    this.gain.gain.value = v;
  }

  /** Ramps the crossfade level (0..1) over `seconds`. */
  fadeTo(level: number, seconds: number): void {
    const t = this.ctx.currentTime;
    this.fader.gain.cancelScheduledValues(t);
    this.fader.gain.setValueAtTime(this.fader.gain.value, t);
    this.fader.gain.linearRampToValueAtTime(level, t + Math.max(0.01, seconds));
  }

  /** Playback speed. Unlike the element's, this also shifts pitch. */
  setRate(rate: number): void {
    if (rate === this.rate) return;
    const position = this.currentTime;
    this.rate = rate;
    if (this.run) this.seek(position);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.wantPlaying = false;
    this.run?.stop();
    this.run = null;
    this.gain.disconnect();
    this.fader.disconnect();
    send({ type: 'close', media: this.mediaId });
  }
}
