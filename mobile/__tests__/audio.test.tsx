import React from 'react';
import { NativeModules } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { AudioEngine } from '../src/components/music/AudioEngine';
import { api } from '../src/data/api';
import { EQ_PRESET_GAINS, useSettingsStore } from '../src/data/settings';
import { useAudioStore } from '../src/store/audio';
import { usePlayerStore } from '../src/store/player';
import { useModeStore } from '../src/store/mode';
import { cachedStreamUrl, useStreamCacheStore } from '../src/store/streamCache';
import { makeTrack } from '../test-utils';

const native = NativeModules.SonarePlayer as Record<string, jest.Mock>;
const { mockEventEmitter } = require('../jest.setup');

const a = makeTrack({ title: 'A', album: 'One' });
const b = makeTrack({ title: 'B', album: 'One' });
const c = makeTrack({ title: 'C', album: 'Two' });

/** The engine wires itself up once per JS runtime, so every test shares one. */
beforeAll(() => {
  jest.spyOn(api, 'stream').mockImplementation(async (id: string) => ({ url: `/api/v1/stream/${id}` }) as never);
  render(<AudioEngine />);
});

beforeEach(() => {
  // Nothing playing, so each test's first track is a fresh load.
  act(() => usePlayerStore.setState({ currentTrack: null, queue: [], repeat: 'off', shuffle: false }));
  useSettingsStore.setState({ eqPreset: 'Sonare', gapless: true, normalization: false });
  useAudioStore.setState({ enabled: true, bassBoost: 0, virtualizer: 0, speed: 1, crossfade: false });
  native.load.mockClear();
  native.setNext.mockClear();
  native.setAudioEffects.mockClear();
  native.setSpeed.mockClear();
  native.setTransitions.mockClear();
});

const playFrom = async (track: typeof a, queue: (typeof a)[]) => {
  act(() => usePlayerStore.getState().playTrack(track, queue));
  await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: track.id })));
};

/** The playing song reaches `positionMs` of 200 s; the next one is prepared in the last 15 s. */
const reach = (positionMs: number) =>
  act(() => mockEventEmitter.emit('SonarePlayer.progress', { positionMs, durationMs: 200_000, bufferedMs: 0 }));

