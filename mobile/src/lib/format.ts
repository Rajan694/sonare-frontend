import { formatLocale } from '../i18n';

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

export const formatDuration = (ms: number): string => {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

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
  const count = n ?? 0;
  return `${count} ${count === 1 ? 'song' : 'songs'}`;
};

export const formatBytes = (bytes: number): string => {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
};
