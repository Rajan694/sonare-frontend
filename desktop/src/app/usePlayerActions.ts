import { useMemo } from 'react';
import type { Mode, PlayerState, PlayingFrom, Track } from '../types';
import type { MutableRefObject } from 'react';
import * as queueOps from '../../../shared/player/queue';
import * as player from '../audio/player';
import { queueChanged } from '../storage/playerPersist';
import { getPlaybackPosition, setPlaybackPosition } from '../store/playbackPosition';
import { resetPlay } from '../api/plays';
import { showToast } from '../store/toasts';
import { queueName } from '../i18n';
import { t } from './commonT';
import { inPlayerState } from './inPlayerState';
import { networkUp } from '../lib/network';
import { canPlayHere, stepOnce, type StepQueue } from './queueSteps';
import { keepQueue, replaceQueue } from '../api/recentQueues';
import { hasList, loadList } from './queueList';
import { joinRest, type DeviceQueue } from '../../../shared/player/recentQueues';
import type { PlayerActions } from './playerActionsTypes';
import type { PlayerStore } from '../store/playerContext';
import type { Playback } from './playbackTypes';

/** Songs added to an empty player start a queue of their own. */
const freshQueue = { playingFrom: null, recentId: null, listTotal: null };

export const usePlayerActions = ({
  playerState,
  setPlayerState,
  currentTrack,
  currentTrackRef,
  playerStateRef,
  modeRef,
  resume,
  playedThisLaunch,
  replaced,
  loadingList,
  startAt,
  playStartedAt,
  playback,
  stepQueue,
  actionsRef,
  positionNow,
}: {
  playerState: PlayerState;
  setPlayerState: React.Dispatch<React.SetStateAction<PlayerState>>;
  currentTrack: Track | null;
  currentTrackRef: MutableRefObject<Track | null>;
  playerStateRef: MutableRefObject<PlayerState>;
  modeRef: MutableRefObject<Mode>;
  resume: MutableRefObject<{ playId: number; id: string; positionMs: number } | null>;
  playedThisLaunch: MutableRefObject<boolean>;
  replaced: MutableRefObject<{ state: PlayerState; positionMs: number; playId: number } | null>;
  loadingList: MutableRefObject<string | null>;
  startAt: MutableRefObject<{ playId: number; positionMs: number } | null>;
  playStartedAt: MutableRefObject<number>;
  playback: Playback;
  stepQueue: StepQueue;
  actionsRef: MutableRefObject<PlayerActions>;
  positionNow: () => number;
}) => {
  const patchPlayerState = (patch: Partial<PlayerState>) => {
    setPlayerState((prev) => ({ ...prev, ...patch }));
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
      return prev.queue.length ? next : { ...next, ...freshQueue, playId: prev.playId + 1 };
    });
    showToast({ title: t('toast.playingNext'), description: track.title, icon: 'list' });
  };

  const enqueue = (tracks: Track[]) => {
    // append skips songs already queued: count only the ones that really go in.
    const prevState = playerStateRef.current;
    const added = queueOps.append(prevState, tracks).queue.slice(prevState.queue.length);
    setPlayerState((prev) => {
      const next = queueOps.append(prev, tracks);
      return prev.queue.length ? next : { ...next, ...freshQueue, playId: prev.playId + 1 };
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
    loadingList.current = null;
    // What is left is the queue now, not its list with songs still to load.
    setPlayerState((prev) => ({ ...queueOps.clearUpcoming(prev), listTotal: null }));
    showToast({
      title: t('toast.queueCleared'),
      description: t('toast.songsRemoved', { count: dropped.length }),
      icon: 'list',
      action: {
        label: t('actions.undo'),
        onClick: () => actionsRef.current.undoClear(before.playId, dropped, before.listTotal ?? null),
      },
    });
  };

  /** Puts the cleared songs back after the playing one, ahead of anything queued since. */
  const undoClear = (playId: number, dropped: Track[], listTotal: number | null) => {
    setPlayerState((prev) => {
      // Another song started since: the old queue is history.
      if (prev.playId !== playId) return prev;
      const back = new Set(dropped.map((t) => t.id));
      const added = prev.queue.slice(prev.index + 1).filter((t) => !back.has(t.id));
      return { ...prev, queue: [...prev.queue.slice(0, prev.index + 1), ...dropped, ...added], listTotal };
    });
  };

  const playAt = (index: number) => {
    setPlayerState((prev) =>
      index >= 0 && index < prev.queue.length ? { ...prev, index, playId: prev.playId + 1 } : prev,
    );
  };

  /**
   * Starting `list` drops the songs still lined up in the queue: keep that queue and offer it
   * back with Undo (shared/player/queue.ts dropsQueue). It goes to Recent queues either way;
   * returns the new queue's own entry there, if it has one already.
   */
  const leaveQueue = (list: Track[], title: string, from: PlayingFrom | null): string | null => {
    const prev = playerStateRef.current;
    loadingList.current = null;
    const positionMs = positionNow();
    const recentId = replaceQueue(prev, positionMs, list, from);
    if (!queueOps.dropsQueue(prev, list, prev.playingFrom, from)) {
      replaced.current = null;
      return recentId;
    }
    replaced.current = { state: prev, positionMs, playId: prev.playId + 1 };
    showToast({
      title,
      description: t('toast.queueReplaced'),
      icon: 'list',
      action: { label: t('actions.undo'), onClick: () => actionsRef.current.undoReplace() },
    });
    return recentId;
  };

  /** Put back the queue the last new list replaced, at its song and position. */
  const undoReplace = () => {
    const back = replaced.current;
    replaced.current = null;
    // Only straight after the switch: once another song started, the old queue is history.
    if (!back || playerStateRef.current.playId !== back.playId) return;
    keepQueue(playerStateRef.current, positionNow());
    loadingList.current = null;
    const playId = back.playId + 1;
    startAt.current = { playId, positionMs: back.positionMs };
    setPlayerState({ ...back.state, playId });
  };

  const playTrack = (track: Track, newQueue?: Track[], from?: PlayingFrom) => {
    const recentId = newQueue
      ? leaveQueue(newQueue, t('toast.playingFrom', { name: from?.name ?? track.title }), from ?? null)
      : null;
    setPlayerState((prev) => {
      if (newQueue) {
        return {
          ...queueOps.startQueue(prev, newQueue, track),
          playId: prev.playId + 1,
          playingFrom: from ?? null,
          recentId,
          listTotal: null,
        };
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
    const recentId = leaveQueue(
      tracks,
      from?.name ? t('toast.playingFrom', { name: from.name }) : t('toast.playingShuffled'),
      from ?? null,
    );
    setPlayerState((prev) => ({
      ...queueOps.startQueue({ ...prev, shuffle: true }, tracks, first),
      playId: prev.playId + 1,
      playingFrom: from ?? null,
      recentId,
      listTotal: null,
    }));
  };

  /**
   * Carry on an earlier queue at its song and second. Its 10 songs start at once; a playlist's,
   * album's or library list's others follow when they have loaded, or never if the list is gone.
   */
  const playRecentQueue = (entry: DeviceQueue) => {
    const { tracks, position, playingFrom } = entry;
    const mode = networkUp() ? modeRef.current : 'offline';
    const here = (track: Track) => canPlayHere(track, mode);
    // The saved song may be one this device can't play: the next one it can, then.
    let index = tracks.findIndex((track, i) => i >= position && here(track));
    if (index < 0) index = tracks.findIndex(here);
    if (index < 0) return;
    leaveQueue(tracks, t('toast.playingFrom', { name: queueName(entry) }), playingFrom);
    const playId = playerStateRef.current.playId + 1;
    startAt.current = { playId, positionMs: index === position ? entry.positionMs : 0 };
    setPlayerState((prev) => ({
      ...prev,
      queue: tracks,
      index,
      shuffle: entry.shuffle,
      repeat: entry.repeat,
      playId,
      playingFrom,
      recentId: entry.id,
      // The count to keep if the queue is left again before the rest has loaded.
      listTotal: entry.trackCount > tracks.length ? entry.trackCount : null,
    }));
    if (!hasList(playingFrom)) return;
    // An artist's queue is the top songs it was started with: only what was cut off is loaded.
    if (playingFrom.kind.toLowerCase() === 'artist' && entry.trackCount <= tracks.length) return;
    loadingList.current = entry.id;
    void loadList(playingFrom, mode)
      .catch(() => [])
      .then((list) => {
        if (loadingList.current !== entry.id) return;
        loadingList.current = null;
        // A new array even when nothing was found: autoplay looks again, now that it may.
        setPlayerState((prev) => {
          const next = joinRest(prev, list, tracks);
          return { ...next, queue: [...next.queue], listTotal: list.length ? null : prev.listTotal };
        });
      });
  };

  // The handlers above are recreated on every render; consumers get stable wrappers that
  // call the latest ones, so the context value changes only when its data does.
  const actions: PlayerActions = {
    patchPlayerState,
    togglePlay,
    seek,
    playTrack,
    playShuffled,
    playRecentQueue,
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
  actionsRef.current = actions;
  const stableActions = useMemo(
    () => ({
      setState: (patch: Partial<PlayerState>) => actionsRef.current.patchPlayerState(patch),
      togglePlay: () => actionsRef.current.togglePlay(),
      seek: (positionMs: number) => actionsRef.current.seek(positionMs),
      playTrack: (track: Track, newQueue?: Track[], from?: PlayingFrom) =>
        actionsRef.current.playTrack(track, newQueue, from),
      playShuffled: (tracks: Track[], from?: PlayingFrom) => actionsRef.current.playShuffled(tracks, from),
      playRecentQueue: (entry: DeviceQueue) => actionsRef.current.playRecentQueue(entry),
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- actionsRef is the ref App owns; these wrappers never change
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

  return { playerValue };
};
