import i18n, { formatLocale } from '../i18n';
import { roughDurationParts } from '../../../shared/player/queueTime';

export const formatDuration = (ms: number | null | undefined): string => {
  if (ms === undefined || ms === null || isNaN(ms) || ms < 0) return '0:00';
  const totalSecs = Math.floor(ms / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export const formatBytes = (bytes: number): string => {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(0)} MB`;
  return `${(bytes / 1e3).toFixed(0)} KB`;
};

export const formatDate = (date: Date | number | string, options?: Intl.DateTimeFormatOptions): string => {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat(formatLocale(), options).format(d);
};

export const formatNumber = (n: number, options?: Intl.NumberFormatOptions): string => {
  return new Intl.NumberFormat(formatLocale(), options).format(n);
};

export const formatRelativeTime = (
  date: Date | number | string,
  options?: { numeric?: Intl.RelativeTimeFormatNumeric; style?: Intl.RelativeTimeFormatStyle; now?: number },
): string => {
  const d = date instanceof Date ? date : new Date(date);
  const now = options?.now ?? Date.now();
  const diffSecs = Math.round((d.getTime() - now) / 1000);
  const absSecs = Math.abs(diffSecs);

  const rtf = new Intl.RelativeTimeFormat(formatLocale(), {
    numeric: options?.numeric ?? 'auto',
    style: options?.style,
  });

  if (absSecs < 60) {
    return rtf.format(diffSecs, 'second');
  }
  const diffMins = Math.round(diffSecs / 60);
  if (Math.abs(diffMins) < 60) {
    return rtf.format(diffMins, 'minute');
  }
  const diffHours = Math.round(diffSecs / 3600);
  if (Math.abs(diffHours) < 24) {
    return rtf.format(diffHours, 'hour');
  }
  const diffDays = Math.round(diffSecs / 86400);
  if (Math.abs(diffDays) < 30) {
    return rtf.format(diffDays, 'day');
  }
  const diffMonths = Math.round(diffSecs / (86400 * 30));
  if (Math.abs(diffMonths) < 12) {
    return rtf.format(diffMonths, 'month');
  }
  const diffYears = Math.round(diffSecs / (86400 * 365));
  return rtf.format(diffYears, 'year');
};

export const generatePeaks = (count: number, seed = 0): number[] => {
  const peaks: number[] = [];
  let prev = 12;
  for (let i = 0; i < count; i++) {
    const t = (i + seed) / count;
    const envelope = Math.sin(Math.PI * t) * 0.7 + 0.3;
    const noise = Math.sin((i + seed) * 2.399) * 0.4 + Math.cos((i + seed * 1.3) * 3.71) * 0.3;
    const raw = Math.round((envelope + noise) * 14 + 6);
    const clamped = Math.max(4, Math.min(24, raw));
    const smoothed = Math.round(prev * 0.4 + clamped * 0.6);
    prev = smoothed;
    peaks.push(smoothed);
  }
  return peaks;
};

/** "12 min", "1 h 5 min", "2 h": a length to take in at a glance. */
export const roughDuration = (ms: number): string => {
  const d = roughDurationParts(ms);
  if (d.unit === 'underMinute') return i18n.t('common:duration.underMinute');
  if (d.unit === 'minutes') return i18n.t('common:duration.minutes', { count: d.minutes });
  return d.minutes
    ? i18n.t('common:duration.hoursMinutes', { hours: d.hours, minutes: d.minutes })
    : i18n.t('common:duration.hours', { count: d.hours });
};
