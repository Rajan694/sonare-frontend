import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import i18n, { errorText } from '../../i18n';
import { api } from '../../data/api';
import { NetworkError } from '../../data/http';
import { absoluteUrl, artworkUrl } from '../../data/config';
import { useAuthStore } from '../../data/auth';
import { requireAccount } from '../../data/accountGate';
import { queuePlay } from '../../data/sync';
import { API_QUALITY, useSettingsStore } from '../../data/settings';
import type { StreamInfo, Track } from '../../data/types';
import { SonarePlayer, type LoadOptions } from '../../native/SonarePlayer';
import { currentGains, useAudioStore } from '../../store/audio';
import { canUndoReplace, setPlayableCheck, usePlayerStore } from '../../store/player';
import { useLibraryStore } from '../../store/library';
import { useDevicePrefsStore } from '../../store/devicePrefs';
import { showSnackbar } from '../../store/snackbar';
import { localUriFor } from '../../store/downloads';
import { deviceUriFor, phoneSongsKnown, recheckOnDevice } from '../../store/localMusic';
import { cachedStreamKey, cachedStreamUrl, keyOfCachedStreamUrl, useStreamCacheStore } from '../../store/streamCache';
import { refreshInAppSession } from '../../youtube/inApp';
import { noteLevel, saveWaveforms, watchWaveform } from '../../store/waveforms';
import { watchPlayerPersistence } from '../../store/playerPersist';
import { loadResumePoints, noteResume, resumeAt, saveResumePoints } from '../../store/resumePoints';
import { formatDuration } from '../../lib/format';
import { useSpatialStore } from '../../store/spatial';
import { resolveSpatial } from '../../../../shared/spatial';
import { seekTarget } from '../../../../shared/player/seek';
import { useModeStore } from '../../store/mode';
import { useNetworkStore } from '../../store/network';
import { widgetQueue, widgetRowIndex } from '../../lib/widgetQueue';
import { startNativeLabels } from '../../lib/nativeLabels';
import { isNetworkError } from '../../../../shared/i18n/errorText';
import { createAutoSkip } from '../../../../shared/player/autoSkip';
import { newRecentId } from '../../../../shared/player/recentQueues';

// A play counts once the listener has heard 30s, or half of anything shorter. Asking for
// a stream url doesn't count, or skipping through a queue would inflate every count.
const PLAY_THRESHOLD_MS = 30_000;

/** Which track the native player holds, once its stream has been handed over. */
let loadedId: string | null = null;
/** The player service closed under a loaded song (swiped from Recents): Play loads it again. */
let closed = false;
let listen: { trackId: string; startedAt: number; counted: boolean } | null = null;
/** The previous progress event, so each level covers the stretch between two of them. */
let lastProgress: { trackId: string; positionMs: number } | null = null;
let endedHandled = false;
/** Bumped per load so a slow stream fetch for a skipped track is ignored. */
let loadToken = 0;
let started = false;
/** Set when the native player moved on by itself, so the store change that follows doesn't reload. */
let advancedTo: string | null = null;
/** The next track the native player holds; undefined when it holds nothing we know of. */
let nextSent: string | null | undefined;
let nextToken = 0;
/** The track whose last 15 s already asked for the next one (once per track). */
let nextDueFor: string | null = null;
/**
 * The store is taking over a play or pause the native player reported. Sent back, it would undo
 * a newer one: a quick pause and play from the lock screen then went on switching forever.
 */
let fromNative = false;

/**
 * How long before the end of a song the next one is looked up and handed to the player, which
 * then starts downloading it. Late, so a song that is skipped or stopped never costs the next
 * one's download; still time for gapless and the crossfade.
 */
const PREPARE_BEFORE_END_MS = 15_000;

/** The current song is in its last PREPARE_BEFORE_END_MS (at the playback speed). */
const nearEnd = (): boolean => {
  const { positionMs, durationMs } = usePlayerStore.getState();
  if (!(durationMs > 0)) return false;
  return (durationMs - positionMs) / (useAudioStore.getState().speed || 1) <= PREPARE_BEFORE_END_MS;
};
/** Reloads after the player gave up on a refused stream url; a couple per track. */
let reloads: { trackId: string; count: number } | null = null;
const MAX_RELOADS = 2;

