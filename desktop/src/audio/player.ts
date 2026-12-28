import { filesystem } from '@neutralinojs/lib';
import { api } from '../api/api';
import { demuxAudio, demuxWebmSpan, webmCues, type DemuxedAudio, type WebmCue } from './audioDemux';
import { BufferPlayback } from './bufferPlayback';
import { canStream, StreamPlayback } from './streamPlayback';
import * as dsp from './dsp';
import { localLibrary, type LocalFileData } from '../storage/local';
import { API_QUALITY, getSettings } from '../storage/settings';
import { inAppYoutube, isInAppYoutubeAllowed } from '../youtube/inApp';
import { isGooglevideo, StreamDownloadError, streamCache, type CachedStreamEntry } from '../youtube/streamCache';
import { savedStreamFor } from '../storage/savedStreams';
import { curlFetchRange, downloadChunkUnderWay } from '../youtube/curlFetch';
import { songCache, songCacheKey } from './songCache';
import i18n from '../i18n';
import {
  DECODE_LOCAL_FILES,
  FADE_MS,
  FADE_S,
  MAX_DECODE_BYTES,
  MAX_DECODE_MS,
  PREPARE_BEFORE_END_S,
  PROGRESSIVE_POLL_MS,
  PROGRESSIVE_START_S,
  SEEK_AHEAD_S,
  SEEK_CHUNK_BYTES,
  SEEK_FETCH_GAP_BYTES,
  SEEK_FIRST_BYTES,
  VOLUME_KEY,
  absolute,
  loadFailure,
  playFailure,
  SAVED_STREAM_GONE,
  sameAlbum,
  sleep,
  storedVolume,
  type ResolvedStream,
} from './playerHelpers';

/**
 * Audio playback engine.
 *
 * Two slots, each with its own HTMLAudioElement (created lazily, the first inside the user
 * gesture that started playback - browsers block autoplay otherwise): the active one plays,
 * the standby one holds the next song once the app has said what that is (setNext), so it can
 * start the moment this one ends (gapless) or fade in over its last seconds (crossfade). With
 * both off, the next song's stream is still looked up ahead of time, so it starts quickly.
 *
 * Stream URLs from GET /tracks/:id/stream are time-limited and IP-bound (contract
 * section 8.2), so `expiresAt` is tracked and the url is re-requested on expiry or on a
 * media error rather than failing the track.
 *
 * In the Linux window, local files are decoded and played from memory instead (see
 * bufferPlayback.ts): WebKitGTK's <audio> drops audio at every ~64 KB it reads. Files too
 * long to decode whole are decoded a few seconds at a time (streamPlayback.ts). In-app YouTube
 * songs there start playing from the first part of their download (playWhileDownloading).
 */

export interface PlaybackStatus {
  trackId: string | null;
  playing: boolean;
  loading: boolean;
  positionMs: number;
  durationMs: number;
  /** True when the backend fell back to a muxed video stream because no adaptive audio existed. */
  muxed: boolean;
  error: string | null;
  /** 0..1 */
  volume: number;
}

type Listener = (s: PlaybackStatus) => void;
type Playback = BufferPlayback | StreamPlayback;

interface Slot {
  audio: HTMLAudioElement | null;
  /** The track when it plays through Web Audio; the element is idle meanwhile. */
  decoded: Playback | null;
  trackId: string | null;
  expiresAt: number;
  muxed: boolean;
  /** Standby only: loaded far enough to start at once. */
  ready: boolean;
  /** Bumped per load, so a slow answer for an older load is ignored. */
  token: number;
}

const newSlot = (): Slot => ({
  audio: null,
  decoded: null,
  trackId: null,
  expiresAt: 0,
  muxed: false,
  ready: false,
  token: 0,
});

const listeners = new Set<Listener>();
const endedListeners = new Set<() => void>();
const advanceListeners = new Set<(trackId: string) => void>();
const failedListeners = new Set<(trackId: string) => void>();

/** The active song couldn't load or play: the error is set, and the app may move on (autoSkip). */
const activeFailed = () => {
  const id = active.trackId;
  if (id) for (const fn of failedListeners) fn(id);
};

let active = newSlot();
let standby = newSlot();
/** The slot fading out during a crossfade. */
let fading: Slot | null = null;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;
/** What the app will play after the active track by itself, and the active track's album. */
let next: { id: string; album: string | null } | null = null;
let currentAlbum: string | null = null;
/** The standby's decoded track is scheduled to start where the active one ends. */
let gaplessScheduled = false;
/** A next song the standby couldn't load; it loads the usual way when its turn comes. */
let standbyFailed: string | null = null;

let loading = false;
let error: string | null = null;
/** Guards against a retry loop when the refreshed url fails too. */
let retriedForTrack: string | null = null;
/**
 * Where the active song goes once it can seek: the start it was asked for, or the second a stream
 * error cut it off at (kept for Retry if no stream is found). A seek meanwhile moves it; another
 * load (a new token) leaves it behind.
 */
interface PendingStart {
  slot: Slot;
  token: number;
  positionMs: number;
  /** Its failed stream is being looked up again, and the element still holds the dead one. */
  reloading: boolean;
  /** While reloading: whether it plays once it's back. Pause and play change it. */
  playing: boolean;
}
let pendingStart: PendingStart | null = null;

/** The pending start, if it is still for what the active slot is loading. */
const startOfActive = (): PendingStart | null =>
  pendingStart?.slot === active && pendingStart.token === active.token ? pendingStart : null;

/** The song being looked up again after a stream error; null when none is. */
const reloadOfActive = (): PendingStart | null => {
  const start = startOfActive();
  return start?.reloading ? start : null;
};
/** The element emits timeupdate on its own; a decoded track needs a clock for it. */
let ticker: ReturnType<typeof setInterval> | null = null;

