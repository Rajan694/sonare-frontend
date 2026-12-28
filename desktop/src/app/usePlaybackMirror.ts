import { useEffect } from 'react';
import type { PlayerState, Track } from '../types';
import type { MutableRefObject } from 'react';
import { samePlayback, withoutPosition, type Playback } from './playbackTypes';
import * as player from '../audio/player';
import { queueChanged } from '../storage/playerPersist';
import { isAuthenticated } from '../api/auth';
import { setSyncOnline } from '../api/sync';
import { setPlaybackPosition } from '../store/playbackPosition';
import { showPositionInMediaSession } from '../audio/mediaSession';
import { showPositionInMpris } from '../audio/mpris';
import { noteResume, resumeAt } from '../storage/resumePoints';
import { maybeRecordPlay, resetPlay } from '../api/plays';
import { newRecentId } from '../../../shared/player/recentQueues';
import { rememberSavedStream } from '../storage/savedStreams';
import { formatDuration } from '../lib/format';
import { showToast } from '../store/toasts';
import { t } from './commonT';
import { inPlayerState } from './inPlayerState';
import { createAutoSkip } from '../../../shared/player/autoSkip';

/** Songs that won't play are skipped, a few in a row at most (shared/player/autoSkip). */
const autoSkip = createAutoSkip();

export const usePlaybackMirror = ({
  playerState,
  setPlayerState,
  currentTrack,
  currentTrackRef,
  playerStateRef,
  resume,
  awaitingSound,
  adopted,
  startAt,
  lastPositionSave,
  seenPlayId,
  wasPlaying,
  mutedHintAt,
  playedThisLaunch,
  queueSavedAt,
  effectiveMode,
  playStartedAt,
  setPlayback,
  stepQueue,
}: {
  playerState: PlayerState;
  setPlayerState: React.Dispatch<React.SetStateAction<PlayerState>>;
  currentTrack: Track | null;
  currentTrackRef: MutableRefObject<Track | null>;
  playerStateRef: MutableRefObject<PlayerState>;
  resume: MutableRefObject<{ playId: number; id: string; positionMs: number } | null>;
  awaitingSound: MutableRefObject<number | null>;
  adopted: MutableRefObject<number | null>;
  startAt: MutableRefObject<{ playId: number; positionMs: number } | null>;
  lastPositionSave: MutableRefObject<number>;
  seenPlayId: MutableRefObject<number | null>;
  wasPlaying: MutableRefObject<boolean>;
  mutedHintAt: MutableRefObject<number>;
  playedThisLaunch: MutableRefObject<boolean>;
  queueSavedAt: MutableRefObject<number>;
  effectiveMode: string;
  playStartedAt: MutableRefObject<number>;
  setPlayback: React.Dispatch<React.SetStateAction<Playback>>;
  stepQueue: (prev: PlayerState, delta: 1 | -1) => PlayerState;
}) => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs from App never change; only the state's value matters
  }, [playerState]);

  // Plays held in Offline Mode upload in the background once the app is Online again.
  useEffect(() => {
    setSyncOnline(effectiveMode === 'online');
    player.setOfflinePlayback(effectiveMode !== 'online');
  }, [effectiveMode]);

  // Mirror the audio element's state: the position into its own store, the rest into React
  // only when something other than the position changed.
  useEffect(() => {
    /** The play (its playId) whose song has been heard, if only for a moment. */
    let heardPlay: number | null = null;
    return player.onPlaybackChange((s) => {
      // While the next song loads, the element can still be playing the one being left: its
      // position isn't the new song's, so it isn't shown, saved or counted as a listen.
      const ownPosition = !s.loading;
      // A restored queue shows its saved position until it plays.
      // So does a queue brought back at its second until its song is heard, or if it can't play.
      const waiting = s.positionMs === 0 && awaitingSound.current === playerStateRef.current.playId;
      if (!resume.current && ownPosition && !waiting) setPlaybackPosition(s.positionMs);
      if (ownPosition) {
        showPositionInMediaSession(s.positionMs, s.durationMs);
        showPositionInMpris(s.positionMs, s.durationMs);
      }
      // The first sound of a new play saves its queue (held until now, see awaitingSound).
      const firstSound = s.playing && ownPosition && awaitingSound.current === playerStateRef.current.playId;
      if (firstSound) awaitingSound.current = null;
      if (s.playing && ownPosition && (firstSound || Date.now() - lastPositionSave.current >= 5000)) {
        lastPositionSave.current = Date.now();
        queueChanged(!firstSound);
      }
      // Paused: the second it stopped at is what another device carries on from. Not for a new
      // song that hasn't been heard yet.
      if (wasPlaying.current && !s.playing && ownPosition && awaitingSound.current !== playerStateRef.current.playId) {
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
      // A song that failed still reports the second it was to play from: nothing was heard.
      if (s.playing && !s.error && ownPosition && s.positionMs > 0) {
        heardPlay = playerStateRef.current.playId;
        autoSkip.played();
      }
      setPlayback((prev) => (samePlayback(prev, s) ? prev : withoutPosition(s)));
      // Count the play once enough of the track has actually been heard.
      const track = currentTrackRef.current;
      if (track && s.playing && ownPosition && heardPlay === playerStateRef.current.playId) {
        const heard = maybeRecordPlay(
          track,
          playStartedAt.current,
          s.positionMs,
          s.durationMs || track.durationMs || 0,
        );
        // A queue with a song heard is one to keep in Recent queues (an account's; guests have none).
        if (heard && isAuthenticated()) setPlayerState((p) => (p.recentId ? p : { ...p, recentId: newRecentId() }));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs and setters from App never change; subscribe once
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
    // Streamed songs stay in the stream cache; Offline Mode lists them from this.
    rememberSavedStream(currentTrack);
    // Already playing: the engine moved on to it by itself.
    if (adopted.current === playerState.playId) {
      adopted.current = null;
      return;
    }
    // Undo brings an old queue back where it was; a long track played part-way carries on.
    const asked = startAt.current?.playId === playerState.playId ? startAt.current.positionMs : null;
    startAt.current = null;
    const at = asked ?? resumeAt(currentTrack.id);
    // Shown (and kept, if this queue is left again) while the song still loads.
    if (at > 0) setPlaybackPosition(at);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs per song and play, not per new track object or ref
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stepQueue only reads modeRef; refs and setters never change; subscribe once
  }, []);

  // A song that won't load or play: move on to the next one (a few in a row at most), saying
  // which one was skipped. Past that, or with nothing after it, the error stays on screen.
  useEffect(() => {
    return player.onFailed((trackId) => {
      const prev = playerStateRef.current;
      const failed = prev.queue[prev.index];
      if (failed?.id !== trackId) return; // a song already left behind
      // As Next would, repeat-one included: that song can't play again either.
      const moved = stepQueue(prev, 1);
      const nextId = moved !== prev ? (moved.queue[moved.index]?.id ?? null) : null;
      if (!autoSkip.shouldSkip(trackId, nextId)) return;
      showToast({
        title: t('toast.skippedUnplayable', { title: failed.title }),
        description: t('toast.skippedUnplayableDesc'),
        icon: 'skip-forward',
      });
      // Unless the queue moved meanwhile (a click, the engine), in which case that wins.
      setPlayerState((p) => (p.playId === prev.playId ? moved : p));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stepQueue only reads modeRef; refs and setters never change; subscribe once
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stepQueue only reads modeRef; setPlayerState never changes; subscribe once
  }, []);
};