const current = () => usePlayerStore.getState().currentTrack;

/**
 * Stream urls already looked up, by track. The next track's is fetched while the current one
 * plays (prefetchNext), so skipping or reaching the end doesn't wait for YouTube.
 */
const streams = new Map<string, StreamInfo>();
const pendingStreams = new Map<string, Promise<StreamInfo>>();
const MAX_STREAMS = 20;

const knownStream = (id: string): StreamInfo | undefined => {
  const info = streams.get(id);
  // A minute of margin: a url that expires while it loads is no use.
  return info && info.expiresAt > Date.now() + 60_000 ? info : undefined;
};

// A new streaming quality applies from the next track: looked-up urls are for the old one.
useSettingsStore.subscribe((state, prev) => {
  if (state.streamQuality !== prev.streamQuality) streams.clear();
});

const fetchStream = (track: Track): Promise<StreamInfo> => {
  let pending = pendingStreams.get(track.id);
  if (!pending) {
    pending = api
      .stream(track.id, API_QUALITY[useSettingsStore.getState().streamQuality] ?? 'auto')
      .then((info) => {
        streams.delete(track.id);
        streams.set(track.id, info);
        if (streams.size > MAX_STREAMS) streams.delete(streams.keys().next().value!);
        return info;
      })
      .finally(() => pendingStreams.delete(track.id));
    pendingStreams.set(track.id, pending);
  }
  return pending;
};

/** Songs on the phone (downloads, music folders) play from it, online or not; everything else streams. */
const onPhone = (trackId: string): string | null => localUriFor(trackId) ?? deviceUriFor(trackId);

/** Offline, by choice or for want of a connection. */
const offline = () => useModeStore.getState().mode !== 'online' || !useNetworkStore.getState().connected;

/**
 * Offline, a streamed song the stream cache holds whole plays from it (store/streamCache), with
 * no stream lookup. Online it streams as usual; the player still reads what the cache has.
 */
const fromCache = (trackId: string): string | null => {
  if (!offline()) return null;
  const key = cachedStreamKey(trackId);
  return key ? cachedStreamUrl(key) : null;
};

// Next and the end of a song skip what can't play here: another device's files and, offline (by
// choice or for want of a connection), what isn't on the phone or whole in the stream cache.
setPlayableCheck((track) => {
  if (onPhone(track.id)) return true;
  if (track.source !== 'server') return !phoneSongsKnown();
  return !offline() || !!cachedStreamKey(track.id);
});

const streamUrl = async (track: Track): Promise<string> => {
  const local = onPhone(track.id) ?? fromCache(track.id);
  if (local) return local;
  return absoluteUrl((knownStream(track.id) ?? (await fetchStream(track))).url)!;
};

/** Look up the next track's stream now, so it starts at once when its turn comes. */
const prefetchNext = () => {
  const next = usePlayerStore.getState().upcomingTrack();
  if (!next || next.source !== 'server' || localUriFor(next.id) || fromCache(next.id) || knownStream(next.id)) return;
  fetchStream(next).catch(() => {
    // Asked again when the track loads.
  });
};

/** Refused urls being answered, with when; one refusal is answered once (JS timers stall in the background). */
const swapping = new Map<string, number>();
const SWAP_AGAIN_MS = 30_000;

/**
 * The server refused a stream url while the player was loading it (YouTube urls can stop
 * working mid-song). The player keeps retrying for a while and plays from its buffer, so
 * fetch a fresh url for the same file and hand it over: no reload, no gap.
 */
