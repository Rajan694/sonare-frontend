import type { Track } from '../data/types';
import type { WidgetQueue } from '../native/SonarePlayer';
import { upcomingMs } from '../../../shared/player/queueTime';
import i18n from '../i18n';
import { roughDuration } from './format';

/** Songs after the playing one the widget lists; past that, the app's queue screen is the place. */
export const WIDGET_UPCOMING = 100;

interface WidgetQueueSource {
  queue: readonly Track[];
  index: number;
  currentTrack: Track | null;
  gold: boolean;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  seekStep: number;
}

/**
 * What the home-screen player widget lists: from one played song before the playing one (so the
 * widget opens with it second) to WIDGET_UPCOMING songs after it.
 */
export const widgetQueue = ({
  queue,
  index,
  currentTrack,
  gold,
  shuffle,
  repeat,
  seekStep,
}: WidgetQueueSource): WidgetQueue => {
  const settings = { gold, shuffle, repeat, seekStep };
  if (!currentTrack || queue.length === 0) {
    return { items: [], offset: 0, index: 0, total: 0, timeLeft: '', ...settings };
  }
  const offset = Math.max(0, index - 1);
  const items = queue.slice(offset, index + 1 + WIDGET_UPCOMING).map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    durationMs: t.durationMs ?? 0,
  }));
  const left = upcomingMs(queue, index);
  return {
    items,
    offset,
    index,
    total: queue.length,
    timeLeft: left > 0 ? i18n.t('player:queue.timeLeft', { duration: roughDuration(left) }) : '',
    ...settings,
  };
};

/**
 * The queue entry a widget row tap means. The row carries its position and song as drawn; if the
 * queue changed since, the same song nearest that position, or -1 when it's gone.
 */
export const widgetRowIndex = (queue: readonly Track[], index: number, id: string): number => {
  if (queue[index]?.id === id) return index;
  let best = -1;
  queue.forEach((track, i) => {
    if (track.id === id && (best < 0 || Math.abs(i - index) < Math.abs(best - index))) best = i;
  });
  return best;
};