/** The quick fade running now (pause, or the old song before a skip) and what follows it. */
let pendingFadeTimer: ReturnType<typeof setTimeout> | undefined;
let pendingFadeAction: (() => void) | null = null;

const media = (slot: Slot) => slot.decoded ?? slot.audio;

const status = (): PlaybackStatus => {
  const m = media(active);
  const start = startOfActive();
  return {
    trackId: active.trackId,
    playing: start?.reloading ? start.playing && !error : !!m && !m.paused && !m.ended,
    loading: loading || (active.decoded instanceof StreamPlayback && active.decoded.waiting),
    positionMs: Math.floor(start ? start.positionMs : m ? m.currentTime * 1000 : 0),
    // Not the length of a song still playing out while the next one loads.
    durationMs: !loading && m && Number.isFinite(m.duration) ? Math.floor(m.duration * 1000) : 0,
    muxed: active.muxed,
    error,
    volume,
  };
};

const emit = () => {
  const s = status();
  for (const l of listeners) l(s);
};

export const onPlaybackChange = (fn: Listener): (() => void) => {
  listeners.add(fn);
  fn(status());
  return () => {
    listeners.delete(fn);
  };
};

/** Loaded far enough to start at once. */
const slotLoaded = (slot: Slot): boolean => slot.ready || !!slot.decoded;

/** Stops the element and drops its source, so a decoded track plays alone. */
const emptyElement = (a: HTMLAudioElement) => {
  a.pause();
  if (a.getAttribute('src')) {
    a.removeAttribute('src');
    a.load();
  }
};

/** Back to an empty slot: nothing loaded, nothing playing, full level. */
const releaseSlot = (slot: Slot) => {
  slot.token++;
  slot.trackId = null;
  slot.ready = false;
  slot.decoded?.dispose();
  slot.decoded = null;
  if (slot.audio) emptyElement(slot.audio);
  setLevel(slot, 1);
  if (slot === standby) gaplessScheduled = false;
};

const el = (slot: Slot): HTMLAudioElement => {
  if (slot.audio) return slot.audio;
  const a = new Audio();
  // Required for the Web Audio EQ: without CORS the graph would output silence.
  a.crossOrigin = 'anonymous';
  a.preload = 'auto';
  a.volume = volume;
  dsp.bindElement(a);
  a.addEventListener('timeupdate', () => {
    if (slot !== active) return;
    emit();
    checkTransition();
  });
  a.addEventListener('durationchange', () => {
    if (slot !== active) return;
    // Scans estimate some durations (or have none); the decoder's value is authoritative.
    if (slot.trackId?.startsWith('local:') && Number.isFinite(a.duration)) {
      localLibrary.noteDuration(slot.trackId, Math.round(a.duration * 1000));
    }
    emit();
  });
  a.addEventListener('loadedmetadata', () => {
    const start = slot === active ? startOfActive() : null;
    if (!start || start.reloading) return;
    pendingStart = null;
    seek(start.positionMs);
  });
  a.addEventListener('play', () => slot === active && emit());
  a.addEventListener('pause', () => slot === active && emit());
  a.addEventListener('ended', () => {
    if (slot === active) activeEnded();
    else if (slot === fading) endFade();
  });
  a.addEventListener('waiting', () => {
    if (slot !== active) return;
    loading = true;
    emit();
  });
  a.addEventListener('playing', () => {
    if (slot !== active) return;
    loading = false;
    error = null;
    emit();
  });
  a.addEventListener('canplaythrough', () => {
    if (slot === standby && slot.trackId) slot.ready = true;
  });
  a.addEventListener('error', () => {
    // Emptying the element for a decoded track isn't a failure.
    if (slot.decoded || !a.getAttribute('src')) return;
    // A standby that won't load is dropped; the next song then loads as usual.
    if (slot === standby) {
      standbyFailed = slot.trackId;
      return releaseSlot(slot);
    }
    if (slot !== active) return;
    // A dead stream url is the usual cause: it expired, or YouTube rejected the IP.
    // Re-resolve once before surfacing anything to the user.
    if (slot.trackId && retriedForTrack !== slot.trackId) {
      retriedForTrack = slot.trackId;
      reloadAfterError(a, slot.trackId);
      return;
    }
    loading = false;
    error = i18n.t('player:engine.playbackFailed');
    emit();
    activeFailed();
  });
  slot.audio = a;
  return a;
};

const resolveStream = async (trackId: string): Promise<ResolvedStream> => {
  const res = await api.getTrackStream(trackId, API_QUALITY[getSettings().streamQuality] ?? 'auto');
  // In the desktop window the in-app catalog answers with a googlevideo url; the backend with its relay.
  const direct = isInAppYoutubeAllowed() && isGooglevideo(res.url);
  return {
    url: direct ? res.url : absolute(res.url),
    direct,
    rawId: trackId.startsWith('yt:') ? trackId.slice(3) : trackId,
    itag: res.itag ?? (/mp4|m4a/.test(res.mimeType ?? '') ? 140 : 251),
    mimeType: res.mimeType || 'audio/webm',
    contentLength: res.contentLength ?? 0,
    expiresAt: res.expiresAt ?? 0,
    muxed: !!res.muxed,
  };
};

/** Offline Mode, set by the app: songs then play only from this computer. */
let offlineMode = false;

export const setOfflinePlayback = (offline: boolean): void => {
  offlineMode = offline;
};

/** No stream can be looked up: Offline Mode, or the computer says it has no connection. */
const playOffline = (): boolean => offlineMode || (typeof navigator !== 'undefined' && navigator.onLine === false);

/** A song kept whole in the stream cache, checked on disk first (it may have been cleared). */
const readKeptStream = async (kept: CachedStreamEntry): Promise<LocalFileData> => {
  const path = await streamCache.getCachedPath(kept.videoId, kept.itag);
  if (!path) throw Object.assign(new Error('The saved stream is gone'), { name: SAVED_STREAM_GONE });
  return streamCache.readFile(path, kept.mimeType);
};