describe('AudioEngine and the native player', () => {
  it('MOB-AUD-001 sends the Audio screen settings to the native player whenever they change', () => {
    act(() => useSettingsStore.setState({ eqPreset: 'Bass' }));
    expect(native.setAudioEffects).toHaveBeenLastCalledWith({
      enabled: true,
      gains: EQ_PRESET_GAINS.Bass,
      bassBoost: 0,
      virtualizer: 0,
      normalization: false,
    });
    act(() =>
      useAudioStore.getState().update({
        bassBoost: 40,
        virtualizer: 20,
        speed: 1.25,
        pitch: 2,
        fades: true,
        crossfade: true,
        crossfadeMs: 8000,
      }),
    );
    expect(native.setAudioEffects).toHaveBeenLastCalledWith(
      expect.objectContaining({ bassBoost: 40, virtualizer: 20 }),
    );
    expect(native.setSpeed).toHaveBeenLastCalledWith(1.25);
    expect(native.setPitch).toHaveBeenLastCalledWith(2);
    expect(native.setFades).toHaveBeenLastCalledWith(true);
    expect(native.setTransitions).toHaveBeenLastCalledWith({ crossfadeMs: 8000, gapless: true });
    act(() => useAudioStore.getState().setBand(0, 9));
    expect(native.setAudioEffects).toHaveBeenLastCalledWith(
      expect.objectContaining({ gains: [9, ...EQ_PRESET_GAINS.Bass.slice(1)] }),
    );
    act(() => useAudioStore.getState().update({ enabled: false }));
    expect(native.setAudioEffects).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  });

  it('MOB-AUD-002 with gapless on, the next track is handed to the player in the last 15 s of this one', async () => {
    const stream = jest.mocked(api.stream);
    stream.mockClear();
    await playFrom(a, [a, b, c]);
    reach(100_000);
    await new Promise((r) => setTimeout(r, 20));
    // Nothing of the next song is fetched before then: a skip mustn't cost its download.
    expect(native.setNext).not.toHaveBeenCalledWith(expect.objectContaining({ id: b.id }));
    expect(stream.mock.calls.some(([id]) => id === b.id)).toBe(false);
    reach(186_000);
    await waitFor(() =>
      expect(native.setNext).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: b.id, url: expect.stringContaining(`/api/v1/stream/${b.id}`), album: 'One' }),
      ),
    );
  });

  it('MOB-AUD-003 when the player moves on by itself, the queue follows without loading the track again', async () => {
    await playFrom(a, [a, b, c]);
    reach(190_000);
    await waitFor(() => expect(native.setNext).toHaveBeenLastCalledWith(expect.objectContaining({ id: b.id })));
    native.load.mockClear();

    act(() => mockEventEmitter.emit('SonarePlayer.advance', { mediaId: b.id }));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(b.id);
    // Then the one after it is prepared, near the end of this one.
    reach(190_000);
    await waitFor(() => expect(native.setNext).toHaveBeenLastCalledWith(expect.objectContaining({ id: c.id })));
    expect(native.load).not.toHaveBeenCalled();

    // Progress now belongs to the new track.
    reach(1234);
    expect(usePlayerStore.getState().positionMs).toBe(1234);
  });

  it('MOB-AUD-004 with gapless and crossfade off, no next track is handed over', async () => {
    act(() => useSettingsStore.setState({ gapless: false }));
    await playFrom(a, [a, b, c]);
    reach(190_000);
    await new Promise((r) => setTimeout(r, 20));
    expect(native.setNext).not.toHaveBeenCalledWith(expect.objectContaining({ id: b.id }));
    expect(native.setNext).toHaveBeenLastCalledWith(null);
  });

  it('MOB-AUD-012 a streamed song is cached under its id and format, since its url changes every time', async () => {
    await playFrom(a, [a]);
    expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: a.id, cacheKey: `${a.id}:high` }));
  });

  it('MOB-AUD-005 at the end of the queue the player is told there is nothing next', async () => {
    await playFrom(c, [a, b, c]);
    reach(190_000);
    await waitFor(() => expect(native.setNext).toHaveBeenLastCalledWith(null));
  });

  it('MOB-AUD-006 a move to a track the queue no longer has reloads the current one', async () => {
    await playFrom(a, [a, b]);
    native.load.mockClear();
    act(() => mockEventEmitter.emit('SonarePlayer.advance', { mediaId: 'yt:gone' }));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(a.id);
    await waitFor(() => expect(native.load).toHaveBeenCalledWith(expect.objectContaining({ id: a.id })));
  });

  it('MOB-AUD-008 a stream url the player gave up on is reloaded fresh where it stopped, twice at most', async () => {
    const inApp = require('../src/youtube/inApp');
    const refresh = jest.spyOn(inApp, 'refreshInAppSession').mockResolvedValue(undefined);
    // Nothing after it, so the last refusal stays on the error rather than skipping on.
    await playFrom(a, [a]);
    native.load.mockClear();

    const refused = { message: 'ERROR_CODE_IO_BAD_HTTP_STATUS: 403', code: 'ERROR_CODE_IO_BAD_HTTP_STATUS' };
    for (const positionMs of [42_000, 43_000]) {
      act(() => mockEventEmitter.emit('SonarePlayer.error', { ...refused, mediaId: a.id, positionMs }));
      await waitFor(() =>
        expect(native.load).toHaveBeenCalledWith(expect.objectContaining({ id: a.id, startMs: positionMs })),
      );
      expect(usePlayerStore.getState().error).toBeFalsy();
    }
    expect(refresh).toHaveBeenCalledTimes(2);

    // Refused a third time: that is shown instead of looping.
    act(() => mockEventEmitter.emit('SonarePlayer.error', { ...refused, mediaId: a.id, positionMs: 44_000 }));
    expect(usePlayerStore.getState().error).toContain('403');
    expect(refresh).toHaveBeenCalledTimes(2);
    refresh.mockRestore();
  });

  it('MOB-AUD-009 each progress level covers the stretch since the last event; a seek is skipped', async () => {
    const waves = require('../src/store/waveforms');
    const note = jest.spyOn(waves, 'noteLevel').mockImplementation(() => {});
    await playFrom(a, [a, b]);
    const progress = (positionMs: number, level: number) =>
      act(() =>
        mockEventEmitter.emit('SonarePlayer.progress', { positionMs, durationMs: 200_000, bufferedMs: 0, level }),
      );

    progress(1000, 0.2);
    progress(1500, 0.4);
    progress(2000, 0.3);
    // A jump forward (seek): that level holds audio from before it.
    progress(60_000, 0.9);
    progress(60_500, 0.5);
    expect(note.mock.calls).toEqual([
      [a.id, 200_000, 1000, 1500, 0.4],
      [a.id, 200_000, 1500, 2000, 0.3],
      [a.id, 200_000, 60_000, 60_500, 0.5],
    ]);
    note.mockRestore();
  });

  it('MOB-AUDIO-RESUME-001 a restored queue loads paused, at the saved position; the next load starts at 0', async () => {
    act(() =>
      usePlayerStore.getState().restore({
        queue: [a, b],
        currentTrack: b,
        positionMs: 61_000,
        shuffle: false,
        repeat: 'off',
        playingFrom: null,
      }),
    );
    await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: b.id })));
    expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ startMs: 61_000, autoplay: false }));
    expect(usePlayerStore.getState().startAtMs).toBeNull();

    await playFrom(c, [c]);
    expect(native.load.mock.calls.at(-1)![0]).not.toHaveProperty('startMs');
  });

  it("MOB-AUD-013 a song that can't load stops the one being left and says why in plain words", async () => {
    const NetInfo = require('@react-native-community/netinfo');
    const stream = jest.mocked(api.stream);
    const offline = makeTrack({ title: 'Offline' });
    const later = makeTrack({ title: 'Later' });
    const other = makeTrack({ title: 'Other' });

    // No connection: the song being left is stopped, not left playing under a stopped screen.
    // Each failing song is the last in its queue, so the player stays on its error.
    await playFrom(a, [a, offline]);
    native.stop.mockClear();
    NetInfo.fetch.mockResolvedValueOnce({ isConnected: false, isInternetReachable: false });
    stream.mockRejectedValueOnce(new Error('Network request failed'));
    act(() => usePlayerStore.getState().playNext());
    await waitFor(() => expect(usePlayerStore.getState().error).toBe("You're offline, and this song isn't downloaded"));
    expect(native.stop).toHaveBeenCalledTimes(1);
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(usePlayerStore.getState().buffering).toBe(false);
    expect(native.load).not.toHaveBeenCalledWith(expect.objectContaining({ id: offline.id }));

    // Connected, but Sonare can't be reached.
    stream.mockRejectedValueOnce(new Error('Network request failed'));
    act(() => usePlayerStore.getState().playTrack(later, [later]));
    await waitFor(() =>
      expect(usePlayerStore.getState().error).toBe("Couldn't reach Sonare. Check your connection and try again"),
    );

    // Anything else keeps its own message.
    stream.mockRejectedValueOnce(new Error('This video is private'));
    act(() => usePlayerStore.getState().playTrack(other, [other]));
    await waitFor(() => expect(usePlayerStore.getState().error).toBe('This video is private'));
  });

  it('MOB-AUD-014 when the connection returns, a song that failed for want of it loads again, paused', async () => {
    const NetInfo = require('@react-native-community/netinfo');
    const stream = jest.mocked(api.stream);
    const song = makeTrack({ title: 'Comes back' });
    // Every listener NetInfo was given, as the real one tells them all.
    const broadcast = (connected: boolean) =>
      act(() =>
        NetInfo.addEventListener.mock.calls.forEach(([listener]: [(s: object) => void]) =>
          listener({ isConnected: connected, isInternetReachable: connected }),
        ),
      );

    NetInfo.fetch.mockResolvedValueOnce({ isConnected: false, isInternetReachable: false });
    stream.mockRejectedValueOnce(new Error('Network request failed'));
    broadcast(false);
    act(() => usePlayerStore.getState().playTrack(song, [song]));
    await waitFor(() => expect(usePlayerStore.getState().error).toBe("You're offline, and this song isn't downloaded"));
    native.load.mockClear();

    broadcast(true);
    await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: song.id })));
    expect(usePlayerStore.getState().error).toBeNull();
    expect(usePlayerStore.getState().isPlaying).toBe(false);

    // Any other failure keeps its message: a reconnect doesn't fix it.
    stream.mockRejectedValueOnce(new Error('This video is private'));
    act(() => usePlayerStore.getState().retry());
    await waitFor(() => expect(usePlayerStore.getState().error).toBe('This video is private'));
    native.load.mockClear();
    broadcast(false);
    broadcast(true);
    expect(usePlayerStore.getState().error).toBe('This video is private');
    expect(native.load).not.toHaveBeenCalled();
  });
});