const swapRefusedStream = ({ mediaId, url }: { mediaId: string | null; url: string }) => {
  const now = Date.now();
  if (!mediaId || now - (swapping.get(url) ?? 0) < SWAP_AGAIN_MS) return;
  const player = usePlayerStore.getState();
  const track = player.currentTrack?.id === mediaId ? player.currentTrack : player.queue.find((t) => t.id === mediaId);
  if (!track || track.source !== 'server' || localUriFor(track.id)) return;
  swapping.set(url, now);
  const before = streams.get(mediaId);
  streams.delete(mediaId);
  refreshInAppSession()
    .catch(() => {})
    .then(() => fetchStream(track))
    .then((fresh) => {
      // The retry carries on from the same byte, so it must be the same file; anything else
      // is left to the reload once the player gives up.
      const sameFile =
        !before ||
        ((before.itag === undefined || before.itag === fresh.itag) &&
          (!before.contentLength || before.contentLength === fresh.contentLength));
      if (sameFile) SonarePlayer.replaceUrl(url, absoluteUrl(fresh.url)!);
    })
    .catch(() => {});
};

const loadOptions = (track: Track, url: string): LoadOptions => {
  const info = streams.get(track.id);
  return {
    id: track.id,
    url,
    // Streams are cached per track and format; files on the phone aren't cached. A song played
    // from the cache names the key it was saved under.
    ...(/^https?:/.test(url) && {
      cacheKey: keyOfCachedStreamUrl(url) ?? `${track.id}:${info?.itag ?? useSettingsStore.getState().streamQuality}`,
    }),
    title: track.title,
    artist: track.artist,
    album: track.album ?? undefined,
    artworkUrl: artworkUrl(track, 640),
  };
};

/**
 * In the current song's last 15 s: looks up the next track's stream and, while gapless or
 * crossfade is on, hands it to the native player so it can start it without a gap. Earlier, a
 * next track the player already holds is taken back (the queue changed).
 */
const prepareNext = async () => {
  const token = ++nextToken;
  if (!nearEnd()) {
    if (nextSent) {
      SonarePlayer.setNext(null);
      nextSent = null;
    }
    return;
  }
  prefetchNext();
  const next = usePlayerStore.getState().upcomingTrack();
  const wanted =
    (useSettingsStore.getState().gapless ||
      (useAudioStore.getState().crossfade && useAudioStore.getState().crossfadeMs > 0)) &&
    (next?.source === 'server' || (!!next && !!onPhone(next.id))) &&
    // A long track left part-way loads by itself, from where it was left.
    !!next &&
    !resumeAt(next.id) &&
    loadedId !== null &&
    loadedId === current()?.id;
  if (!wanted || !next) {
    if (nextSent !== null) SonarePlayer.setNext(null);
    nextSent = null;
    return;
  }
  if (nextSent === next.id) return;
  try {
    const url = await streamUrl(next);
    if (token !== nextToken) return;
    SonarePlayer.setNext(loadOptions(next, url));
    nextSent = next.id;
  } catch {
    // No stream for it yet: it loads normally once the current track ends.
  }
};

/** Sends the Audio screen's settings to the native player. */
const pushAudioSettings = () => {
  const audio = useAudioStore.getState();
  const settings = useSettingsStore.getState();
  SonarePlayer.setAudioEffects({
    enabled: audio.enabled,
    gains: currentGains(settings.eqPreset),
    bassBoost: audio.bassBoost,
    virtualizer: audio.virtualizer,
    normalization: settings.normalization,
  });
  SonarePlayer.setSpeed(audio.speed);
  SonarePlayer.setPitch(audio.pitch);
  SonarePlayer.setFades(audio.fades);
  SonarePlayer.setTransitions({
    crossfadeMs: audio.crossfade ? audio.crossfadeMs : 0,
    gapless: settings.gapless,
  });
};

/** Sends the spatial audio settings to the native player. */
const pushSpatialSettings = () => {
  const spatial = useSpatialStore.getState();
  const params = resolveSpatial(
    {
      enabled: spatial.enabled,
      mode: spatial.mode,
      preset: spatial.preset,
      custom: spatial.custom,
    },
    {
      bypass: spatial.bypass,
      renderer: 'headModel',
    },
  );
  SonarePlayer.setSpatialAudio(params);
};

/** Sends the headset button preferences to the native player. */
const pushHeadsetSettings = () => {
  SonarePlayer.setHeadsetActions(useDevicePrefsStore.getState().headsetActions);
};