/** Streams looked up ahead of time for the next song (prefetch), by track; each is used once. */
const aheadStreams = new Map<string, Promise<ResolvedStream>>();

/** The stream for a load: the one looked up ahead while it has a minute left, else a fresh one. */
const streamFor = async (trackId: string, force: boolean): Promise<ResolvedStream> => {
  const ahead = force ? undefined : aheadStreams.get(trackId);
  aheadStreams.delete(trackId);
  const r = ahead ? await ahead.catch(() => null) : null;
  if (r && (r.expiresAt === 0 || r.expiresAt > Date.now() + 60_000)) return r;
  return resolveStream(trackId);
};

/**
 * Download an in-app stream into the cache. A 403 means YouTube gave this session a "limited"
 * url, so start a fresh session, get a new url and try once more.
 */
const downloadInApp = async (trackId: string, resolved: ResolvedStream, force: boolean): Promise<string> => {
  if (force) await streamCache.remove(resolved.rawId, resolved.itag);
  const fetchInto = (r: ResolvedStream) =>
    streamCache.getOrDownload(r.rawId, r.url, r.itag, r.mimeType, r.contentLength);
  try {
    return await fetchInto(resolved);
  } catch (err) {
    if (!(err instanceof StreamDownloadError) || err.status !== 403) throw err;
    await (await inAppYoutube.getSource()).refresh();
    const fresh = await resolveStream(trackId);
    if (!fresh.direct) throw err;
    return fetchInto(fresh);
  }
};

/** Looks up the next song's stream now (and in the desktop window downloads it), so it starts at once. */
const prefetch = (trackId: string) => {
  if (aheadStreams.has(trackId) || localLibrary.localIdFor(trackId) || playOffline()) return;
  const pending = resolveStream(trackId);
  aheadStreams.set(trackId, pending);
  // Only the next song or two are worth keeping.
  for (const id of aheadStreams.keys()) if (aheadStreams.size > 3) aheadStreams.delete(id);
  pending
    .then((resolved) => (resolved.direct ? downloadInApp(trackId, resolved, false) : undefined))
    .catch(() => {
      // Looked up again when the song loads.
      if (aheadStreams.get(trackId) === pending) aheadStreams.delete(trackId);
    });
};

const startTicker = () => {
  ticker ??= setInterval(() => {
    emit();
    checkTransition();
  }, 250);
};

const stopTicker = () => {
  if (ticker) clearInterval(ticker);
  ticker = null;
};

const decodedEnded = (playback: Playback) => {
  if (active.decoded === playback) {
    stopTicker();
    activeEnded();
  } else if (fading?.decoded === playback) {
    endFade();
  }
};

const decodedFailed = (playback: Playback) => {
  if (active.decoded !== playback) return;
  stopTicker();
  error = i18n.t('player:engine.playbackFailed');
  emit();
  activeFailed();
};

/** Decodes a local file for BufferPlayback; null when Web Audio can't (the element then tries). */
const decode = async (file: LocalFileData): Promise<BufferPlayback | null> => {
  const graph = await dsp.graphInput();
  if (!graph) return null;
  try {
    // decodeAudioData takes the buffer over; keep the original for the element fallback.
    const buffer = await graph.ctx.decodeAudioData(file.data.slice(0));
    if (buffer.duration * 1000 > MAX_DECODE_MS) return null;
    const playback: BufferPlayback = new BufferPlayback(graph.ctx, graph.input, buffer, () => decodedEnded(playback));
    playback.setVolume(volume);
    playback.setRate(dsp.getDsp().speed);
    return playback;
  } catch {
    return null;
  }
};

/** Streams a file too long to decode whole; null when WebCodecs can't decode it. */
const stream = async (demuxed: DemuxedAudio): Promise<StreamPlayback | null> => {
  if (!(await canStream(demuxed))) return null;
  const graph = await dsp.graphInput();
  if (!graph) return null;
  const playback: StreamPlayback = new StreamPlayback(
    graph.ctx,
    graph.input,
    demuxed,
    () => decodedEnded(playback),
    () => decodedFailed(playback),
  );
  playback.setVolume(volume);
  playback.setRate(dsp.getDsp().speed);
  return playback;
};

/**
 * Plays a local file through Web Audio: decoded whole when it's short enough, streamed
 * when not. Null leaves it to the element (formats neither path reads, e.g. M4A).
 */
const webAudioPlayback = async (file: LocalFileData): Promise<Playback | null> => {
  // The demuxer knows the exact length; a folder scan may not.
  const demuxed = demuxAudio(file.data, file.ext);
  const durationMs = demuxed ? demuxed.duration * 1000 : file.durationMs;
  const small = file.data.byteLength <= MAX_DECODE_BYTES && (durationMs === null || durationMs <= MAX_DECODE_MS);
  const whole = small ? await decode(file) : null;
  return whole ?? (demuxed ? stream(demuxed) : null);
};

/**
 * Where to play a file's bytes from: Linux decodes them in memory (WebKitGTK's <audio> drops
 * audio), elsewhere a blob url. Null when the decoded player took over, or the slot moved on
 * to another load meanwhile.
 */
const fileSource = async (slot: Slot, isCurrent: () => boolean, file: LocalFileData): Promise<string | null> => {
  if (DECODE_LOCAL_FILES) {
    const playback = await webAudioPlayback(file);
    if (!isCurrent()) {
      playback?.dispose();
      return null;
    }
    if (playback) {
      emptyElement(el(slot));
      slot.decoded = playback;
      const id = slot.trackId!;
      if (id.startsWith('local:')) localLibrary.noteDuration(id, Math.round(playback.duration * 1000));
      if (slot === active) {
        loading = false;
        emit();
      } else {
        slot.ready = true;
      }
      return null;
    }
  }
  return localLibrary.blobUrlFor(file);
};

