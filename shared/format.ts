export const formatDuration = (ms: number | null | undefined): string => {
  if (ms === undefined || ms === null || isNaN(ms) || ms < 0) return '0:00';
  const totalSecs = Math.floor(ms / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * `'desktop'`: MB to no decimals, KB to no decimals of bytes/1000 (0 stays 0 KB).
 * `'mobile'`: MB to one decimal, KB rounded with a minimum of 1.
 */
export const formatBytes = (bytes: number, style: 'desktop' | 'mobile' = 'desktop'): string => {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(style === 'mobile' ? 1 : 0)} MB`;
  return style === 'mobile' ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e3).toFixed(0)} KB`;
};