/** When the muted-phone hint last showed; it waits a while before showing again. */
let volumeHintAt = 0;
const VOLUME_HINT_EVERY_MS = 20_000;

/**
 * Play pressed in the app with the phone's media volume at 0: say why nothing is heard, with a
 * button that turns it up. Not from the lock screen or a headset (no snackbar there).
 */
const checkMediaVolume = () => {
  if (AppState.currentState !== 'active' || Date.now() - volumeHintAt < VOLUME_HINT_EVERY_MS) return;
  SonarePlayer.mediaVolume()
    .then((volume) => {
      if (volume > 0 || !usePlayerStore.getState().isPlaying) return;
      volumeHintAt = Date.now();
      showSnackbar({
        title: i18n.t('player:engine.volumeOffTitle'),
        subtitle: i18n.t('player:engine.volumeOffBody'),
        icon: 'volume',
        action: { label: i18n.t('player:engine.turnUp'), onPress: () => SonarePlayer.raiseVolume() },
      });
    })
    .catch(() => {});
};

let lastLikedTrackId: string | null = null;
let lastLikedPlayId: number | null = null;
let lastLiked: boolean | null = null;

/** Synchronises the current song's favourite state to the native player / widget heart. */
const pushLikedState = () => {
  const { currentTrack, playId } = usePlayerStore.getState();
  const trackId = currentTrack?.id ?? null;
  const liked = currentTrack ? Boolean(useLibraryStore.getState().favouriteIds[currentTrack.id]) : false;
  if (trackId !== lastLikedTrackId || playId !== lastLikedPlayId || liked !== lastLiked) {
    lastLikedTrackId = trackId;
    lastLikedPlayId = playId;
    lastLiked = liked;
    SonarePlayer.setLiked(liked);
  }
};

let lastWidgetQueue = '';

/** The queue the home-screen player widget lists, sent when it (or what its buttons show) changes. */
const pushWidgetQueue = () => {
  const { queue, index, currentTrack, shuffle, repeat } = usePlayerStore.getState();
  const payload = widgetQueue({
    queue,
    index,
    currentTrack,
    gold: useModeStore.getState().mode === 'offline' || currentTrack?.source === 'local',
    shuffle,
    repeat,
    seekStep: useDevicePrefsStore.getState().seekStep,
  });
  const key = JSON.stringify(payload);
  if (key === lastWidgetQueue) return;
  lastWidgetQueue = key;
  SonarePlayer.setWidgetQueue(payload);
};

/** The widget's rewind / fast-forward: the same jump as Now Playing's buttons. */
const seekBySteps = (direction: 1 | -1) => {
  const step = useDevicePrefsStore.getState().seekStep;
  const now = usePlayerStore.getState();
  if (!step || !now.currentTrack) return;
  now.seekTo(seekTarget(now.positionMs, direction * step * 1000, now.durationMs || now.currentTrack.durationMs || 0));
};

/** The native player already plays `id` (it moved on by itself): take it over without reloading. */
const adopt = (id: string) => {
  advancedTo = null;
  ++loadToken; // a load still in flight for an older track must not replace this one
  loadedId = id;
  listen = { trackId: id, startedAt: Date.now(), counted: false };
  const adopted = current();
  if (adopted) watchWaveform(adopted);
  endedHandled = false;
  nextSent = undefined;
  nextDueFor = null;
  prepareNext();
};

/** "Start over" on the resume snackbar: back to 0:00, if that track is still the one playing. */
const startOver = (trackId: string) => {
  const player = usePlayerStore.getState();
  if (player.currentTrack?.id !== trackId) return;
  noteResume(trackId, 0, player.durationMs || player.currentTrack.durationMs || 0);
  if (loadedId === trackId) player.seekTo(0);
  else {
    // Still loading from the resume point: load again from the start.
    usePlayerStore.setState({ startAtMs: 0 });
    loadCurrent();
  }
};

