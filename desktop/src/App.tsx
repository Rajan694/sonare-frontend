import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { MotionConfig } from 'motion/react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import type { Mode, Track } from './types';
import { CAPS } from './lib/caps';
import { hasInternet } from './lib/connectivity';
import { ModeContext } from './store/modeContext';
import { PlayerContext, defaultPlayerState, type PlayerStore } from './store/playerContext';
import { getPlaybackPosition, setPlaybackPosition } from './store/playbackPosition';
import type { PlayerState, PlayingFrom } from './types';
import * as queueOps from '../../shared/player/queue';
import { createAutoplay } from '../../shared/player/autoplay';
import { getDevicePrefs } from './storage/devicePrefs';
import { api } from './api/api';
import { getCurrentUser, initDevAuth, onAuthChange } from './api/auth';
import { accountQueue, queueChanged, savedQueue, setQueueSource } from './storage/playerPersist';
import { bindMediaSession, showInMediaSession, showPositionInMediaSession } from './audio/mediaSession';
import { bindMpris, showInMpris, showPositionInMpris } from './audio/mpris';
import { bindTray, showInTray } from './neutralino';
import type { SavedQueue } from '../../shared/player/savedQueue';
import * as player from './audio/player';
import { maybeRecordPlay, resetPlay } from './api/plays';
import { setSyncOnline, startBackgroundSync } from './api/sync';
import { loadSettings, updateSettings, useSettings } from './storage/settings';
import i18n from './i18n';
import { showToast } from './store/toasts';
import { noteResume, resumeAt } from './storage/resumePoints';
import { formatDuration } from './lib/format';
import { ServerWakeNotice } from './components/ui/ServerWakeNotice';
import { useDocumentTitle } from './lib/useDocumentTitle';
import { localLibrary } from './storage/local';
import { downloads } from './storage/downloads';
import AppShell from './components/layout/AppShell';
import Home from './screens/Home';
import './styles.css';
import './sonare.css';

/** A load that failed is already in the player's state (playbackError, shown with Retry). */
const inPlayerState = (): void => {};

// The web build's intro page at "/": its own chunk, so the music app doesn't load it.
const Landing = lazy(() => import('./screens/Landing'));
const Privacy = lazy(() => import('./screens/Privacy'));

/*
 * Every screen but Home is its own chunk, so a first visit downloads and runs less before Home
 * shows. They are all fetched in the background once the app is up (prefetchScreens), so opening
 * one later doesn't wait on the network, or fail on a connection that has since dropped.
 */
const screens = {
  Search: () => import('./screens/Search'),
  Library: () => import('./screens/Library'),
  Album: () => import('./screens/Album'),
  Artist: () => import('./screens/Artist'),
  PlaylistDetail: () => import('./screens/PlaylistDetail'),
  Playlists: () => import('./screens/Playlists'),
  NowPlaying: () => import('./screens/NowPlaying'),
  Lyrics: () => import('./screens/Lyrics'),
  Queue: () => import('./screens/Queue'),
  Equalizer: () => import('./screens/Equalizer'),
  ModeSwitch: () => import('./screens/ModeSwitch'),
  Settings: () => import('./screens/Settings'),
  Downloads: () => import('./screens/Downloads'),
  SignIn: () => import('./screens/SignIn'),
  ResetPassword: () => import('./screens/ResetPassword'),
  VerifyEmail: () => import('./screens/VerifyEmail'),
};
const Search = lazy(screens.Search);
const Library = lazy(screens.Library);
const Album = lazy(screens.Album);
const Artist = lazy(screens.Artist);
const PlaylistDetail = lazy(screens.PlaylistDetail);
const Playlists = lazy(screens.Playlists);
const NowPlaying = lazy(screens.NowPlaying);
const Lyrics = lazy(screens.Lyrics);
const Queue = lazy(screens.Queue);
const Equalizer = lazy(screens.Equalizer);
const ModeSwitch = lazy(screens.ModeSwitch);
const Settings = lazy(screens.Settings);
const Downloads = lazy(screens.Downloads);
const SignIn = lazy(screens.SignIn);
const ResetPassword = lazy(screens.ResetPassword);
const VerifyEmail = lazy(screens.VerifyEmail);

