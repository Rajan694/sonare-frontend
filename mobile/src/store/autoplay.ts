import { createAutoplay } from '../../../shared/player/autoplay';
import { append } from '../../../shared/player/queue';
import { api } from '../data/api';
import type { Track } from '../data/types';
import { useDevicePrefsStore } from './devicePrefs';
import { useModeStore } from './mode';
import { usePlayerStore } from './player';

/**
 * The queue entries autoplay added (by object, so the same song picked later by the listener
 * isn't mistaken for one), for the queue's "Autoplay" labels. Not kept across restarts.
 */
const added = new WeakSet<Track>();
export const isAutoplayAdded = (track: Track): boolean => added.has(track);

/** Similar songs when the queue runs low (audit I11), keeping at least 10 songs ahead. */
export const autoplay = createAutoplay<Track>({
  fetchRelated: (id) => api.relatedTracks(id),
  getState: () => usePlayerStore.getState(),
  append: (tracks) => {
    for (const t of tracks) added.add(t);
    usePlayerStore.setState(append(usePlayerStore.getState(), tracks));
  },
  enabled: () =>
    useDevicePrefsStore.getState().autoplaySimilar &&
    useModeStore.getState().mode === 'online' &&
    // A reopened playlist has more songs of its own on the way.
    usePlayerStore.getState().loadingList === null,
});

/** Watches the queue and track changes to top up when fewer than 10 songs remain; returns the stop. */
export const startAutoplay = (): (() => void) => {
  autoplay.check().catch(() => {});
  const unsubscribe = usePlayerStore.subscribe((state, prev) => {
    if (
      state.index !== prev.index ||
      state.queue !== prev.queue ||
      state.repeat !== prev.repeat ||
      state.loadingList !== prev.loadingList ||
      state.currentTrack?.id !== prev.currentTrack?.id
    ) {
      autoplay.check().catch(() => {});
    }
  });
  return () => {
    unsubscribe();
    autoplay.reset();
  };
};