describe('streaming ahead', () => {
  const info = (id: string, extra: object = {}) => ({
    url: `/api/v1/stream/${id}`,
    expiresAt: Date.now() + 3600_000,
    itag: 251,
    contentLength: 4_000_000,
    ...extra,
  });

  it("MOB-AUD-010 the next song's stream is looked up in this one's last 15 s, so moving on starts it without asking again", async () => {
    const stream = jest.spyOn(api, 'stream').mockImplementation(async (id: string) => info(id) as never);
    await playFrom(a, [a, b, c]);
    const asked = () => stream.mock.calls.map((call) => call[0]);
    reach(190_000);
    await waitFor(() => expect(asked()).toContain(b.id));
    // In the quality picked in Settings.
    expect(stream).toHaveBeenCalledWith(b.id, 'high');
    stream.mockClear();
    act(() => usePlayerStore.getState().playNext());
    await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: b.id })));
    expect(asked()).not.toContain(b.id);
    // …and the one after it is looked up in turn, near the end of this one.
    reach(190_000);
    await waitFor(() => expect(asked()).toContain(c.id));
    stream.mockRestore();
    jest.spyOn(api, 'stream').mockImplementation(async (id: string) => ({ url: `/api/v1/stream/${id}` }) as never);
  });

  it('MOB-AUD-011 a url refused mid-song is swapped for a fresh one of the same file, without reloading the song', async () => {
    const inApp = require('../src/youtube/inApp');
    const refresh = jest.spyOn(inApp, 'refreshInAppSession').mockResolvedValue(undefined);
    let n = 0;
    const stream = jest
      .spyOn(api, 'stream')
      .mockImplementation(async (id: string) => info(id, { url: `/api/v1/stream/${id}?n=${n++}` }) as never);
    await playFrom(a, [a]);
    const loadedUrl = native.load.mock.calls.at(-1)![0].url as string;
    native.load.mockClear();
    native.replaceUrl.mockClear();

    act(() => mockEventEmitter.emit('SonarePlayer.streamRefused', { mediaId: a.id, url: loadedUrl }));
    await waitFor(() => expect(native.replaceUrl).toHaveBeenCalledTimes(1));
    const [from, to] = native.replaceUrl.mock.calls[0];
    expect(from).toBe(loadedUrl);
    expect(to).not.toBe(loadedUrl);
    expect(to).toContain(`/api/v1/stream/${a.id}`);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(native.load).not.toHaveBeenCalled();

    // The retries of the same refusal are answered once.
    act(() => mockEventEmitter.emit('SonarePlayer.streamRefused', { mediaId: a.id, url: loadedUrl }));
    await new Promise((r) => setTimeout(r, 20));
    expect(native.replaceUrl).toHaveBeenCalledTimes(1);

    // A different file can't carry on from the same byte: left to the reload.
    stream.mockImplementation(async (id: string) => info(id, { url: `/x/${id}`, itag: 140 }) as never);
    act(() => mockEventEmitter.emit('SonarePlayer.streamRefused', { mediaId: a.id, url: 'http://other/url' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(native.replaceUrl).toHaveBeenCalledTimes(1);

    refresh.mockRestore();
    stream.mockRestore();
    jest.spyOn(api, 'stream').mockImplementation(async (id: string) => ({ url: `/api/v1/stream/${id}` }) as never);
  });
});

describe('offline from the stream cache', () => {
  afterEach(async () => {
    act(() => useModeStore.setState({ mode: 'online' }));
    native.streamCacheEntries.mockResolvedValue([]);
    await act(() => useStreamCacheStore.getState().refresh());
    act(() => usePlayerStore.setState({ error: null }));
  });

  it('MOB-AUD-015 offline, a streamed song the cache holds whole plays from it with no stream lookup; Next skips the rest', async () => {
    native.streamCacheEntries.mockResolvedValue([
      { key: `${a.id}:251`, complete: true },
      { key: `${b.id}:251`, complete: false },
      { key: `${c.id}:high`, complete: true },
    ]);
    await act(() => useStreamCacheStore.getState().refresh());
    act(() => useModeStore.setState({ mode: 'offline' }));
    const stream = jest.mocked(api.stream);
    stream.mockClear();
    await playFrom(a, [a, b, c]);
    expect(native.load).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: a.id, url: cachedStreamUrl(`${a.id}:251`), cacheKey: `${a.id}:251` }),
    );
    // B is only half saved: Next goes on to C, from its own saved format.
    act(() => usePlayerStore.getState().playNext());
    await waitFor(() =>
      expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: c.id, cacheKey: `${c.id}:high` })),
    );
    expect(stream).not.toHaveBeenCalled();

    // Back online, songs stream as before.
    act(() => useModeStore.setState({ mode: 'online' }));
    await playFrom(b, [b]);
    expect(native.load).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: b.id, url: expect.stringContaining('/api/v1/stream/') }),
    );
  });

  it('MOB-AUD-016 a stream that loads is remembered for offline; a song the cache let go says it needs the internet', async () => {
    await playFrom(a, [a]);
    expect(useStreamCacheStore.getState().tracks[0]?.id).toBe(a.id);

    native.streamCacheEntries.mockResolvedValue([{ key: `${b.id}:251`, complete: true }]);
    await act(() => useStreamCacheStore.getState().refresh());
    act(() => useModeStore.setState({ mode: 'offline' }));
    await playFrom(b, [b]);
    // The cache made room meanwhile: the player can't open the song.
    native.streamCacheEntries.mockResolvedValue([]);
    act(() =>
      mockEventEmitter.emit('SonarePlayer.error', {
        code: 'ERROR_CODE_IO_NETWORK_CONNECTION_FAILED',
        message: 'Unable to connect',
        mediaId: b.id,
        positionMs: 0,
      }),
    );
    expect(usePlayerStore.getState().error).toBe("You're offline, and this song isn't downloaded");
    await waitFor(() => expect(useStreamCacheStore.getState().complete).toEqual({}));
  });
});

