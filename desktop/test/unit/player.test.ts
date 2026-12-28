import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API, apiError, http, HttpResponse, recordRequests, server, useMockServer } from '../helpers/server';

useMockServer();

/**
 * A real <audio> element whose playback state the test controls: jsdom has no media
 * pipeline, so paused / duration / play() are scripted here.
 */
interface ScriptedAudio extends HTMLAudioElement {
  fire(type: string): void;
  playError: Error | null;
}

let created: ScriptedAudio[] = [];

// A plain function, not an arrow: the player calls `new Audio()` on it.
function scriptedAudio(): ScriptedAudio {
  const el = document.createElement('audio') as ScriptedAudio;
  let paused = true;
  let duration = NaN;
  let time = 0;
  el.playError = null;
  Object.defineProperties(el, {
    paused: { get: () => paused },
    ended: { get: () => false },
    duration: { get: () => duration, set: (v) => (duration = v) },
    currentTime: { get: () => time, set: (v) => (time = v) },
  });
  el.play = vi.fn(async () => {
    if (el.playError) throw el.playError;
    paused = false;
    el.dispatchEvent(new Event('play'));
  });
  el.pause = vi.fn(() => {
    paused = true;
    el.dispatchEvent(new Event('pause'));
  });
  // As in a browser, loading a source drops the old one's position, length and playing state.
  el.load = vi.fn(() => {
    paused = true;
    duration = NaN;
    time = 0;
  });
  el.fire = (type) => el.dispatchEvent(new Event(type));
  created.push(el);
  return el;
}

/** player.ts owns one element for the app's lifetime; each test loads a fresh module. */
const freshPlayer = async () => {
  vi.resetModules();
  return import('../../src/audio/player');
};

const streamEndpoint = (over: Record<string, unknown> = {}) => {
  let n = 0;
  server.use(
    http.get(`${API}/tracks/:id/stream`, ({ params }) =>
      HttpResponse.json({
        url: `/api/v1/stream/${String(params.id)}-${++n}`,
        mimeType: 'audio/webm',
        codec: 'opus',
        bitrateKbps: 160,
        contentLength: 1000,
        expiresAt: Date.now() + 3_600_000,
        ...over,
      }),
    ),
  );
};

const audio = () => created[created.length - 1];

