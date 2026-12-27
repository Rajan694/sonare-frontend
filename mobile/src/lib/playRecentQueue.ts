import { hasList, loadList } from '../data/queueList';
import { usePlayerStore } from '../store/player';
import { joinRest, type DeviceQueue } from '../../../shared/player/recentQueues';

/**
 * Plays a recent queue from the song and second it was left at. Its 10 songs start at once; the
 * rest of a playlist, album or library list joins them when it has loaded.
 */
export const playRecentQueue = async (entry: DeviceQueue): Promise<void> => {
  const from = hasList(entry.playingFrom) ? entry.playingFrom : null;
  if (!usePlayerStore.getState().playSaved(entry, !!from) || !from) return;
  const list = await loadList(from).catch(() => []);
  const player = usePlayerStore.getState();
  if (player.loadingList !== entry.id) return;
  const next = joinRest(player, list);
  // A new array even when nothing was found: autoplay looks again, now that it may.
  usePlayerStore.setState({ queue: [...next.queue], index: next.index, loadingList: null });
};