/** A long track played again carries on where it was left; the snackbar says so and offers a restart. */
const resumePoint = (track: Track): number => {
  const at = resumeAt(track.id);
  // The Undo for a replaced queue matters more than this note; it stays on screen.
  if (at > 0 && AppState.currentState === 'active' && !canUndoReplace()) {
    showSnackbar({
      title: i18n.t('common:toast.resumingFrom', { duration: formatDuration(at) }),
      subtitle: i18n.t('common:toast.resumingFromDesc'),
      icon: 'play',
      action: { label: i18n.t('common:actions.startOver'), onPress: () => startOver(track.id) },
    });
  }
  return at;
};

// Read when used, so they follow the app language.
const offlineLoadError = () => i18n.t('player:engine.offlineNotDownloaded');
const networkLoadError = () => i18n.t('player:engine.cantReach');

/** Why a song couldn't load, in the listener's words rather than the network library's. */
const loadFailureMessage = async (e: unknown): Promise<string> => {
  const net = await NetInfo.fetch().catch(() => null);
  if (net && (net.isConnected === false || net.isInternetReachable === false)) {
    return offlineLoadError();
  }
  if (e instanceof NetworkError || isNetworkError(e)) return networkLoadError();
  return errorText(e, i18n.t('player:engine.couldNotLoad'));
};

/**
 * Nothing new is loaded yet, so the native player still holds the song being left. Unless it
 * is stopped, that song plays on while the app, mini-player and lock screen disagree about
 * what is playing (and the app offers no way to pause it). The notification goes with it.
 */
const stopLeftSong = () => {
  SonarePlayer.stop();
  usePlayerStore.getState().setBuffering(false);
};

/** A run of songs that wouldn't play: see shared/player/autoSkip. */
const autoSkip = createAutoSkip();

/**
 * The current song can't play. Show why, then move on to the next song by itself - a few in a
 * row at most, after which the player stays on the error.
 */
const failed = (message: string) => {
  const player = usePlayerStore.getState();
  const track = player.currentTrack;
  const wasPlaying = player.isPlaying;
  player.setError(message);
  if (!track) return;
  const next = player.nextForSkip();
  if (!autoSkip.shouldSkip(track.id, next?.id ?? null)) return;
  showSnackbar({
    title: i18n.t('common:toast.skippedUnplayable', { title: track.title }),
    subtitle: i18n.t('common:toast.skippedUnplayableDesc'),
    icon: 'skip-forward',
  });
  // setError paused the player; the next song carries on as this one was meant to.
  usePlayerStore.setState({ isPlaying: wasPlaying });
  usePlayerStore.getState().playNext();
};

const loadCurrent = async () => {
  const token = ++loadToken;
  closed = false;
  loadedId = null;
  listen = null;
  endedHandled = false;
  const player = usePlayerStore.getState();
  const track = player.currentTrack;
  if (!track) {
    SonarePlayer.stop();
    return;
  }
  if (track.source !== 'server' && !onPhone(track.id)) {
    stopLeftSong();
    failed(i18n.t('player:engine.onAnotherDevice'));
    return;
  }
  player.setBuffering(true);
  try {
    const url = await streamUrl(track);
    if (token !== loadToken) return;
    // A restored queue resumes where it was left, and so does a long track played part-way;
    // anything else starts at 0.
    const { startAtMs: asked } = usePlayerStore.getState();
    if (asked !== null) usePlayerStore.setState({ startAtMs: null });
    const startAtMs = asked ?? resumePoint(track);
    await SonarePlayer.load({
      ...loadOptions(track, url),
      autoplay: usePlayerStore.getState().isPlaying,
      ...(startAtMs && { startMs: startAtMs }),
    });
    if (token !== loadToken) return;
    loadedId = track.id;
    listen = { trackId: track.id, startedAt: Date.now(), counted: false };
    watchWaveform(track);
    // A stream (not a file on the phone): its details are kept for when it plays from the cache.
    if (/^https?:/.test(url)) useStreamCacheStore.getState().remember(track);
    // load() clears whatever next track the player held.
    nextSent = undefined;
    nextDueFor = null;
    prepareNext();
    // Paused while the stream was loading: nothing applied it yet, so apply it now.
    if (!usePlayerStore.getState().isPlaying) SonarePlayer.pause();
  } catch (e: unknown) {
    if (token !== loadToken) return;
    stopLeftSong();
    const message = await loadFailureMessage(e);
    if (token === loadToken) failed(message);
  }
};

