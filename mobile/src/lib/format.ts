import i18n, { formatLocale } from '../i18n';
import { roughDurationParts } from '../../../shared/player/queueTime';
import { formatBytes as sharedFormatBytes } from '../../../shared/format';

export const formatDate = (date: Date | number | string, options?: Intl.DateTimeFormatOptions): string => {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat(formatLocale(), options).format(d);
};

export const formatNumber = (n: number, options?: Intl.NumberFormatOptions): string => {
  return new Intl.NumberFormat(formatLocale(), options).format(n);
};

export const formatRelativeTime = (date: Date | number | string, now = Date.now()): string => {
  const d = date instanceof Date ? date : new Date(date);
  const diffSecs = Math.round((d.getTime() - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(formatLocale(), { numeric: 'auto' });

  const absSecs = Math.abs(diffSecs);
  if (absSecs < 60) return rtf.format(diffSecs, 'second');
  const diffMins = Math.round(diffSecs / 60);
  if (Math.abs(diffMins) < 60) return rtf.format(diffMins, 'minute');
  const diffHours = Math.round(diffMins / 60);
  if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
  const diffDays = Math.round(diffHours / 24);
  if (Math.abs(diffDays) < 30) return rtf.format(diffDays, 'day');
  const diffMonths = Math.round(diffDays / 30);
  if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, 'month');
  const diffYears = Math.round(diffDays / 365);
  return rtf.format(diffYears, 'year');
};

export { formatDuration } from '../../../shared/format';

export const generatePeaks = (trackId: string, count: number): number[] => {
  const seed = trackId.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const peaks: number[] = [];

  for (let i = 0; i < count; i++) {
    const x = (seed + i * 137) % 100;
    const height = 4 + (Math.sin(x * 0.1) * 0.5 + 0.5) * 18;
    peaks.push(Math.round(height));
  }

  return peaks;
};

/** "1 song", "12 songs". */
export const songCount = (n: number | null | undefined): string => {
  return i18n.t('common:count.songs', { count: n ?? 0 });
};

/** Mobile's rounding (one-decimal MB, KB with a minimum of 1); see shared/format. */
export const formatBytes = (bytes: number): string => sharedFormatBytes(bytes, 'mobile');

/** "12 min", "1 h 5 min", "2 h": a length to take in at a glance. */
export const roughDuration = (ms: number): string => {
  const d = roughDurationParts(ms);
  if (d.unit === 'underMinute') return i18n.t('common:duration.underMinute');
  if (d.unit === 'minutes') return i18n.t('common:duration.minutes', { count: d.minutes });
  return d.minutes
    ? i18n.t('common:duration.hoursMinutes', { count: d.hours, hours: d.hours, minutes: d.minutes })
    : i18n.t('common:duration.hours', { count: d.hours });
};

const PLAYING_FROM_KINDS = {
  Album: 'album',
  Artist: 'artist',
  Library: 'library',
  Playlist: 'playlist',
  Search: 'search',
  Home: 'home',
  'This phone': 'thisPhone',
  Folder: 'folder',
  'Recently played': 'recentlyPlayed',
} as const;

/** Where a queue came from, as shown: the stored kind stays English. */
export const playingFromKind = (kind: string): string => {
  const key = PLAYING_FROM_KINDS[kind as keyof typeof PLAYING_FROM_KINDS];
  return key ? i18n.t(`player:nowPlaying.playingFromKinds.${key}`) : kind;
};
