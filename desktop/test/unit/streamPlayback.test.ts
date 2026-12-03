import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DemuxedAudio } from '../../src/audio/audioDemux';
import type { StreamDecoderRequest } from '../../src/audio/streamDecoder.worker';

/**
 * StreamPlayback with the decoder worker and the AudioContext faked: what matters here is where
 * each run of the decoder starts (the `start` requests it sends), not the audio itself.
 */
const sent: StreamDecoderRequest[] = [];
vi.stubGlobal(
  'Worker',
  class {
    onmessage = null;
    postMessage(request: StreamDecoderRequest) {
      sent.push(request);
    }
  },
);

const { StreamPlayback } = await import('../../src/audio/streamPlayback');

const node = () => ({
  gain: { value: 1 },
  connect: vi.fn(),
  disconnect: vi.fn(),
});
const ctx = {
  state: 'running',
  currentTime: 0,
  sampleRate: 48_000,
  createGain: node,
  resume: vi.fn(async () => {}),
} as unknown as AudioContext;

/** Seconds `from` to `to` of a file, as the demuxer gives them: the first part when `from` is 0. */
const stretch = (from: number, to: number): DemuxedAudio => ({
  codec: 'opus',
  sampleRate: 48_000,
  channels: 2,
  bytes: new Uint8Array(4),
  offsets: new Uint32Array(1),
  sizes: new Uint32Array(1),
  starts: Float64Array.of(from),
  count: Math.round(to - from),
  duration: to,
});
const media = (seconds: number) => stretch(0, seconds);

const starts = () => sent.filter((r) => r.type === 'start').map((r) => (r.type === 'start' ? r.target : null));
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const made: { dispose(): void }[] = [];
/** A 22-minute song with its first `here` seconds downloaded. */
const downloading = (here: number, onWait?: () => void) => {
  const p = new StreamPlayback(ctx, node() as unknown as AudioNode, media(here), vi.fn(), vi.fn(), {
    totalSeconds: 1320,
    onWait,
  });
  made.push(p);
  return p;
};

afterEach(() => {
  for (const p of made.splice(0)) p.dispose();
  sent.length = 0;
});

describe('StreamPlayback while the song downloads', () => {
  it('WEB-STREAM-001 a start position past the downloaded part waits for it, then plays from there', async () => {
    const p = downloading(5);
    p.seek(115);
    await p.play();
    expect(starts()).toEqual([]);
    expect(p.waiting).toBe(true);
    expect(p.paused).toBe(true);
    expect(p.currentTime).toBe(115);

    p.grow(media(60), false);
    await settle();
    expect(starts()).toEqual([]);

    p.grow(media(120), false);
    await settle();
    expect(starts()).toEqual([115]);
    expect(p.waiting).toBe(false);
    expect(p.paused).toBe(false);
  });

  it('WEB-STREAM-002 a seek by the user past the downloaded part waits for it; one back cancels the wait', async () => {
    const p = downloading(5);
    await p.play();
    // A click halfway along the waveform of a long song: it goes there, not to the downloaded end.
    p.seek(660);
    await settle();
    expect(starts()).toEqual([0]);
    expect(p.waiting).toBe(true);
    expect(p.currentTime).toBe(660);

    // Fast-forward just past what has arrived waits too, rather than jumping less than asked.
    p.seek(14);
    await settle();
    expect(p.waiting).toBe(true);
    p.grow(media(20), false);
    await settle();
    expect(starts()).toEqual([0, 14]);
    expect(p.waiting).toBe(false);

    p.seek(300);
    await settle();
    expect(p.waiting).toBe(true);
    p.seek(2);
    await settle();
    expect(p.waiting).toBe(false);
    expect(starts()).toEqual([0, 14, 2]);
  });

  it('WEB-STREAM-003 a paused wait starts nothing; the finished download releases it at the right place', async () => {
    const p = downloading(5);
    p.seek(115);
    expect(p.waiting).toBe(false);
    p.grow(media(1320), true);
    await settle();
    expect(starts()).toEqual([]);
    expect(p.currentTime).toBe(115);
    await p.play();
    expect(starts()).toEqual([115]);
  });

  it('WEB-STREAM-004 a whole file never waits, even for a position past its end', async () => {
    const p = new StreamPlayback(ctx, node() as unknown as AudioNode, media(1320), vi.fn(), vi.fn());
    made.push(p);
    p.seek(2000);
    await p.play();
    expect(p.waiting).toBe(false);
    expect(starts()).toHaveLength(1);
  });

  it('WEB-STREAM-005 a seek far ahead plays from a stretch fetched for it; a seek back to before it waits for the start again', async () => {
    const onWait = vi.fn();
    const p = downloading(5, onWait);
    await p.play();
    p.seek(660);
    expect(onWait).toHaveBeenCalledTimes(1);
    expect(p.wanted).toBe(660);

    // The player fetched the part from the cue at 650 on: it plays from 660, not 650.
    p.replace(stretch(650, 700), false);
    await settle();
    expect(starts()).toEqual([0, 660]);
    expect(p.waiting).toBe(false);
    expect(p.wanted).toBeNull();

    // Inside the stretch: played at once. Past its end: waits for it to grow, as from the start.
    p.seek(690);
    await settle();
    expect(starts()).toEqual([0, 660, 690]);
    p.seek(720);
    await settle();
    expect(p.waiting).toBe(true);
    p.grow(stretch(650, 760), false);
    await settle();
    expect(starts()).toEqual([0, 660, 690, 720]);

    // Before the stretch: not here, though it's early in the song.
    p.seek(30);
    await settle();
    expect(p.waiting).toBe(true);
    expect(onWait).toHaveBeenCalledTimes(3);
    p.replace(media(60), false);
    await settle();
    expect(starts()).toEqual([0, 660, 690, 720, 30]);
    expect(p.currentTime).toBe(30);
  });

  it('WEB-STREAM-006 paused, a replaced stretch keeps the position and stays paused; one to the end plays out', async () => {
    const p = downloading(5);
    p.seek(1000);
    p.replace(stretch(990, 1320), true);
    await settle();
    expect(starts()).toEqual([]);
    expect(p.wanted).toBeNull();
    expect(p.currentTime).toBe(1000);
    await p.play();
    expect(starts()).toEqual([1000]);
    // A stretch that runs to the end of the song holds its last moments: no wait.
    p.seek(1319);
    expect(p.waiting).toBe(false);
  });
});