beforeEach(() => {
  created = [];
  vi.stubGlobal('Audio', vi.fn(scriptedAudio));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('loading and playing a track', () => {
  it('WEB-PLAYER-001 resolves a stream at the chosen quality, points the element at it and plays', async () => {
    streamEndpoint();
    const rec = recordRequests();
    const player = await freshPlayer();
    await player.playTrackId('yt:t1');
    rec.stop();
    expect(rec.paths()).toEqual(['GET /tracks/yt%3At1/stream?quality=high']);
    // The root-relative url from the server is resolved against the API origin.
    expect(audio().src).toBe('http://api.sonare.test/api/v1/stream/yt:t1-1');
    expect(audio().crossOrigin).toBe('anonymous');
    expect(audio().play).toHaveBeenCalled();
    expect(player.getStatus()).toMatchObject({ trackId: 'yt:t1', playing: true, error: null });
  });

  it('WEB-PLAYER-002 keeps an absolute stream url as it is', async () => {
    streamEndpoint({ url: 'https://cdn.example/audio.webm' });
    const player = await freshPlayer();
    await player.load('yt:t1');
    expect(audio().src).toBe('https://cdn.example/audio.webm');
  });

  it('WEB-PLAYER-003 reuses a fresh url for the same track, and re-resolves one about to expire', async () => {
    let expiresAt = Date.now() + 3_600_000;
    let n = 0;
    server.use(http.get(`${API}/tracks/:id/stream`, () => HttpResponse.json({ url: `/s/${++n}`, expiresAt })));
    const player = await freshPlayer();
    await player.load('yt:t1');
    await player.load('yt:t1');
    expect(n).toBe(1);
    expiresAt = Date.now() + 1_000; // within the 5 s safety margin
    await player.load('yt:t1', true);
    await player.load('yt:t1');
    expect(n).toBe(3);
  });

  it('WEB-PLAYER-004 a slow answer for a track the user already skipped does not replace the new one', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((r) => (releaseFirst = r));
    server.use(
      http.get(`${API}/tracks/:id/stream`, async ({ params }) => {
        if (params.id === 'yt:slow') await firstGate;
        return HttpResponse.json({ url: `/s/${String(params.id)}`, expiresAt: Date.now() + 3_600_000 });
      }),
    );
    const player = await freshPlayer();
    const slow = player.load('yt:slow');
    await player.load('yt:fast');
    releaseFirst();
    await slow;
    expect(audio().src).toBe('http://api.sonare.test/s/yt:fast');
    expect(player.getStatus().trackId).toBe('yt:fast');
  });

  it('WEB-PLAYER-005 a stream that cannot be resolved says why, by its error code', async () => {
    server.use(
      http.get(`${API}/tracks/:id/stream`, () => apiError(503, 'NO_AUDIO_STREAM', 'No audio stream for this video')),
    );
    const player = await freshPlayer();
    await expect(player.playTrackId('yt:t1')).rejects.toMatchObject({ code: 'NO_AUDIO_STREAM' });
    expect(player.getStatus()).toMatchObject({
      loading: false,
      error: "This song can't be played right now. Try another one.",
    });
  });

  it("WEB-PLAYER-026 a song that can't load stops the one being left and says why in plain words", async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await player.playTrackId('yt:first');
    const el = audio();
    el.duration = 262;
    el.currentTime = 133;
    expect(el.getAttribute('src')).toBeTruthy();
    expect(el.paused).toBe(false);

    // Offline: the next song's stream can't be fetched.
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    server.use(http.get(`${API}/tracks/:id/stream`, () => HttpResponse.error()));
    await expect(player.playTrackId('yt:next')).rejects.toBeTruthy();
    expect(el.paused).toBe(true);
    expect(el.getAttribute('src')).toBeNull();
    expect(player.getStatus()).toMatchObject({
      trackId: 'yt:next',
      playing: false,
      loading: false,
      error: "You're offline. This song needs internet to play",
    });

    // Online, but Sonare can't be reached: also in plain words, not "Failed to fetch".
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    await expect(player.playTrackId('yt:third')).rejects.toBeTruthy();
    expect(player.getStatus().error).toBe("Couldn't reach Sonare. Check your connection and try again");
  });

  it('WEB-PLAYER-006 reports buffering between waiting and playing', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    const states: boolean[] = [];
    player.onPlaybackChange((s) => states.push(s.loading));
    await player.load('yt:t1');
    audio().fire('waiting');
    expect(player.getStatus().loading).toBe(true);
    audio().fire('playing');
    expect(player.getStatus().loading).toBe(false);
    expect(states).toContain(true);
  });

  it('WEB-PLAYER-007 flags a muxed (video) fallback stream', async () => {
    streamEndpoint({ muxed: true });
    const player = await freshPlayer();
    await player.load('yt:t1');
    expect(player.getStatus().muxed).toBe(true);
  });
});

describe('recovering from errors', () => {
  it('WEB-PLAYER-008 a media error re-resolves the url once without showing an error', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await player.playTrackId('yt:t1');
    audio().fire('error');
    await vi.waitFor(() => expect(audio().src).toMatch(/yt:t1-2$/));
    expect(player.getStatus().error).toBeNull();
  });

  it('WEB-PLAYER-009 a second media error on the same track shows "Playback failed"', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await player.playTrackId('yt:t1');
    audio().fire('error');
    await vi.waitFor(() => expect(audio().src).toMatch(/-2$/));
    audio().fire('error');
    expect(player.getStatus()).toMatchObject({ error: 'Playback failed', loading: false });
  });

  it('WEB-PLAYER-010 retry fetches a fresh url and plays again, even after giving up', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await player.playTrackId('yt:t1');
    audio().fire('error');
    await vi.waitFor(() => expect(audio().src).toMatch(/-2$/));
    audio().fire('error');
    vi.mocked(audio().play).mockClear();
    await player.retry();
    expect(audio().src).toMatch(/-3$/);
    expect(audio().play).toHaveBeenCalledTimes(1);
  });

  it('WEB-PLAYER-011 a blocked autoplay asks the user to press play instead of reporting a failure', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await player.load('yt:t1');
    audio().playError = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    await player.play();
    expect(player.getStatus().error).toBe('Press play to start audio');
    audio().playError = new Error('decode');
    await player.play();
    expect(player.getStatus().error).toBe('Playback failed');
  });
});