/** Fetches the other screens while nothing else is going on, after the first page is up. */
const prefetchScreens = (): (() => void) => {
  const load = () => {
    for (const screen of Object.values(screens)) screen().catch(() => {});
  };
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(load, { timeout: 4000 });
    return () => window.cancelIdleCallback(handle);
  }
  const timer = setTimeout(load, 1500);
  return () => clearTimeout(timer);
};

type Playback = Omit<player.PlaybackStatus, 'positionMs'>;

const withoutPosition = (s: player.PlaybackStatus): Playback => {
  const { trackId, playing, loading, durationMs, muxed, error, volume } = s;
  return { trackId, playing, loading, durationMs, muxed, error, volume };
};

const samePlayback = (a: Playback, b: player.PlaybackStatus): boolean => {
  return (
    a.trackId === b.trackId &&
    a.playing === b.playing &&
    a.loading === b.loading &&
    a.durationMs === b.durationMs &&
    a.muxed === b.muxed &&
    a.error === b.error &&
    a.volume === b.volume
  );
};

// App's toasts come from effects and callbacks that live as long as the app: a fixed `t` with no
// language looks the language up at each call, so they follow a language change.
const t = i18n.getFixedT(null, 'common');

/** Runs inside the router + player providers so the tab title can follow both. */
const DocumentTitle = () => {
  useDocumentTitle();
  return null;
};