describe('skipping songs that will not play', () => {
  afterEach(() => act(() => usePlayerStore.setState({ error: null })));

  it('MOB-AUD-017 a song that fails is skipped by itself, three in a row at most; one that plays resets the count', async () => {
    const { useSnackbarStore } = require('../src/store/snackbar');
    const stream = jest.mocked(api.stream);
    const songs = ['D', 'E', 'F', 'G', 'H'].map((title) => makeTrack({ title }));
    const [d, e, f, g, h] = songs;
    const nativeError = (mediaId: string) =>
      act(() =>
        mockEventEmitter.emit('SonarePlayer.error', {
          message: 'Source error',
          code: 'ERROR_CODE_IO_UNSPECIFIED',
          mediaId,
        }),
      );

    // d breaks mid-song: e plays instead, still playing, and the snackbar says what happened.
    await playFrom(d, songs);
    nativeError(d.id);
    await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: e.id })));
    expect(usePlayerStore.getState()).toMatchObject({ currentTrack: e, isPlaying: true, error: null });
    expect(useSnackbarStore.getState().current).toMatchObject({ title: "Couldn't play “D”", icon: 'skip-forward' });

    // e breaks too, and f's stream can't even be found: two more skips, to g…
    stream.mockRejectedValueOnce(new Error('This video is not available'));
    nativeError(e.id);
    await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: g.id })));
    expect(native.load).not.toHaveBeenCalledWith(expect.objectContaining({ id: f.id }));

    // …and the fourth failure in a row stops on its error instead of running down the queue.
    nativeError(g.id);
    expect(usePlayerStore.getState()).toMatchObject({ currentTrack: g, isPlaying: false });
    expect(usePlayerStore.getState().error).toBe('Source error');
    expect(native.load).not.toHaveBeenCalledWith(expect.objectContaining({ id: h.id }));

    // A song that plays ends the run. Two skips (d → e → f), then f plays a while before it
    // breaks: that starts a new run, so g and h are still reached.
    const skipsTo = async (from: typeof d, to: typeof d) => {
      nativeError(from.id);
      await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: to.id })));
    };
    act(() => usePlayerStore.getState().playTrack(d, songs));
    await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: d.id })));
    await skipsTo(d, e);
    await skipsTo(e, f);
    reach(5_000);
    await skipsTo(f, g);
    await skipsTo(g, h);
    expect(usePlayerStore.getState()).toMatchObject({ currentTrack: h, isPlaying: true });

    // Nothing after it: the last song stays on its error.
    act(() => usePlayerStore.getState().playTrack(h, songs));
    await waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: h.id })));
    nativeError(h.id);
    expect(usePlayerStore.getState()).toMatchObject({ currentTrack: h, isPlaying: false, error: 'Source error' });
  });
});