/** Plays yt:t1 to 1:25 of 3:20; the lookup for its retry waits for `release()`. */
const playingAt85 = async () => {
  const lookups = new Map<string, number>();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  server.use(
    http.get(`${API}/tracks/:id/stream`, async ({ params }) => {
      const id = String(params.id);
      lookups.set(id, (lookups.get(id) ?? 0) + 1);
      const url = `/s/${id}-${lookups.get(id)}`;
      if (url.endsWith('yt:t1-2')) await gate;
      return HttpResponse.json({ url, expiresAt: Date.now() + 3_600_000 });
    }),
  );
  const player = await freshPlayer();
  await player.playTrackId('yt:t1');
  const el = audio();
  el.duration = 200;
  el.fire('playing');
  el.currentTime = 85;
  return { player, el, release };
};

/** The fresh stream is in the element: its length is known, and it plays if it was asked to. */
const streamBack = async (el: ScriptedAudio) => {
  await vi.waitFor(() => expect(el.src).toMatch(/yt:t1-2$/));
  await new Promise((r) => setTimeout(r));
  el.duration = 200;
  el.fire('loadedmetadata');
  if (!el.paused) el.fire('playing');
};

describe('carrying on after a stream error', () => {
  it('WEB-PLAYER-028 a stream error mid-song carries on from the same second, still playing', async () => {
    const { player, el, release } = await playingAt85();
    el.fire('error');
    expect(player.getStatus()).toMatchObject({ playing: true, loading: true, error: null });
    release();
    await streamBack(el);
    expect(player.getStatus()).toMatchObject({ playing: true, loading: false, positionMs: 85_000, error: null });

    // The one automatic retry is used up.
    el.fire('error');
    expect(player.getStatus()).toMatchObject({ error: 'Playback failed', loading: false });
  });

  it('WEB-PLAYER-029 a paused song stays paused at its second after a stream error, ready to play', async () => {
    const { player, el, release } = await playingAt85();
    player.pause();
    vi.mocked(el.play).mockClear();
    el.fire('error');
    release();
    await vi.waitFor(() => expect(el.src).toMatch(/yt:t1-2$/));
    // Not stuck on loading, nor back at 0:00, even before the browser fetches anything.
    await vi.waitFor(() => expect(player.getStatus()).toMatchObject({ loading: false, positionMs: 85_000 }));
    await streamBack(el);
    expect(el.play).not.toHaveBeenCalled();
    expect(player.getStatus()).toMatchObject({ playing: false, loading: false, positionMs: 85_000, error: null });
    expect(el.currentTime).toBe(85);
    player.toggle();
    expect(player.getStatus().playing).toBe(true);
  });

  it('WEB-PLAYER-030 a seek during the retry wins, before and after the fresh stream is found', async () => {
    const first = await playingAt85();
    first.el.fire('error');
    first.player.seek(30_000);
    first.release();
    await streamBack(first.el);
    expect(first.el.currentTime).toBe(30);
    expect(first.player.getStatus().playing).toBe(true);

    const second = await playingAt85();
    second.el.fire('error');
    second.release();
    await vi.waitFor(() => expect(second.el.src).toMatch(/yt:t1-2$/));
    second.player.seek(120_000);
    await streamBack(second.el);
    expect(second.el.currentTime).toBe(120);
    // Later loads of the element don't seek again.
    second.el.currentTime = 150;
    second.el.fire('loadedmetadata');
    expect(second.el.currentTime).toBe(150);
  });

  it('WEB-PLAYER-031 pause and play during the retry decide whether the song plays when it is back', async () => {
    const first = await playingAt85();
    first.el.fire('error');
    first.player.toggle();
    expect(first.player.getStatus().playing).toBe(false);
    vi.mocked(first.el.play).mockClear();
    first.release();
    await streamBack(first.el);
    expect(first.el.play).not.toHaveBeenCalled();
    expect(first.player.getStatus()).toMatchObject({ playing: false, loading: false, positionMs: 85_000 });

    const second = await playingAt85();
    second.player.pause();
    second.el.fire('error');
    second.player.toggle();
    expect(second.player.getStatus().playing).toBe(true);
    second.release();
    await streamBack(second.el);
    expect(second.player.getStatus()).toMatchObject({ playing: true, positionMs: 85_000 });
  });

  it('WEB-PLAYER-032 another song chosen during the retry plays from its start; the old one stays gone', async () => {
    const { player, el, release } = await playingAt85();
    el.fire('error');
    await player.playTrackId('yt:t2');
    release();
    await new Promise((r) => setTimeout(r, 30));
    expect(el.src).toMatch(/yt:t2-1$/);
    el.duration = 180;
    el.fire('loadedmetadata');
    el.fire('playing');
    expect(player.getStatus()).toMatchObject({ trackId: 'yt:t2', playing: true, positionMs: 0, durationMs: 180_000 });
  });

  it('WEB-PLAYER-033 an error before a resumed song could seek still starts it where it was asked to', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await player.playTrackId('yt:t1', false, 42_000);
    const el = audio();
    el.fire('error');
    await streamBack(el);
    expect(player.getStatus()).toMatchObject({ playing: true, positionMs: 42_000 });
  });

  it('WEB-PLAYER-034 a retry that finds no stream says why, stopped, and tells failure listeners once', async () => {
    const { player, el } = await playingAt85();
    const failed = vi.fn();
    player.onFailed(failed);
    server.use(http.get(`${API}/tracks/:id/stream`, () => apiError(503, 'NO_AUDIO_STREAM')));
    el.fire('error');
    await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
    expect(player.getStatus()).toMatchObject({
      playing: false,
      loading: false,
      error: "This song can't be played right now. Try another one.",
    });
  });
});