/**
 * Wires the player store to the native player, once. This deliberately avoids React
 * effects: with the app in the background React Native pauses the JS timers React's
 * scheduler runs on, so "next" from the lock screen would wait until the app reopened.
 * A store subscription and native events run straight away.
 */
const startAudio = () => {
  if (started) return;
  started = true;

  // A fresh JS runtime (dev reload) while the service still plays: nothing owns that audio.
  if (!current()) SonarePlayer.stop();

  // Native -> store.
  SonarePlayer.onState((e) => {
    const player = usePlayerStore.getState();
    if (!e.mediaId || e.mediaId !== player.currentTrack?.id) return; // the previous item winding down
    player.setBuffering(e.buffering);
    if (e.ended) {
      if (!endedHandled) {
        endedHandled = true;
        player.onTrackEnded();
      }
      return;
    }
    endedHandled = false;
    // Paused or resumed from the lock screen, a headset, or an audio-focus loss.
    if (player.isPlaying === e.playWhenReady) return;
    fromNative = true;
    try {
      player.setIsPlaying(e.playWhenReady);
    } finally {
      fromNative = false;
    }
  });

  SonarePlayer.onProgress((e) => {
    const player = usePlayerStore.getState();
    if (!listen || listen.trackId !== player.currentTrack?.id || loadedId !== listen.trackId) return;
    player.setPositionMs(e.positionMs);
    if (e.positionMs > 0 && player.isPlaying) autoSkip.played();
    if (e.durationMs > 0 && e.durationMs !== player.durationMs) player.setDurationMs(e.durationMs);
    // The waveform: the level heard since the last event covers the stretch played since then.
    // After a seek (a jump) it holds audio from before it, so that one is skipped.
    const prev = lastProgress?.trackId === listen.trackId ? lastProgress.positionMs : null;
    const step = prev === null ? -1 : e.positionMs - prev;
    if (e.level !== undefined && step > 0 && step <= 2000 * useAudioStore.getState().speed) {
      noteLevel(listen.trackId, e.durationMs, prev!, e.positionMs, e.level);
    }
    lastProgress = { trackId: listen.trackId, positionMs: e.positionMs };
    noteResume(listen.trackId, e.positionMs, e.durationMs);
    if (nextDueFor !== listen.trackId && nearEnd()) {
      nextDueFor = listen.trackId;
      prepareNext();
    }
    const threshold = Math.min(PLAY_THRESHOLD_MS, player.durationMs / 2 || PLAY_THRESHOLD_MS);
    // History and Recent queues belong to an account; guests just listen.
    if (e.positionMs < threshold || useAuthStore.getState().status !== 'signedIn') return;
    // Heard: from now on the queue is kept in Recent queues when another one replaces it.
    if (!player.recentId) usePlayerStore.setState({ recentId: newRecentId() });
    if (!listen.counted) {
      listen.counted = true;
      queuePlay(player.currentTrack!, listen.startedAt, e.positionMs);
    }
  });

  SonarePlayer.onError((e) => {
    const track = current();
    // Offline, a song from the stream cache that the cache no longer holds whole (it made room).
    if (track && e.mediaId === track.id && offline() && cachedStreamKey(track.id) && !onPhone(track.id)) {
      useStreamCacheStore.getState().refresh();
      failed(offlineLoadError());
      return;
    }
    // A YouTube url that stopped working mid-song (403) and couldn't be swapped in time: get a
    // fresh one and carry on from there.
    if (reloads?.trackId !== track?.id) reloads = track ? { trackId: track.id, count: 0 } : null;
    if (
      e.code === 'ERROR_CODE_IO_BAD_HTTP_STATUS' &&
      track &&
      reloads &&
      e.mediaId === track.id &&
      reloads.count < MAX_RELOADS &&
      !localUriFor(track.id)
    ) {
      reloads.count++;
      streams.delete(track.id);
      refreshInAppSession()
        .catch(() => {})
        .then(() => {
          if (current()?.id !== track.id) return;
          usePlayerStore.setState({ startAtMs: e.positionMs || null });
          loadCurrent();
        });
      return;
    }
    // The native player's own English (its codes are ExoPlayer's): other languages get the plain text.
    failed(errorText({ message: e.message }, i18n.t('player:engine.playbackFailed')));
  });

  SonarePlayer.onRemote((e) => {
    const player = usePlayerStore.getState();
    if (e.command === 'next') player.playNext();
    else if (e.command === 'previous') player.playPrevious();
    else if (e.command === 'rewind') seekBySteps(-1);
    else if (e.command === 'forward') seekBySteps(1);
    else if (e.command === 'shuffle') player.toggleShuffle();
    else if (e.command === 'repeat') player.cycleRepeat();
    else if (e.command === 'playAt') {
      // A song tapped in the widget's queue: play it, even if the music was paused.
      const at = widgetRowIndex(player.queue, e.index ?? -1, e.id ?? '');
      if (at < 0) return;
      if (at !== player.index) player.playAt(at);
      usePlayerStore.getState().setIsPlaying(true);
    } else if (e.command === 'like') {
      const track = player.currentTrack;
      if (!track) return;
      requireAccount(i18n.t('library:account.saveSongs'), () => {
        const willLike = !useLibraryStore.getState().favouriteIds[track.id];
        useLibraryStore
          .getState()
          .toggleFavourite(track)
          .catch(() => {});
        if (AppState.currentState === 'active') {
          showSnackbar({
            title: willLike ? i18n.t('player:engine.addedToLiked') : i18n.t('player:engine.removedFromLiked'),
            subtitle: track.title,
            icon: willLike ? 'heart-filled' : 'heart',
          });
        }
      });
    }
  });

  SonarePlayer.onStreamRefused(swapRefusedStream);

  // Swiped from Recents: the service stopped the music and went, with the song it held. The
  // song stays current, paused where it was; playing it again loads it from there.
  SonarePlayer.onClosed(() => {
    const player = usePlayerStore.getState();
    ++loadToken; // a load still in flight lands on the old service
    loadedId = null;
    listen = null;
    nextSent = undefined;
    closed = !!player.currentTrack;
    if (player.currentTrack) usePlayerStore.setState({ startAtMs: player.positionMs || null });
    player.setBuffering(false);
    if (player.isPlaying) player.setIsPlaying(false);
  });

  // Gapless or crossfade: the player already started the next track. Move the queue along.
  SonarePlayer.onAdvance(({ mediaId }) => {
    const player = usePlayerStore.getState();
    const at = player.upcomingIndex();
    if (at < 0 || player.queue[at].id !== mediaId) {
      // The queue changed under the player: put back the track the queue says is current.
      loadCurrent();
      return;
    }
    advancedTo = mediaId;
    player.playAt(at);
  });

  // The connection came back after a song failed for want of it: load it again, paused, so the
  // mini player offers Play instead of a red retry that stayed until tapped.
  let connectedBefore: boolean | null = null;
  NetInfo.addEventListener((net) => {
    const connected = !!net.isConnected && net.isInternetReachable !== false;
    const { error, reloadPaused } = usePlayerStore.getState();
    if (connected && connectedBefore === false && (error === offlineLoadError() || error === networkLoadError())) {
      reloadPaused();
    }
    connectedBefore = connected;
  });

  // Partial waveforms are written every few seconds; write the latest before Android may stop the app.
  AppState.addEventListener('change', (next) => {
    if (next === 'background') {
      saveWaveforms();
      saveResumePoints();
    }
  });

  watchPlayerPersistence();
  loadResumePoints();

  // Which streamed songs the cache holds whole: read at start, again on going offline (by
  // choice or not) and whenever a song is left (it may have finished saving meanwhile).
  useStreamCacheStore.getState().hydrate();
  useNetworkStore.subscribe((state, prev) => {
    if (prev.connected && !state.connected) useStreamCacheStore.getState().refresh();
  });

  // Audio settings -> native, now and whenever they change (including when the phone's saved
  // ones finish loading).
  pushAudioSettings();
  useAudioStore.getState().hydrate();
  useAudioStore.subscribe((state, prev) => {
    pushAudioSettings();
    if (state.crossfade !== prev.crossfade || state.crossfadeMs !== prev.crossfadeMs) prepareNext();
  });
  pushSpatialSettings();
  useSpatialStore.getState().hydrate();
  useSpatialStore.subscribe(() => {
    pushSpatialSettings();
  });
  useSettingsStore.subscribe((state, prev) => {
    if (
      state.eqPreset !== prev.eqPreset ||
      state.normalization !== prev.normalization ||
      state.gapless !== prev.gapless
    ) {
      pushAudioSettings();
    }
    if (state.gapless !== prev.gapless) prepareNext();
  });
  pushHeadsetSettings();
  // Widget and notification texts in the app's language: now, and again on every language change
  // (the widget queue too, for its translated time left).
  startNativeLabels(pushWidgetQueue);
  useDevicePrefsStore.subscribe((state, prev) => {
    if (state.headsetActions !== prev.headsetActions) {
      pushHeadsetSettings();
    }
    if (state.seekStep !== prev.seekStep) pushWidgetQueue();
  });
  pushWidgetQueue();
  useModeStore.subscribe((state, prev) => {
    if (state.mode !== prev.mode) pushWidgetQueue();
    if (state.mode === 'offline' && prev.mode !== 'offline') {
      useStreamCacheStore.getState().refresh();
      recheckOnDevice();
    }
  });
  pushLikedState();
  useLibraryStore.subscribe((state, prev) => {
    if (state.favouriteIds !== prev.favouriteIds) {
      pushLikedState();
    }
  });

  // Store -> native.
  usePlayerStore.subscribe((state, prev) => {
    pushLikedState();
    if (
      state.queue !== prev.queue ||
      state.index !== prev.index ||
      state.currentTrack !== prev.currentTrack ||
      state.shuffle !== prev.shuffle ||
      state.repeat !== prev.repeat
    ) {
      pushWidgetQueue();
    }
    if (state.isPlaying && !prev.isPlaying) checkMediaVolume();
    // Another queue entry is current (the same song again counts: it can be in the queue twice).
    if (state.playId !== prev.playId) {
      reloads = null;
      useStreamCacheStore.getState().refresh();
      // Where the song being left was: a long one carries on from there next time.
      if (prev.currentTrack && loadedId === prev.currentTrack.id) {
        noteResume(prev.currentTrack.id, prev.positionMs, prev.durationMs || prev.currentTrack.durationMs || 0);
      }
      if (state.currentTrack && state.currentTrack.id === advancedTo) adopt(state.currentTrack.id);
      else loadCurrent(); // the new load carries play state and starts from 0
      return;
    }
    if (closed && state.seekRequest && state.seekRequest.nonce !== prev.seekRequest?.nonce) {
      usePlayerStore.setState({ startAtMs: state.seekRequest.ms || null });
    }
    if (closed && state.isPlaying && !prev.isPlaying) {
      loadCurrent();
      return;
    }
    if (state.queue !== prev.queue || state.repeat !== prev.repeat) prepareNext();
    const ready = loadedId !== null && loadedId === state.currentTrack?.id;
    if (ready && !fromNative && state.isPlaying !== prev.isPlaying) {
      if (state.isPlaying) SonarePlayer.play();
      else SonarePlayer.pause();
    }
    if (ready && state.seekRequest && state.seekRequest.nonce !== prev.seekRequest?.nonce) {
      SonarePlayer.seekTo(state.seekRequest.ms);
    }
  });
};

/** Mount once near the root; starts the audio wiring. Renders nothing. */
export const AudioEngine = () => {
  useEffect(startAudio, []);
  return null;
};