const App = () => {
  const [mode, setModeRaw] = useState<Mode>('online');
  const effectiveMode: Mode = CAPS.offlineMode ? mode : 'online';
  const { stayOffline } = useSettings();
  const stayOfflineRef = useRef(stayOffline);
  stayOfflineRef.current = stayOffline;
  // Track whether user explicitly changed mode in this session
  const userChangedMode = useRef(false);
  // Ensure connectivity check starts at most once per launch
  const launchCheckStarted = useRef(false);
  // Read inside queue updaters, which must not close over a stale mode.
  const modeRef = useRef<Mode>(effectiveMode);
  modeRef.current = effectiveMode;
  const setMode = (m: Mode) => {
    userChangedMode.current = true;
    if (!CAPS.offlineMode || m === mode) return;
    setModeRaw(m);
    if (m === 'online') {
      updateSettings({ stayOffline: false });
      showToast({ title: t('toast.connected'), icon: 'cloud', variant: 'acc' });
    } else {
      showToast({
        title: t('toast.switchedToOffline'),
        description: t('toast.showingMusicOnDevice'),
        icon: 'smartphone',
        variant: 'gold',
      });
    }
  };

  // "Stay offline until I switch back" survives restarts (FLOWS 1.1).
  useEffect(() => {
    if (CAPS.offlineMode && stayOffline) setModeRaw('offline');
  }, [stayOffline]);

  // Check internet connectivity once on launch for Neutralino window builds
  useEffect(() => {
    if (!CAPS.offlineMode || launchCheckStarted.current) return;
    launchCheckStarted.current = true;
    hasInternet().then((online) => {
      if (online || userChangedMode.current || stayOfflineRef.current) return;
      setModeRaw('offline');
      showToast({
        title: t('toast.noInternet'),
        description: t('toast.noInternetDesc'),
        icon: 'smartphone',
        variant: 'gold',
      });
    });
  }, []);
  // The connection came back while in Offline Mode: unless the listener chose "Stay offline until
  // I switch back", go Online again, as the Offline Mode dialog promises. Undo puts it back.
  useEffect(() => {
    if (!CAPS.offlineMode) return;
    const onOnline = () => {
      void hasInternet().then((online) => {
        if (!online || modeRef.current !== 'offline' || stayOfflineRef.current) return;
        setModeRaw('online');
        showToast({
          title: t('toast.backOnline'),
          description: t('toast.backOnlineDesc'),
          icon: 'cloud',
          variant: 'acc',
          action: { label: t('actions.undo'), onClick: () => setModeRaw('offline') },
        });
      });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const [playerState, setPlayerState] = useState<PlayerState>(defaultPlayerState);
  const currentTrack: Track | null = playerState.queue[playerState.index] ?? null;

  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const playerStateRef = useRef(playerState);
  playerStateRef.current = playerState;
  /**
   * A queue brought back from the last session (or another device) waits, paused, until Play:
   * loading it at launch would fetch a stream (in the Linux window, the whole song) for nothing.
   */
  const resume = useRef<{ playId: number; id: string; positionMs: number } | null>(null);
  /** Something was played this launch: a queue saved elsewhere doesn't replace it any more. */
  const playedThisLaunch = useRef(false);
  /** When the queue shown was saved, to tell whether the account's copy is newer. */
  const queueSavedAt = useRef(0);
  const lastPositionSave = useRef(0);
  /** The playId last seen by the save effect, to tell a new play from a queue edit. */
  const seenPlayId = useRef<number | null>(null);
  /**
   * A play asked for but not heard yet. Its queue isn't saved until it sounds: a play that
   * fails (offline, a dead stream) would otherwise replace the resume point, and Continue
   * listening on every device, with a song at 0:00 that never played.
   */
  const awaitingSound = useRef<number | null>(null);
  /** The playId of an entry the engine already started by itself (gapless / crossfade). */
  const adopted = useRef<number | null>(null);
  /** The queue a new list just replaced, for Undo; playId is the new queue's, so Undo ends when it moves on. */
  const replaced = useRef<{ state: PlayerState; positionMs: number; playId: number } | null>(null);
  /** Where the entry with this playId starts (Undo puts the old queue back mid-song). */
  const startAt = useRef<{ playId: number; positionMs: number } | null>(null);
  /** For the muted hint: whether it was playing at the last update, and when the hint last showed. */
  const wasPlaying = useRef(false);
  const mutedHintAt = useRef(0);

  // Everything about playback except the position, which lives in store/playbackPosition so
  // a position tick doesn't re-render the app (see there).
  const [playback, setPlayback] = useState<Playback>(() => withoutPosition(player.getStatus()));
  /** When the current listen began — used to key a play so a replay counts again. */
  const playStartedAt = useRef<number>(Date.now());

  useEffect(prefetchScreens, []);

  useEffect(() => {
    initDevAuth();
    loadSettings();
    startBackgroundSync();
    // Picks up downloads that were running when the app last closed.
    void downloads.init();
  }, []);

  /** Put back a saved queue, paused at its position. */
  const restoreQueue = (saved: SavedQueue<Track>) => {
    const playId = playerStateRef.current.playId + 1;
    resume.current = { playId, id: saved.queue[saved.index].id, positionMs: saved.positionMs };
    queueSavedAt.current = saved.savedAt;
    setPlaybackPosition(saved.positionMs);
    setPlayerState((prev) => ({
      ...prev,
      queue: saved.queue,
      index: saved.index,
      shuffle: saved.shuffle,
      repeat: saved.repeat,
      playingFrom: saved.playingFrom,
      playId,
    }));
  };

  // The queue comes back after a restart; signed in, a newer one saved on another device
  // (start on the phone, carry on here) wins until something is played.
  useEffect(() => {
    setQueueSource(() => {
      const s = playerStateRef.current;
      if (!s.queue.length) return null;
      return {
        queue: s.queue,
        index: s.index,
        positionMs: resume.current?.positionMs ?? player.getStatus().positionMs,
        shuffle: s.shuffle,
        repeat: s.repeat,
        playingFrom: s.playingFrom,
        savedAt: Date.now(),
      };
    });
    const local = savedQueue();
    if (local) restoreQueue(local);
    const fromAccount = () =>
      void accountQueue().then((saved) => {
        if (saved && !playedThisLaunch.current && saved.savedAt > queueSavedAt.current) restoreQueue(saved);
      });
    if (getCurrentUser()) fromAccount();
    return onAuthChange((user) => {
      if (user) fromAccount();
    });
  }, []);

  // Lock screen, notification and media-key controls; on Linux the media keys come through
  // MPRIS (audio/mpris.ts).
  useEffect(() => {
    const controls = {
      play: () => {
        if (!player.getStatus().playing) actionsRef.current.togglePlay();
      },
      pause: () => player.pause(),
      next: () => actionsRef.current.next(),
      previous: () => actionsRef.current.previous(),
      seekTo: (positionMs: number) => actionsRef.current.seek(positionMs),
    };
    const unbindSession = bindMediaSession(controls);
    const unbindMpris = bindMpris(controls);
    return () => {
      unbindSession();
      unbindMpris();
    };
  }, []);

  useEffect(() => {
    showInMediaSession(currentTrack, playback.playing);
    showInMpris(currentTrack, playback.playing);
  }, [currentTrack, playback.playing]);

  // The same controls in the window's tray menu.
  useEffect(() => {
    return bindTray({
      togglePlay: () => actionsRef.current.togglePlay(),
      next: () => actionsRef.current.next(),
      previous: () => actionsRef.current.previous(),
    });
  }, []);

  useEffect(() => showInTray(currentTrack, playback.playing), [currentTrack, playback.playing]);

  useEffect(() => {
    const { playId } = playerState;
    if (seenPlayId.current !== playId) {
      seenPlayId.current = playId;
      // A restored queue, and a song the engine already moved on to, need no wait.
      const alreadySure = resume.current?.playId === playId || adopted.current === playId;
      awaitingSound.current = playerState.queue.length && !alreadySure ? playId : null;
    }
    if (awaitingSound.current === playId) return;
    if (playerState.queue.length || queueSavedAt.current) queueChanged();
  }, [playerState]);

  // Plays held in Offline Mode upload in the background once the app is Online again.
  useEffect(() => setSyncOnline(effectiveMode === 'online'), [effectiveMode]);

  // Mirror the audio element's state: the position into its own store, the rest into React
  // only when something other than the position changed.
  useEffect(() => {
    return player.onPlaybackChange((s) => {
      // While the next song loads, the element can still be playing the one being left: its
      // position isn't the new song's, so it isn't shown, saved or counted as a listen.
      const ownPosition = !s.loading;
      // A restored queue shows its saved position until it plays.
      if (!resume.current && ownPosition) setPlaybackPosition(s.positionMs);
      if (ownPosition) {
        showPositionInMediaSession(s.positionMs, s.durationMs);
        showPositionInMpris(s.positionMs, s.durationMs);
      }
      // The first sound of a new play saves its queue (held until now, see awaitingSound).
      const firstSound = s.playing && ownPosition && awaitingSound.current === playerStateRef.current.playId;
      if (firstSound) awaitingSound.current = null;
      if (s.playing && ownPosition && (firstSound || Date.now() - lastPositionSave.current >= 5000)) {
        lastPositionSave.current = Date.now();
        queueChanged();
      }
      // A long track carries on from here next time it's played.
      if (s.playing && ownPosition && s.trackId) {
        const heard = currentTrackRef.current;
        noteResume(s.trackId, s.positionMs, s.durationMs || (heard?.id === s.trackId ? heard.durationMs : 0) || 0);
      }
      // Started with Sonare's own volume at 0: say why nothing is heard (not again for a while).
      if (s.playing && !wasPlaying.current && s.volume === 0 && Date.now() - mutedHintAt.current >= 20_000) {
        mutedHintAt.current = Date.now();
        showToast({
          title: t('toast.muted'),
          description: t('toast.mutedDesc'),
          icon: 'mute',
          action: { label: t('actions.unmute'), onClick: () => player.getVolume() === 0 && player.toggleMute() },
        });
      }
      wasPlaying.current = s.playing;
      setPlayback((prev) => (samePlayback(prev, s) ? prev : withoutPosition(s)));
      // Count the play once enough of the track has actually been heard.
      const track = currentTrackRef.current;
      if (track && s.playing && ownPosition) {
        maybeRecordPlay(track, playStartedAt.current, s.positionMs, s.durationMs || track.durationMs || 0);
      }
    });
  }, []);

  // Load and play whenever another queue entry becomes the current one.
  useEffect(() => {
    if (!currentTrack) return;
    // A restored queue waits for Play.
    if (resume.current?.playId === playerState.playId) return;
    resume.current = null;
    playedThisLaunch.current = true;
    // The new song starts at 0 on screen, not at the last song's position.
    setPlaybackPosition(0);
    const startedAt = Date.now();
    playStartedAt.current = startedAt;
    resetPlay(currentTrack.id, startedAt);
    // Already playing: the engine moved on to it by itself.
    if (adopted.current === playerState.playId) {
      adopted.current = null;
      return;
    }
    // Undo brings an old queue back where it was; a long track played part-way carries on.
    const asked = startAt.current?.playId === playerState.playId ? startAt.current.positionMs : null;
    startAt.current = null;
    const at = asked ?? resumeAt(currentTrack.id);
    if (asked === null && at > 0) {
      const id = currentTrack.id;
      showToast({
        title: t('toast.resumingFrom', { duration: formatDuration(at) }),
        description: t('toast.resumingFromDesc'),
        icon: 'play',
        action: {
          label: t('actions.startOver'),
          onClick: () => {
            const track = currentTrackRef.current;
            if (track?.id !== id) return;
            noteResume(id, 0, track.durationMs ?? 0);
            player.playTrackId(id, true, 0).catch(inPlayerState);
          },
        },
      });
    }
    if (at > 0) player.playTrackId(currentTrack.id, true, at).catch(inPlayerState);
    else player.playTrackId(currentTrack.id, true).catch(inPlayerState);
  }, [currentTrack?.id, playerState.playId]);

  // The engine started the next song by itself (gapless or crossfade): move the queue along.
  useEffect(() => {
    return player.onAdvance((trackId) => {
      const prev = playerStateRef.current;
      const moved = stepQueue(prev, 1);
      if (moved !== prev && moved.queue[moved.index]?.id === trackId) {
        adopted.current = moved.playId;
        setPlayerState(moved);
      } else {
        // The queue changed under the engine: play what the queue says is current.
        setPlayerState((p) => ({ ...p, playId: p.playId + 1 }));
      }
    });
  }, []);

  // Advance the queue when a track finishes.
  useEffect(() => {
    return player.onEnded(() => {
      setPlayerState((prev) => {
        if (prev.repeat === 'one') {
          player.seek(0);
          void player.play();
          return prev;
        }
        return stepQueue(prev, 1);
      });
    });
  }, []);

  const patchPlayerState = (patch: Partial<PlayerState>) => {
    setPlayerState((prev) => ({ ...prev, ...patch }));
  };

  /** Offline, only tracks on this device (local files or downloads) can play. */
  const playable = (t: Track) => {
    return modeRef.current === 'online' || !!localLibrary.localIdFor(t.id);
  };

  const stepQueue = (prev: PlayerState, delta: 1 | -1): PlayerState => {
    // Walk past anything that cannot play right now, at most once round the queue.
    let next = stepOnce(prev, delta);
    for (let guard = 0; guard < prev.queue.length && next !== prev && !playable(next.queue[next.index]); guard++) {
      const after = stepOnce(next, delta);
      if (after === next) return prev;
      next = after;
    }
    return next !== prev && playable(next.queue[next.index]) ? next : prev;
  };

  // Shuffle reorders the queue itself (shared/player/queue.ts), so the queue's order is the
  // play order: Up next and the queue panel show what really comes next.
  const stepOnce = (prev: PlayerState, delta: 1 | -1): PlayerState => {
    const at = queueOps.stepIndex(prev, delta);
    return at < 0 ? prev : { ...prev, index: at, playId: prev.playId + 1 };
  };

  const next = () => {
    const prev = playerStateRef.current;
    // Offline, every song left may be one that needs internet: say so instead of doing nothing.
    if (modeRef.current !== 'online' && stepOnce(prev, 1) !== prev && stepQueue(prev, 1) === prev) {
      showToast({
        title: t('toast.noDownloadedSongs'),
        description: t('toast.noDownloadedSongsDesc'),
        icon: 'smartphone',
        variant: 'gold',
      });
      return;
    }
    setPlayerState((p) => stepQueue(p, 1));
  };

  // What plays after this by itself, so the engine can prepare it (gapless, crossfade, or just
  // its stream looked up ahead).
  const following = playerState.repeat === 'one' ? null : stepQueue(playerState, 1);
  // A long track left part-way isn't started gaplessly from 0: it loads by itself, from its point.
  const upcoming =
    following && following !== playerState && !resumeAt(following.queue[following.index].id)
      ? following.queue[following.index]
      : null;
  useEffect(() => {
    player.setNext(upcoming ? { id: upcoming.id, album: upcoming.album ?? null } : null, currentTrack?.album ?? null);
  }, [upcoming?.id, upcoming?.album, currentTrack?.album]);

  // When the queue is about to run out, similar songs are added (audit I11).
  const [autoplay] = useState(() =>
    createAutoplay<Track>({
      fetchRelated: (id) => api.getRelatedTracks(id),
      getState: () => playerStateRef.current,
      append: (tracks) => setPlayerState((prev) => queueOps.append(prev, tracks)),
      enabled: () => getDevicePrefs().autoplaySimilar && modeRef.current === 'online',
    }),
  );
  useEffect(() => {
    void autoplay.check();
  }, [autoplay, playerState.index, playerState.queue, playerState.repeat]);
  useEffect(() => () => autoplay.reset(), [autoplay]);

  const toggleShuffle = () => {
    setPlayerState((prev) => queueOps.toggleShuffle(prev));
  };

  const cycleRepeat = () => {
    setPlayerState((prev) => {
      const order: PlayerState['repeat'][] = ['off', 'all', 'one'];
      const repeat = order[(order.indexOf(prev.repeat) + 1) % order.length];
      return { ...prev, repeat };
    });
  };

  const seek = (positionMs: number) => {
    if (resume.current) {
      resume.current = { ...resume.current, positionMs };
      setPlaybackPosition(positionMs);
      queueChanged();
      return;
    }
    player.seek(positionMs);
  };

  const seekRatio = (ratio: number) => {
    const total = playback.durationMs || currentTrack?.durationMs || 0;
    if (total > 0) seek(Math.max(0, Math.min(1, ratio)) * total);
  };

  /** Play / pause; the first Play of a restored queue loads it from where it was left. */
  const togglePlay = () => {
    const waiting = resume.current;
    if (waiting && currentTrackRef.current?.id === waiting.id) {
      resume.current = null;
      playedThisLaunch.current = true;
      const startedAt = Date.now();
      playStartedAt.current = startedAt;
      resetPlay(waiting.id, startedAt);
      player.playTrackId(waiting.id, false, waiting.positionMs).catch(inPlayerState);
      return;
    }
    player.toggle();
  };

  const skipToPrevious = () => {
    setPlayerState((prev) => stepQueue(prev, -1));
  };

  const previous = () => {
    // Match the usual player convention: restart the track unless we are near its start.
    if ((resume.current ? getPlaybackPosition() : player.getStatus().positionMs) > 3000) {
      seek(0);
      return;
    }
    skipToPrevious();
  };

  // A song already queued moves up to play next (insertNext); the playing song stays where it is.
  const playNext = (track: Track) => {
    const now = playerStateRef.current;
    if (now.queue[now.index]?.id === track.id) {
      showToast({ title: t('toast.alreadyPlaying'), description: track.title, icon: 'list' });
      return;
    }
    setPlayerState((prev) => {
      const next = queueOps.insertNext(prev, [track]);
      return prev.queue.length ? next : { ...next, playId: prev.playId + 1 };
    });
    showToast({ title: t('toast.playingNext'), description: track.title, icon: 'list' });
  };

  const enqueue = (tracks: Track[]) => {
    // append skips songs already queued: count only the ones that really go in.
    const prevState = playerStateRef.current;
    const added = queueOps.append(prevState, tracks).queue.slice(prevState.queue.length);
    setPlayerState((prev) => {
      const next = queueOps.append(prev, tracks);
      return prev.queue.length ? next : { ...next, playId: prev.playId + 1 };
    });
    showToast(
      added.length === 0
        ? {
            title: t('toast.alreadyInQueue'),
            description: tracks.length === 1 ? tracks[0].title : t('count.songs', { count: tracks.length }),
            icon: 'list',
          }
        : {
            title: t('toast.addedToQueue'),
            description: added.length === 1 ? added[0].title : t('count.songs', { count: added.length }),
            icon: 'list',
          },
    );
  };

  const removeFromQueue = (i: number) => {
    const removed = playerStateRef.current.queue[i];
    if (!removed) return;
    setPlayerState((prev) => {
      const next = queueOps.removeAt(prev, i);
      // The playing entry was removed: whatever took its place starts.
      return i === prev.index ? { ...next, playId: prev.playId + 1 } : next;
    });
    showToast({
      title: t('toast.removedFromQueue'),
      description: removed.title,
      icon: 'list',
      action: { label: t('actions.undo'), onClick: () => actionsRef.current.undoRemove(removed, i) },
    });
  };

  /** Puts a removed entry back where it was; the song playing then keeps playing. */
  const undoRemove = (track: Track, at: number) => {
    setPlayerState((prev) => {
      const queue = [...prev.queue];
      const index = Math.min(at, queue.length);
      queue.splice(index, 0, track);
      const playing = prev.queue.length ? prev.index + (index <= prev.index ? 1 : 0) : 0;
      return { ...prev, queue, index: playing };
    });
  };

  const moveInQueue = (from: number, to: number) => {
    setPlayerState((prev) => queueOps.move(prev, from, to));
  };

  /** Empties Next in queue, with Undo (as on Android): one click shouldn't lose a long queue. */
  const clearUpcoming = () => {
    const before = playerStateRef.current;
    const dropped = before.queue.slice(before.index + 1);
    if (!dropped.length) return;
    setPlayerState((prev) => queueOps.clearUpcoming(prev));
    showToast({
      title: t('toast.queueCleared'),
      description: t('toast.songsRemoved', { count: dropped.length }),
      icon: 'list',
      action: { label: t('actions.undo'), onClick: () => actionsRef.current.undoClear(before.playId, dropped) },
    });
  };

  /** Puts the cleared songs back after the playing one, ahead of anything queued since. */
  const undoClear = (playId: number, dropped: Track[]) => {
    setPlayerState((prev) => {
      // Another song started since: the old queue is history.
      if (prev.playId !== playId) return prev;
      const back = new Set(dropped.map((t) => t.id));
      const added = prev.queue.slice(prev.index + 1).filter((t) => !back.has(t.id));
      return { ...prev, queue: [...prev.queue.slice(0, prev.index + 1), ...dropped, ...added] };
    });
  };

  const playAt = (index: number) => {
    setPlayerState((prev) =>
      index >= 0 && index < prev.queue.length ? { ...prev, index, playId: prev.playId + 1 } : prev,
    );
  };

  /**
   * Starting `list` drops the songs still lined up in the queue: keep that queue and offer it
   * back with Undo (shared/player/queue.ts dropsQueue).
   */
  const offerUndo = (list: Track[], title: string, from: PlayingFrom | null) => {
    const prev = playerStateRef.current;
    if (!queueOps.dropsQueue(prev, list, prev.playingFrom, from)) {
      replaced.current = null;
      return;
    }
    const positionMs = resume.current?.positionMs ?? player.getStatus().positionMs;
    replaced.current = { state: prev, positionMs, playId: prev.playId + 1 };
    showToast({
      title,
      description: t('toast.queueReplaced'),
      icon: 'list',
      action: { label: t('actions.undo'), onClick: () => actionsRef.current.undoReplace() },
    });
  };

  /** Put back the queue the last new list replaced, at its song and position. */
  const undoReplace = () => {
    const back = replaced.current;
    replaced.current = null;
    // Only straight after the switch: once another song started, the old queue is history.
    if (!back || playerStateRef.current.playId !== back.playId) return;
    const playId = back.playId + 1;
    startAt.current = { playId, positionMs: back.positionMs };
    setPlayerState((prev) => ({ ...back.state, repeat: prev.repeat, playId }));
  };

  const playTrack = (track: Track, newQueue?: Track[], from?: PlayingFrom) => {
    if (newQueue) offerUndo(newQueue, t('toast.playingFrom', { name: from?.name ?? track.title }), from ?? null);
    setPlayerState((prev) => {
      if (newQueue) {
        return { ...queueOps.startQueue(prev, newQueue, track), playId: prev.playId + 1, playingFrom: from ?? null };
      }
      const at = queueOps.positionOf(prev.queue, track, prev.index);
      if (at >= 0) return { ...prev, index: at, playId: prev.playId + 1 };
      return { ...queueOps.startQueue(prev, [track, ...prev.queue], track), playId: prev.playId + 1 };
    });
  };

  /** Shuffle on, and the list in random order from a random song. */
  const playShuffled = (tracks: Track[], from?: PlayingFrom) => {
    if (!tracks.length) return;
    const first = tracks[Math.floor(Math.random() * tracks.length)];
    offerUndo(
      tracks,
      from?.name ? t('toast.playingFrom', { name: from.name }) : t('toast.playingShuffled'),
      from ?? null,
    );
    setPlayerState((prev) => ({
      ...queueOps.startQueue({ ...prev, shuffle: true }, tracks, first),
      playId: prev.playId + 1,
      playingFrom: from ?? null,
    }));
  };

  // The handlers above are recreated on every render; consumers get stable wrappers that
  // call the latest ones, so the context value changes only when its data does.
  const actions = {
    patchPlayerState,
    togglePlay,
    seek,
    playTrack,
    playShuffled,
    playAt,
    seekRatio,
    next,
    previous,
    skipToPrevious,
    toggleShuffle,
    cycleRepeat,
    playNext,
    enqueue,
    removeFromQueue,
    undoRemove,
    moveInQueue,
    clearUpcoming,
    undoClear,
    undoReplace,
  };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const stableActions = useMemo(
    () => ({
      setState: (patch: Partial<PlayerState>) => actionsRef.current.patchPlayerState(patch),
      togglePlay: () => actionsRef.current.togglePlay(),
      seek: (positionMs: number) => actionsRef.current.seek(positionMs),
      playTrack: (track: Track, newQueue?: Track[], from?: PlayingFrom) =>
        actionsRef.current.playTrack(track, newQueue, from),
      playShuffled: (tracks: Track[], from?: PlayingFrom) => actionsRef.current.playShuffled(tracks, from),
      playAt: (index: number) => actionsRef.current.playAt(index),
      seekRatio: (ratio: number) => actionsRef.current.seekRatio(ratio),
      next: () => actionsRef.current.next(),
      previous: () => actionsRef.current.previous(),
      skipToPrevious: () => actionsRef.current.skipToPrevious(),
      toggleShuffle: () => actionsRef.current.toggleShuffle(),
      cycleRepeat: () => actionsRef.current.cycleRepeat(),
      playNext: (track: Track) => actionsRef.current.playNext(track),
      enqueue: (tracks: Track[]) => actionsRef.current.enqueue(tracks),
      removeFromQueue: (index: number) => actionsRef.current.removeFromQueue(index),
      moveInQueue: (from: number, to: number) => actionsRef.current.moveInQueue(from, to),
      clearUpcoming: () => actionsRef.current.clearUpcoming(),
    }),
    [],
  );
  const durationMs = playback.durationMs || currentTrack?.durationMs || 0;
  const playerValue = useMemo<PlayerStore>(
    () => ({
      ...stableActions,
      state: playerState,
      currentTrack,
      isPlaying: playback.playing,
      isLoading: playback.loading,
      durationMs,
      playbackError: playback.error,
      volume: playback.volume,
      setVolume: player.setVolume,
      toggleMute: player.toggleMute,
    }),
    [stableActions, playerState, currentTrack, playback, durationMs],
  );

  return (
    // Motion follows the OS setting: transforms are dropped under reduced motion.
    <MotionConfig reducedMotion="user">
      <ModeContext.Provider value={{ mode: effectiveMode, setMode }}>
        <PlayerContext.Provider value={playerValue}>
          <BrowserRouter>
            <DocumentTitle />
            <ServerWakeNotice />
            <Routes>
              {CAPS.landing ? (
                <Route
                  path="/"
                  element={
                    <Suspense fallback={<div className="min-h-[100dvh] bg-bg" />}>
                      <Landing />
                    </Suspense>
                  }
                />
              ) : (
                <Route path="/" element={<Navigate to="/home" replace />} />
              )}
              {CAPS.landing && (
                <Route
                  path="/privacy"
                  element={
                    <Suspense fallback={<div className="min-h-[100dvh] bg-bg" />}>
                      <Privacy />
                    </Suspense>
                  }
                />
              )}
              <Route element={<AppShell />}>
                <Route path="/home" element={<Home />} />
                <Route path="/search" element={<Search />} />
                <Route path="/library" element={<Library />} />
                <Route path="/album/:id?" element={<Album />} />
                <Route path="/artist/:id?" element={<Artist />} />
                <Route path="/playlists" element={<Playlists />} />
                <Route path="/playlist" element={<Navigate to="/playlists" replace />} />
                <Route path="/playlist/:id" element={<PlaylistDetail />} />
                <Route path="/now-playing" element={<NowPlaying />} />
                <Route path="/lyrics" element={<Lyrics />} />
                <Route path="/queue" element={<Queue />} />
                <Route path="/equalizer" element={<Equalizer />} />
                {CAPS.offlineMode && <Route path="/mode-switch" element={<ModeSwitch />} />}
                <Route path="/settings" element={<Settings />} />
                <Route path="/signin" element={<SignIn />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/verify-email" element={<VerifyEmail />} />
                <Route path="/folders" element={<Navigate to="/settings?section=connection" replace />} />
                {CAPS.downloads && <Route path="/downloads" element={<Downloads />} />}
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </PlayerContext.Provider>
      </ModeContext.Provider>
    </MotionConfig>
  );
};
export default App;