describe('the Retry button', () => {
  it('WEB-PLAYER-035 carries on from the second the song failed at, playing', async () => {
    const { player, el, release } = await playingAt85();
    release();
    el.fire('error');
    await streamBack(el);
    el.currentTime = 90;
    el.fire('error');
    expect(player.getStatus()).toMatchObject({ error: 'Playback failed', positionMs: 90_000 });

    const retried = player.retry();
    expect(player.getStatus()).toMatchObject({ playing: true, loading: true, positionMs: 90_000, error: null });
    await retried;
    expect(el.src).toMatch(/yt:t1-3$/);
    el.duration = 200;
    el.fire('loadedmetadata');
    el.fire('playing');
    expect(player.getStatus()).toMatchObject({ playing: true, loading: false, positionMs: 90_000, error: null });
    expect(el.currentTime).toBe(90);
  });

  it('WEB-PLAYER-036 keeps the second when the fresh stream dies at once or none is found', async () => {
    const { player, el, release } = await playingAt85();
    release();
    el.fire('error');
    await vi.waitFor(() => expect(el.src).toMatch(/yt:t1-2$/));
    await new Promise((r) => setTimeout(r));
    // Dead before its length was known.
    el.fire('error');
    expect(player.getStatus()).toMatchObject({ error: 'Playback failed', positionMs: 85_000 });

    // Then no stream at all, twice.
    server.use(http.get(`${API}/tracks/:id/stream`, () => apiError(503, 'NO_AUDIO_STREAM')));
    await expect(player.retry()).rejects.toThrow();
    await expect(player.retry()).rejects.toThrow();
    expect(player.getStatus()).toMatchObject({ playing: false, loading: false, positionMs: 85_000 });
    expect(player.getStatus().error).not.toBeNull();

    streamEndpoint();
    const seen: unknown[] = [];
    player.onPlaybackChange((s) => seen.push(s));
    const retried = player.retry();
    // What the screen was last told, while the stream is looked up.
    expect(seen.at(-1)).toMatchObject({ playing: true, loading: true, positionMs: 85_000 });
    await retried;
    el.duration = 200;
    el.fire('loadedmetadata');
    expect(player.getStatus()).toMatchObject({ playing: true, positionMs: 85_000, error: null });
    expect(el.currentTime).toBe(85);
  });

  it('WEB-PLAYER-037 a seek or pause while it looks for the stream wins, and so does another song', async () => {
    const { player, el, release } = await playingAt85();
    release();
    el.fire('error');
    await streamBack(el);
    el.fire('error');
    const retried = player.retry();
    player.seek(30_000);
    player.pause();
    await retried;
    el.duration = 200;
    el.fire('loadedmetadata');
    expect(player.getStatus()).toMatchObject({ playing: false, loading: false, positionMs: 30_000 });
    expect(el.currentTime).toBe(30);

    el.fire('error');
    const again = player.retry();
    await player.playTrackId('yt:t2');
    await again;
    expect(el.src).toMatch(/yt:t2-1$/);
    expect(player.getStatus()).toMatchObject({ trackId: 'yt:t2', playing: true, positionMs: 0 });
  });

  it('WEB-PLAYER-038 a song asked for part-way that found no stream starts there on Retry', async () => {
    server.use(http.get(`${API}/tracks/:id/stream`, () => apiError(503, 'NO_AUDIO_STREAM')));
    const player = await freshPlayer();
    await expect(player.playTrackId('yt:t1', false, 42_000)).rejects.toThrow();
    expect(player.getStatus()).toMatchObject({ playing: false, positionMs: 42_000 });
    streamEndpoint();
    await player.retry();
    const el = audio();
    el.duration = 200;
    el.fire('loadedmetadata');
    expect(el.currentTime).toBe(42);

    // Chosen again from its start, the old second is forgotten.
    await player.playTrackId('yt:t2');
    server.use(http.get(`${API}/tracks/:id/stream`, () => apiError(503, 'NO_AUDIO_STREAM')));
    await expect(player.playTrackId('yt:t3')).rejects.toThrow();
    expect(player.getStatus()).toMatchObject({ trackId: 'yt:t3', positionMs: 0 });
  });

  it('WEB-PLAYER-039 the play button works while Retry looks for a stream, even with nothing loaded', async () => {
    server.use(http.get(`${API}/tracks/:id/stream`, () => apiError(503, 'NO_AUDIO_STREAM')));
    const player = await freshPlayer();
    await expect(player.playTrackId('yt:t1', false, 42_000)).rejects.toThrow();
    streamEndpoint();
    const retried = player.retry();
    expect(audio().getAttribute('src')).toBeNull();
    player.toggle();
    expect(player.getStatus()).toMatchObject({ playing: false, positionMs: 42_000 });
    player.toggle();
    expect(player.getStatus()).toMatchObject({ playing: true, positionMs: 42_000 });
    player.toggle();
    await retried;
    expect(audio().play).not.toHaveBeenCalled();
    expect(player.getStatus()).toMatchObject({ playing: false, loading: false, positionMs: 42_000 });
  });
});