/**
 * Linux window, in-app YouTube: plays a song from the first part of its download instead of
 * waiting for all of it (audit I3), adding the rest to the decoder as it arrives. Resolves true
 * once it plays; false when it can't (not Opus in WebM, no WebCodecs, already cached, or the
 * download ended before enough arrived), and the caller then waits for the whole file as before.
 * The download is the cache's own, so the finished file is cached like any other.
 *
 * Only for the song being played: the next song is downloaded ahead anyway, and a whole file
 * decodes into a BufferPlayback, which can join the song after it sample-exact.
 */
const playWhileDownloading = async (
  slot: Slot,
  isCurrent: () => boolean,
  trackId: string,
  resolved: ResolvedStream,
  force: boolean,
): Promise<boolean> => {
  if (!/webm/i.test(resolved.mimeType)) return false;
  if (!force && (await streamCache.getCachedPath(resolved.rawId, resolved.itag))) return false;
  const graph = await dsp.graphInput();
  if (!graph || !isCurrent()) return false;
  const partPath = await streamCache.partPathFor(resolved.rawId, resolved.itag, resolved.mimeType);

  const download: { result: 'done' | 'failed' | null; path: string | null } = { result: null, path: null };
  void downloadInApp(trackId, resolved, force).then(
    (path) => {
      download.path = path;
      download.result = 'done';
    },
    () => {
      download.result = 'failed';
    },
  );

  let bytes = new Uint8Array(Math.max(resolved.contentLength, 1 << 20));
  /** Bytes the file is long; 0 when the server didn't say, and then nothing is fetched for seeks. */
  const total = resolved.contentLength;
  /** Which byte ranges of the file are in `bytes`, merged: the download's, and any fetched for seeks. */
  const spans: [number, number][] = [];
  const cover = (from: number, to: number) => {
    const all = [...spans, [from, to] as [number, number]].sort((a, b) => a[0] - b[0]);
    spans.length = 0;
    for (const [a, b] of all) {
      const last = spans[spans.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else if (b > a) spans.push([a, b]);
    }
  };
  const spanAt = (at: number) => spans.find(([a, b]) => a <= at && at < b) ?? null;
  /** How much of the download (from the start) has been read into `bytes`. */
  let filled = 0;
  const take = (chunk: Uint8Array) => {
    if (filled + chunk.length > bytes.length) {
      const bigger = new Uint8Array(Math.max(bytes.length * 2, filled + chunk.length));
      bigger.set(bytes);
      bytes = bigger;
    }
    bytes.set(chunk, filled);
    cover(filled, filled + chunk.length);
    filled += chunk.length;
  };
  /**
   * Reads what has arrived since last time: from the file, then from the range on its way to being
   * appended to it, which would otherwise only show up 10 MB at a time.
   */
  const readMore = async (path: string) => {
    let size = 0;
    try {
      size = (await filesystem.getStats(path)).size;
    } catch {
      return; // Not started yet.
    }
    if (size > filled)
      take(new Uint8Array(await filesystem.readBinaryFile(path, { pos: filled, size: size - filled })));
    const live = downloadChunkUnderWay(path);
    if (!live || live.from > filled) return;
    let chunk: Uint8Array;
    try {
      const pos = filled - live.from;
      const liveSize = (await filesystem.getStats(live.path)).size;
      if (liveSize <= pos) return; // No further than what's been read.
      chunk = new Uint8Array(await filesystem.readBinaryFile(live.path, { pos, size: liveSize - pos }));
    } catch {
      return; // Not started yet.
    }
    // Appended (and the file reused for the next range) meanwhile: those bytes come from the file next time.
    if (downloadChunkUnderWay(path)?.gen !== live.gen) return;
    take(chunk);
  };
  /** The packets from `start` (0, or a Cluster a seek fetched from) to the end of the bytes there. */
  const mediaFrom = (start: number) => {
    const span = spanAt(start);
    return span ? demuxWebmSpan(bytes.subarray(0, span[1]), start) : { media: null, declaredDuration: null };
  };
  /** Whether the bytes from `start` run to the end of the file. */
  const reachesEnd = (start: number) => {
    const end = spanAt(start)?.[1] ?? 0;
    return total > 0 ? end >= total : download.result === 'done' && end >= filled;
  };

  let playback: StreamPlayback | null = null;
  /** The song's seek index, once its header is in. */
  let cues: WebmCue[] = [];
  /** Where the playback's media starts in the file, and how far it went when last handed over. */
  let spanStart = 0;
  let sentEnd = 0;
  /** A stretch being fetched for a seek: where it started and how far it has got. */
  let fetching: { gen: number; start: number; at: number } | null = null;
  let fetchGen = 0;
  let wake = () => {};
  const nap = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  /** The cue a position falls in. */
  const cueAt = (seconds: number) => {
    let i = 0;
    while (i + 1 < cues.length && cues[i + 1].seconds <= seconds) i++;
    return i;
  };

  /**
   * Fetches the file from `start` on its own, ahead of the download working its way there from the
   * beginning: a small first range so the seek plays within a second or two, then more while the
   * playhead is near. Stops once the download catches up, at the end of the file, or for another seek.
   */
  const fetchStretch = async (p: StreamPlayback, start: number) => {
    const job = { gen: ++fetchGen, start, at: start };
    fetching = job;
    let size = SEEK_FIRST_BYTES;
    try {
      while (job.gen === fetchGen && slot.decoded === p && job.at < total && filled < job.at) {
        if (job.at > cues[cueAt(p.currentTime + SEEK_AHEAD_S)].offset) {
          await sleep(1000);
          continue;
        }
        const chunk = await curlFetchRange(resolved.url, job.at, Math.min(job.at + size, total) - 1);
        const end = Math.min(total, job.at + chunk.length);
        bytes.set(chunk.subarray(0, end - job.at), job.at);
        cover(job.at, end);
        job.at = end;
        size = SEEK_CHUNK_BYTES;
        wake();
      }
    } catch {
      // The url expired or the range failed: the download from the start still gets there.
    } finally {
      if (fetching === job) fetching = null;
    }
  };

  /**
   * A seek outside the playback's media: hands it the stretch that holds the position, or one on
   * its way there; failing those, fetches the part of the file the position is in.
   */
  const settle = (p: StreamPlayback) => {
    const wanted = p.wanted;
    if (wanted === null || !cues.length || !(total > 0)) return;
    // A second early, so the decoder has its run-up when the position is just past a cue.
    const i = cueAt(Math.max(0, wanted - 1));
    const at = cues[i].offset;
    const next = cues[i + 1]?.offset ?? total;
    let start: number | null = null;
    const span = spanAt(at);
    if (span && span[1] >= next) start = span[0];
    else {
      const arriving = [
        download.result === null ? { from: 0, to: filled } : null,
        fetching && { from: fetching.start, to: fetching.at },
      ];
      for (const f of arriving) {
        if (f && f.from <= at && at <= f.to + SEEK_FETCH_GAP_BYTES) {
          start = spanAt(f.from)?.[0] ?? f.from;
          break;
        }
      }
    }
    if (start === null) {
      start = at;
      void fetchStretch(p, at);
    }
    if (start === spanStart) return;
    const { media } = mediaFrom(start);
    if (!media) return;
    spanStart = start;
    sentEnd = spanAt(start)![1];
    p.replace(media, reachesEnd(start));
  };

  /** Keeps the playback's media growing as bytes arrive, and moves it to where seeks go. */
  const follow = async (p: StreamPlayback) => {
    for (;;) {
      await nap(PROGRESSIVE_POLL_MS);
      // Another song took the slot: the download carries on into the cache.
      if (slot.decoded !== p) return;
      const state = download.result;
      try {
        await readMore(state === 'done' && download.path ? download.path : partPath);
      } catch {
        continue; // A read that failed is tried again next time, rather than the song stalling.
      }
      if (state === 'failed') {
        const { media } = mediaFrom(spanStart);
        if (media) p.grow(media, true);
        if (slot === active) {
          error = i18n.t('player:engine.stoppedDownloading');
          emit();
        }
        return;
      }
      settle(p);
      const end = spanAt(spanStart)?.[1] ?? 0;
      if (end > sentEnd) {
        const { media } = mediaFrom(spanStart);
        if (media) {
          sentEnd = end;
          p.grow(media, reachesEnd(spanStart));
        }
      }
      // All of it handed over: nothing left to follow.
      if (spanStart === 0 && reachesEnd(0) && end <= sentEnd) return;
    }
  };

  const start = (media: DemuxedAudio, totalSeconds: number) => {
    const p: StreamPlayback = new StreamPlayback(
      graph.ctx,
      graph.input,
      media,
      () => decodedEnded(p),
      () => decodedFailed(p),
      { totalSeconds, onWait: () => wake() },
    );
    p.setVolume(volume);
    p.setRate(dsp.getDsp().speed);
    emptyElement(el(slot));
    slot.decoded = p;
    slot.expiresAt = Number.POSITIVE_INFINITY;
    slot.muxed = false;
    if (slot === active) {
      loading = false;
      emit();
    } else {
      slot.ready = true;
    }
    return p;
  };

  try {
    for (;;) {
      // Read the state before the bytes, so bytes that came with the finish aren't missed.
      const result = download.result;
      await readMore(result === 'done' && download.path ? download.path : partPath);
      // Finished or failed before enough arrived: the usual whole-file path takes over.
      if (result || !isCurrent()) return false;
      const { media, declaredDuration } = mediaFrom(0);
      if (media && declaredDuration && media.duration >= PROGRESSIVE_START_S) {
        if (!(await canStream(media)) || !isCurrent()) return false;
        sentEnd = filled;
        cues = webmCues(bytes.subarray(0, filled));
        playback = start(media, declaredDuration);
        // Keep adding the rest in the background; the song plays meanwhile.
        void follow(playback).catch(() => {
          // Reading the file failed: what arrived keeps playing.
        });
        return true;
      }
      await sleep(PROGRESSIVE_POLL_MS);
    }
  } catch {
    return false;
  }
};

/**
 * Point `slot` at `trackId`, fetching a fresh stream url when needed. Does not start playback.
 * The active slot reports loading and errors; a standby that fails is just dropped.
 */
const loadInto = async (slot: Slot, trackId: string, force: boolean): Promise<void> => {
  const token = ++slot.token;
  slot.trackId = trackId;
  slot.ready = false;
  slot.decoded?.dispose();
  slot.decoded = null;
  setLevel(slot, 1);
  const isCurrent = () => slot.token === token;
  const isActive = () => slot === active;
  if (isActive()) {
    loading = true;
    error = null;
    stopTicker();
    emit();
  }
  const a = el(slot);

  try {
    // Local files, and server tracks that have been downloaded, play from disk. So do songs
    // streamed here before when offline: the stream cache keeps them whole.
    const localId = localLibrary.localIdFor(trackId);
    const kept = localId || !playOffline() ? null : savedStreamFor(trackId);
    let src: string;
    if (localId || kept) {
      // Created here, still close to the click that chose the track: an AudioContext made
      // later can start suspended and stay silent.
      if (DECODE_LOCAL_FILES) void dsp.ensureGraph();
      const file = kept ? await readKeptStream(kept) : await localLibrary.readFile(trackId);
      slot.expiresAt = Number.POSITIVE_INFINITY;
      slot.muxed = false;
      if (!isCurrent()) return;
      const fileSrc = await fileSource(slot, isCurrent, file);
      if (!fileSrc) return;
      src = fileSrc;
    } else {
      // Start the audio graph now, close to the click: the download below can outlast the click's
      // user activation, and an AudioContext created after that stays suspended (silent).
      if (DECODE_LOCAL_FILES && isInAppYoutubeAllowed()) void dsp.ensureGraph();
      // Web: a song played before plays from the song cache, with no stream lookup or download.
      // A retry (force) drops the saved copy, in case that is what failed.
      const cacheKey = songCacheKey(trackId, getSettings().streamQuality);
      if (force) await songCache.remove(cacheKey);
      const saved = force ? null : await songCache.savedSrc(cacheKey);
      if (!isCurrent()) return;
      if (saved) {
        slot.expiresAt = Number.POSITIVE_INFINITY;
        slot.muxed = false;
        src = saved;
      } else {
        const resolved = await streamFor(trackId, force);
        if (!isCurrent()) return;
        slot.expiresAt = resolved.expiresAt;
        slot.muxed = resolved.muxed;
        if (!resolved.direct) {
          src = songCache.tag(resolved.url, cacheKey);
        } else {
          if (
            DECODE_LOCAL_FILES &&
            isActive() &&
            (await playWhileDownloading(slot, isCurrent, trackId, resolved, force))
          )
            return;
          if (!isCurrent()) return;
          let path: string | null = null;
          try {
            path = await downloadInApp(trackId, resolved, force);
          } catch (err) {
            console.warn(
              '[in-app-yt] stream download failed, using the backend:',
              err instanceof Error ? err.message : err,
            );
          }
          if (!isCurrent()) return;
          if (path) {
            slot.expiresAt = Number.POSITIVE_INFINITY;
            slot.muxed = false;
            const fileSrc = await fileSource(slot, isCurrent, await streamCache.readFile(path, resolved.mimeType));
            if (!fileSrc) return;
            src = fileSrc;
          } else {
            const res = await api.getBackendTrackStream(trackId, API_QUALITY[getSettings().streamQuality] ?? 'auto');
            slot.expiresAt = res.expiresAt ?? 0;
            slot.muxed = !!res.muxed;
            src = absolute(res.url);
          }
        }
      }
    }
    // Another track may have been selected while this request was in flight.
    if (!isCurrent()) return;
    a.src = src;
    a.load();
  } catch (e) {
    if (!isCurrent()) return;
    if (!isActive()) {
      standbyFailed = trackId;
      return releaseSlot(slot);
    }
    loading = false;
    error = loadFailure(e);
    // The element still holds the song being left: unless it is emptied, that song plays on
    // under the new one's title (and its position is saved as the new song's).
    emptyElement(a);
    emit();
    activeFailed();
    throw e;
  }
};

/** The standby becomes the active slot; the old active one is emptied (or left to fade out). */
const takeStandby = () => {
  const old = active;
  active = standby;
  standby = old;
  gaplessScheduled = false;
  retriedForTrack = null;
  loading = false;
  error = null;
  return old;
};

/**
 * Point the player at `trackId`, fetching a fresh stream url when the cached one is
 * missing or past `expiresAt`. Does not start playback on its own.
 */
export const load = async (trackId: string, force = false): Promise<void> => {
  finishPendingFade();
  finishFade();
  // The next song, already prepared in the standby slot: take it over instead of loading again.
  if (!force && standby.trackId === trackId && slotLoaded(standby)) {
    releaseSlot(takeStandby());
    emit();
    return;
  }
  const a = el(active);
  const stale = Date.now() >= active.expiresAt - 5_000;
  if (!force && active.trackId === trackId && !stale && (active.decoded || a.src)) return;
  if (standby.trackId === trackId) releaseSlot(standby);
  await loadInto(active, trackId, force);
};

/** Moves to `positionMs` as soon as the loaded track can seek (a restored queue resumes mid-song). */
const seekWhenReady = (positionMs: number) => {
  if (active.decoded) {
    // A song still downloading waits for that part rather than starting near its beginning.
    active.decoded.seek(positionMs / 1000);
    emit();
    return;
  }
  if (el(active).readyState >= HTMLMediaElement.HAVE_METADATA) seek(positionMs);
  else pendingStart = { slot: active, token: active.token, positionMs, reloading: false, playing: false };
};

/** The second the active song is at, or was to start at if it never got that far. */
const placeOfActive = (): number => startOfActive()?.positionMs ?? (media(active)?.currentTime ?? 0) * 1000;

/**
 * Looks the active song's stream up again and carries on from `positionMs`. What the user does
 * meanwhile wins: a seek and play / pause change `start`, and another load takes the slot (or its
 * token). Rejects when there is no stream, keeping the place for the Retry button.
 */
const reload = async (id: string, positionMs: number, playing: boolean): Promise<void> => {
  active.expiresAt = 0;
  const loaded = load(id, true);
  const start: PendingStart = { slot: active, token: active.token, positionMs, reloading: true, playing };
  pendingStart = start;
  emit();
  try {
    await loaded;
  } catch (e) {
    start.reloading = false;
    emit();
    throw e;
  }
  if (startOfActive() !== start) return;
  pendingStart = null;
  seekWhenReady(start.positionMs);
  if (start.playing) return play();
  // Paused: nothing will play to end the loading state.
  loading = false;
  emit();
};

/** The one automatic retry after a stream error, playing or paused as the song was. */
const reloadAfterError = (a: HTMLAudioElement, id: string): void => {
  // A pause still fading out counts as paused.
  finishPendingFade();
  reload(id, placeOfActive(), !a.paused).catch(() => {
    // No stream for it: load() has said why.
  });
};

/**
 * Loads and plays `trackId`; `fromStart` restarts it when it is the track already loaded, and
 * `startMs` starts it from there.
 */
export const playTrackId = async (trackId: string, fromStart = false, startMs = 0): Promise<void> => {
  const same = active.trackId === trackId;
  if (!same) retriedForTrack = null;

  const m = media(active);
  const isAudible = !!m && !m.paused && !m.ended && !reloadOfActive();
  if (!same && isAudible && dsp.getDsp().fades && canFade(active)) {
    await new Promise<void>((resolve) => fadeOutThen(resolve));
  }

  try {
    await load(trackId);
  } catch (e) {
    // Retry starts it where it was asked to.
    if (startMs > 0 && active.trackId === trackId) {
      seekWhenReady(startMs);
      emit();
    }
    throw e;
  }
  if (active.trackId !== trackId) return;
  if (startMs > 0) seekWhenReady(startMs);
  else if (same && fromStart) seek(0);
  await play();
};

/**
 * Re-resolve the current track's source (fresh stream url / re-read file) and play on from the
 * second it had reached.
 */
export const retry = async (): Promise<void> => {
  const id = active.trackId;
  if (!id) return;
  retriedForTrack = null;
  finishPendingFade();
  await reload(id, placeOfActive(), true);
};

const playSlot = async (slot: Slot): Promise<void> => {
  if (slot.decoded) {
    try {
      await slot.decoded.play();
      if (slot === active) {
        error = null;
        startTicker();
      }
    } catch (e) {
      if (slot === active) error = playFailure(e);
    }
    emit();
    return;
  }
  const a = el(slot);
  if (!a.src) return;
  void dsp.ensureGraph();
  const { token } = slot;
  try {
    await a.play();
  } catch (e) {
    // Another load (the retry after a stream error, say) replaced what this was to play.
    if (slot !== active || slot.token !== token) return;
    // Autoplay rejection is not a stream failure — report it plainly.
    loading = false;
    error = playFailure(e);
    emit();
  }
};

/**
 * A quick fade (pause, or the old song before a skip) still running when another command comes:
 * do what it was for at once, so no command is lost and nothing waits on a fade that never ends.
 */
const finishPendingFade = () => {
  if (pendingFadeTimer !== undefined) {
    clearTimeout(pendingFadeTimer);
    pendingFadeTimer = undefined;
  }
  const act = pendingFadeAction;
  pendingFadeAction = null;
  act?.();
};

/** Ramps the active song to silence over FADE_MS, then runs `action` (unless a command runs it first). */
const fadeOutThen = (action: () => void) => {
  finishPendingFade();
  fadeSlot(active, 0, FADE_S);
  pendingFadeAction = action;
  pendingFadeTimer = setTimeout(finishPendingFade, FADE_MS);
};

const reallyPauseSlot = (slot: Slot) => {
  if (slot.decoded) {
    slot.decoded.pause();
    stopTicker();
    emit();
    return;
  }
  slot.audio?.pause();
};

export const play = async (): Promise<void> => {
  finishPendingFade();
  const reload = reloadOfActive();
  if (reload) {
    reload.playing = true;
    emit();
    return;
  }
  // Ensure active level is restored to 1 if a previous pause-fade had ramped it down
  const m = media(active);
  const wasPaused = !m || m.paused;
  // If a crossfade is currently fading this slot in, do not reset its level
  const inCrossfade = fading !== null;
  const wantFade = !inCrossfade && dsp.getDsp().fades && wasPaused && canFade(active);
  if (wantFade) {
    setLevel(active, 0);
  } else if (!inCrossfade) {
    setLevel(active, 1);
  }
  await playSlot(active);
  if (wantFade) {
    fadeSlot(active, 1, FADE_S);
  }
};

/** Calls the user makes (pause, seek, another song) end a crossfade or a scheduled gapless start. */
const settle = () => {
  finishPendingFade();
  finishFade();
  setLevel(active, 1);
  if (gaplessScheduled) {
    gaplessScheduled = false;
    standby.decoded?.pause();
    standby.decoded?.seek(0);
  }
};

export const pause = (): void => {
  const reload = reloadOfActive();
  if (reload) {
    reload.playing = false;
    finishPendingFade();
    emit();
    return;
  }
  const m = media(active);
  if (!m || m.paused) {
    finishPendingFade();
    return;
  }
  if (fading) {
    // Crossfade in progress: settle() finishes it immediately (leaves new song at full level), then pause
    settle();
    reallyPauseSlot(active);
    return;
  }
  if (dsp.getDsp().fades && canFade(active)) {
    const slot = active;
    fadeOutThen(() => {
      reallyPauseSlot(slot);
      setLevel(slot, 1);
    });
    return;
  }
  settle();
  reallyPauseSlot(active);
};

export const toggle = (): void => {
  // Nothing is loaded yet while a failed song's stream is looked up again, but it can still be
  // paused or set to play.
  const reload = reloadOfActive();
  if (!reload && !active.decoded && !el(active).src) return;
  if (reload ? !reload.playing : (active.decoded ?? el(active)).paused) void play();
  else pause();
};

export const seek = (positionMs: number): void => {
  settle();
  const start = startOfActive();
  if (start) {
    start.positionMs = Math.max(0, positionMs);
    emit();
    return;
  }
  if (active.decoded) {
    active.decoded.seek(positionMs / 1000);
    emit();
    return;
  }
  const a = el(active);
  if (!a.src || !Number.isFinite(a.duration)) return;
  a.currentTime = Math.max(0, Math.min(positionMs / 1000, a.duration));
  emit();
};

// ── Next song: prefetch, gapless and crossfade ─────────────────────────────────────

/** Gapless or crossfade is on: the next song waits ready in the standby slot. */
const wantStandby = () => getSettings().gapless || dsp.getDsp().crossfade;

/** Crossfade, except between songs of one album when gapless is on (like the Android app). */
const wantCrossfade = () =>
  dsp.getDsp().crossfade && !!next && !(getSettings().gapless && sameAlbum(currentAlbum, next.album));

/** Crossfades ramp a slot's level in the Web Audio chain; without one there is nothing to ramp. */
const canFade = (slot: Slot): boolean => !!slot.decoded || !!(slot.audio && dsp.faderFor(slot.audio));

/** Ramps a slot's level in the chain; false when there is nothing to ramp. */
const fadeSlot = (slot: Slot, level: number, seconds: number): boolean => {
  if (slot.decoded) {
    slot.decoded.fadeTo(level, seconds);
    return true;
  }
  const fader = slot.audio && dsp.faderFor(slot.audio);
  if (!fader) return false;
  const t = fader.context.currentTime;
  fader.gain.cancelScheduledValues(t);
  fader.gain.setValueAtTime(fader.gain.value, t);
  fader.gain.linearRampToValueAtTime(level, t + Math.max(0.01, seconds));
  return true;
};

function setLevel(slot: Slot, level: number) {
  if (slot.decoded) {
    slot.decoded.fadeTo(level, 0.01);
    return;
  }
  const fader = slot.audio && dsp.faderFor(slot.audio);
  if (!fader) return;
  fader.gain.cancelScheduledValues(0);
  fader.gain.value = level;
}

function endFade() {
  clearTimeout(fadeTimer);
  const out = fading;
  fading = null;
  if (out) releaseSlot(out);
}

/** A user action during a crossfade: the new song plays alone, at full level, at once. */
function finishFade() {
  if (!fading) return;
  setLevel(active, 1);
  endFade();
}

/** The standby song starts now; the app hears about it through onAdvance. */
const startNext = (fadeSeconds: number) => {
  const old = takeStandby();
  if (fadeSeconds > 0 && fadeSlot(old, 0, fadeSeconds)) {
    fading = old;
    setLevel(active, 0);
    fadeSlot(active, 1, fadeSeconds);
    fadeTimer = setTimeout(endFade, fadeSeconds * 1000 + 250);
  } else {
    releaseSlot(old);
  }
  currentAlbum = next?.album ?? null;
  next = null;
  void play();
  for (const fn of advanceListeners) fn(active.trackId!);
  emit();
};

/** The active song finished. A song waiting in the standby slot starts at once (gapless). */
function activeEnded() {
  emit();
  if (next && standby.trackId === next.id && slotLoaded(standby) && wantStandby()) {
    startNext(0);
    return;
  }
  for (const fn of endedListeners) fn();
}

/** Runs on every position update of the active song: prepares and starts the next one. */
function checkTransition() {
  const m = media(active);
  if (!next || !m || m.paused || !Number.isFinite(m.duration) || m.duration <= 0) return;
  const rate = dsp.getDsp().speed || 1;
  const remaining = (m.duration - m.currentTime) / rate;
  if (remaining > PREPARE_BEFORE_END_S) return;

  if (!wantStandby()) {
    prefetch(next.id);
    return;
  }
  if (standby.trackId !== next.id) {
    if (standbyFailed !== next.id) void loadInto(standby, next.id, false);
    return;
  }
  if (!slotLoaded(standby) || fading) return;

  const fadeS = dsp.getDsp().crossfadeMs / 1000;
  if (wantCrossfade() && remaining <= fadeS && m.duration > fadeS * 2 && canFade(active) && canFade(standby)) {
    startNext(remaining);
    return;
  }
  // Two decoded songs can join sample-exact: start the next one where this one ends.
  if (!gaplessScheduled && remaining < 1 && active.decoded instanceof BufferPlayback) {
    const endsAt = active.decoded.endsAt;
    if (endsAt !== null && standby.decoded instanceof BufferPlayback) {
      gaplessScheduled = true;
      void standby.decoded.playAt(endsAt);
    }
  }
}

/**
 * What plays after the current song by itself (null: nothing, or repeat one), and the current
 * song's album (crossfade skips songs of one album when gapless is on). The app calls this
 * whenever the queue or its position changes.
 */
export const setNext = (song: { id: string; album: string | null } | null, album: string | null): void => {
  currentAlbum = album;
  if (next?.id === song?.id && next?.album === song?.album) return;
  next = song;
  standbyFailed = null;
  if (standby.trackId && standby.trackId !== song?.id) releaseSlot(standby);
};

/** The engine moved on to the next song by itself (gapless or crossfade). */
export const onAdvance = (fn: (trackId: string) => void): (() => void) => {
  advanceListeners.add(fn);
  return () => {
    advanceListeners.delete(fn);
  };
};

// ── Volume ──────────────────────────────────────────────────────────────────────────

let volume = storedVolume();

export const setVolume = (v: number): void => {
  volume = Math.max(0, Math.min(1, v));
  for (const slot of [active, standby]) {
    if (slot.audio) slot.audio.volume = volume;
    slot.decoded?.setVolume(volume);
  }
  try {
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // Not worth failing playback over an unwritable localStorage.
  }
  emit();
};

/** Volume to restore on unmute; never 0, or unmuting would do nothing. */
let volumeBeforeMute = 1;

export const toggleMute = (): void => {
  if (volume > 0) {
    volumeBeforeMute = volume;
    setVolume(0);
  } else {
    setVolume(volumeBeforeMute);
  }
};

export const getVolume = (): number => {
  return volume;
};

/** The active song couldn't load or play (not a play() the browser wants a click for). */
export const onFailed = (fn: (trackId: string) => void): (() => void) => {
  failedListeners.add(fn);
  return () => {
    failedListeners.delete(fn);
  };
};

export const onEnded = (fn: () => void): (() => void) => {
  endedListeners.add(fn);
  return () => {
    endedListeners.delete(fn);
  };
};

// The speed setting (Equalizer screen) reaches the elements through dsp.ts; decoded tracks
// take it from here.
dsp.subscribeDsp(() => {
  for (const slot of [active, standby]) slot.decoded?.setRate(dsp.getDsp().speed);
});

export const getStatus = (): PlaybackStatus => {
  return status();
};
