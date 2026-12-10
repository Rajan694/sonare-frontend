import { useEffect, useRef, useState } from 'react';
import type { Track } from '../types';
import type { PlayerState } from '../types';
import { defaultPlayerState } from '../store/playerContext';
import { setPlaybackPosition } from '../store/playbackPosition';
import { getCurrentUser, initDevAuth, onAuthChange } from '../api/auth';
import { accountQueue, savedQueue, setQueueSource } from '../storage/playerPersist';
import type { SavedQueue } from '../../../shared/player/savedQueue';
import * as player from '../audio/player';
import { startBackgroundSync } from '../api/sync';
import { loadSettings } from '../storage/settings';
import { downloads } from '../storage/downloads';
import { withoutPosition, type Playback } from './playbackTypes';

export const useQueueRestore = ({ prefetchScreens }: { prefetchScreens: () => () => void }) => {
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

  useEffect(() => prefetchScreens(), [prefetchScreens]);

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

  return {
    playerState,
    setPlayerState,
    currentTrack,
    currentTrackRef,
    playerStateRef,
    resume,
    playedThisLaunch,
    queueSavedAt,
    lastPositionSave,
    seenPlayId,
    awaitingSound,
    adopted,
    replaced,
    startAt,
    wasPlaying,
    mutedHintAt,
    playback,
    setPlayback,
    playStartedAt,
    restoreQueue,
  };
};