describe('a song that will not play', () => {
  it('WEB-PLAYER-027 tells failure listeners once the song is given up on, not for a recovered error or a blocked autoplay', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    const failed: string[] = [];
    player.onFailed((id) => failed.push(id));

    // The first media error is recovered by a fresh url; the second is final.
    await player.playTrackId('yt:t1');
    audio().fire('error');
    await vi.waitFor(() => expect(audio().src).toMatch(/-2$/));
    expect(failed).toEqual([]);
    audio().fire('error');
    expect(failed).toEqual(['yt:t1']);

    // Autoplay blocked: the user presses play, nothing to skip.
    await player.load('yt:t2');
    audio().playError = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    await player.play();
    expect(failed).toEqual(['yt:t1']);

    // A stream that can't be found at all.
    server.use(
      http.get(`${API}/tracks/:id/stream`, () => apiError(404, 'CONTENT_UNAVAILABLE', 'This video is not available')),
    );
    await expect(player.playTrackId('yt:gone')).rejects.toMatchObject({ code: 'CONTENT_UNAVAILABLE' });
    expect(failed).toEqual(['yt:t1', 'yt:gone']);
    expect(player.getStatus().error).toBe("This song isn't available right now. Try another one.");
  });
});

describe('transport controls', () => {
  it('WEB-PLAYER-012 toggle plays when paused and pauses when playing; does nothing with no track', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    player.toggle();
    expect(audio().play).not.toHaveBeenCalled();
    await player.load('yt:t1');
    player.toggle();
    await vi.waitFor(() => expect(audio().paused).toBe(false));
    player.toggle();
    expect(audio().paused).toBe(true);
  });

  it('WEB-PLAYER-013 seek clamps to the track and waits for a known duration', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await player.load('yt:t1');
    player.seek(10_000);
    expect(audio().currentTime).toBe(0); // duration unknown yet
    audio().duration = 200;
    player.seek(50_000);
    expect(audio().currentTime).toBe(50);
    player.seek(999_000);
    expect(audio().currentTime).toBe(200);
    player.seek(-5_000);
    expect(audio().currentTime).toBe(0);
  });

  it('WEB-PLAYER-014 notifies ended-listeners when a track finishes', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    const ended = vi.fn();
    const off = player.onEnded(ended);
    await player.load('yt:t1');
    audio().fire('ended');
    expect(ended).toHaveBeenCalledTimes(1);
    off();
    audio().fire('ended');
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('WEB-PLAYER-015 a playback listener gets the current state at once and stops after unsubscribing', async () => {
    const player = await freshPlayer();
    const fn = vi.fn();
    const off = player.onPlaybackChange(fn);
    expect(fn).toHaveBeenCalledWith(expect.objectContaining({ trackId: null, playing: false, positionMs: 0 }));
    off();
    player.setVolume(0.5);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('volume', () => {
  it('WEB-PLAYER-016 clamps, applies and remembers the volume', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await player.load('yt:t1');
    player.setVolume(0.3);
    expect(audio().volume).toBe(0.3);
    expect(localStorage.getItem('sonare_volume')).toBe('0.3');
    player.setVolume(4);
    expect(player.getVolume()).toBe(1);
    player.setVolume(-1);
    expect(player.getVolume()).toBe(0);
  });

  it('WEB-PLAYER-017 mute goes to 0 and unmute restores the previous level', async () => {
    const player = await freshPlayer();
    player.setVolume(0.6);
    player.toggleMute();
    expect(player.getVolume()).toBe(0);
    player.toggleMute();
    expect(player.getVolume()).toBe(0.6);
  });

  it('WEB-PLAYER-018 unmuting after muting by dragging to 0 goes back to full volume', async () => {
    const player = await freshPlayer();
    player.setVolume(0);
    player.toggleMute();
    expect(player.getVolume()).toBe(1);
  });

  it('WEB-PLAYER-019 starts at the remembered volume; bad or out-of-range values fall back safely', async () => {
    localStorage.setItem('sonare_volume', '0.4');
    expect((await freshPlayer()).getVolume()).toBe(0.4);
    localStorage.setItem('sonare_volume', 'loud');
    expect((await freshPlayer()).getVolume()).toBe(1);
    localStorage.setItem('sonare_volume', '7');
    expect((await freshPlayer()).getVolume()).toBe(1);
  });
});

describe('the next song', () => {
  /** Plays yt:a, names yt:b as next, and moves to 10 s before yt:a ends, where the next one is prepared. */
  const intoFirstSong = async (player: Awaited<ReturnType<typeof freshPlayer>>, at = 190) => {
    await player.playTrackId('yt:a');
    player.setNext({ id: 'yt:b', album: null }, null);
    const first = audio();
    first.duration = 200;
    first.currentTime = at;
    first.fire('timeupdate');
    return first;
  };

  it('WEB-PLAYER-020 gapless: the next song waits ready in a second element and starts as this one ends', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    const advanced = vi.fn();
    const ended = vi.fn();
    player.onAdvance(advanced);
    player.onEnded(ended);
    const first = await intoFirstSong(player);
    await vi.waitFor(() => expect(created[1]?.src).toContain('yt:b'));
    const second = created[1];
    expect(second.play).not.toHaveBeenCalled();
    second.fire('canplaythrough');
    first.fire('ended');
    expect(second.play).toHaveBeenCalled();
    expect(advanced).toHaveBeenCalledWith('yt:b');
    expect(ended).not.toHaveBeenCalled();
    expect(player.getStatus().trackId).toBe('yt:b');
    expect(first.getAttribute('src')).toBeNull();
  });

  it('WEB-PLAYER-021 with gapless and crossfade off, the next stream is looked up ahead and used', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    (await import('../../src/storage/settings')).updateSettings({ gapless: false });
    const rec = recordRequests();
    await intoFirstSong(player);
    await vi.waitFor(() => expect(rec.paths()).toContain('GET /tracks/yt%3Ab/stream?quality=high'));
    await player.playTrackId('yt:b');
    rec.stop();
    expect(rec.paths().filter((p) => p.includes('yt%3Ab'))).toHaveLength(1);
    expect(created).toHaveLength(1);
    expect(audio().src).toContain('yt:b');
  });

  it('WEB-PLAYER-022 skipping to the prepared song takes it over without loading it again', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    await intoFirstSong(player);
    await vi.waitFor(() => expect(created[1]?.src).toContain('yt:b'));
    created[1].fire('canplaythrough');
    const rec = recordRequests();
    await player.playTrackId('yt:b');
    rec.stop();
    expect(rec.seen).toHaveLength(0);
    expect(created[1].play).toHaveBeenCalled();
    expect(player.getStatus().trackId).toBe('yt:b');
  });

  it('WEB-PLAYER-023 a prepared song that is no longer next is dropped; one that fails loads at its turn', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    const ended = vi.fn();
    player.onEnded(ended);
    const first = await intoFirstSong(player);
    await vi.waitFor(() => expect(created[1]?.src).toContain('yt:b'));
    player.setNext({ id: 'yt:c', album: null }, null);
    expect(created[1].getAttribute('src')).toBeNull();

    server.use(http.get(`${API}/tracks/yt%3Ac/stream`, () => apiError(502, 'UPSTREAM_UNAVAILABLE')));
    first.fire('timeupdate');
    await new Promise((r) => setTimeout(r, 30));
    first.fire('timeupdate');
    first.fire('ended');
    expect(ended).toHaveBeenCalledTimes(1);
    expect(player.getStatus().trackId).toBe('yt:a');
  });

  it('WEB-PLAYER-024 nothing of the next song is fetched until 15 s before this one ends', async () => {
    streamEndpoint();
    const player = await freshPlayer();
    const rec = recordRequests();
    const first = await intoFirstSong(player, 100);
    await new Promise((r) => setTimeout(r, 30));
    expect(rec.paths().filter((p) => p.includes('yt%3Ab'))).toHaveLength(0);
    expect(created).toHaveLength(1);
    first.currentTime = 186;
    first.fire('timeupdate');
    await vi.waitFor(() => expect(created[1]?.src).toContain('yt:b'));
    rec.stop();
  });
});

describe('the song cache (web)', () => {
  it('WEB-PLAYER-025 a saved song plays from the song cache without a stream lookup; others are tagged to be saved', async () => {
    streamEndpoint();
    const saved = new Set(['/__sonare_song/yt%3Aa%3Ahigh']);
    vi.stubGlobal('caches', {
      open: async () => ({ match: async (url: string) => (saved.has(url) ? {} : undefined), delete: async () => true }),
    });
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: {} }, configurable: true });
    try {
      const player = await freshPlayer();
      const rec = recordRequests();
      await player.playTrackId('yt:a');
      expect(audio().getAttribute('src')).toBe('/__sonare_song/yt%3Aa%3Ahigh');
      expect(rec.paths().filter((p) => p.includes('/stream'))).toHaveLength(0);

      await player.playTrackId('yt:b');
      expect(audio().src).toContain('/api/v1/stream/yt:b');
      expect(new URL(audio().src).searchParams.get('sonare_ck')).toBe('yt:b:high');
      rec.stop();
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  });
});
