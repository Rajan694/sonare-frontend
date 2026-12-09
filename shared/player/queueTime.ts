/** How long a queue runs, for the queue screens' "12 songs · 1 h 5 min". */

type Timed = { durationMs?: number | null };

/** How long `tracks` run together; songs of unknown length count as nothing. */
export const listMs = (tracks: readonly Timed[]): number =>
  tracks.reduce((sum, t) => sum + (t.durationMs && t.durationMs > 0 ? t.durationMs : 0), 0);

/** How long the entries after `index` run. */
export const upcomingMs = (queue: readonly Timed[], index: number): number => listMs(queue.slice(index + 1));

/** A length to take in at a glance, as whole minutes or hours and minutes; each app words it. */
export type RoughDuration =
  | { unit: 'underMinute' }
  | { unit: 'minutes'; minutes: number }
  | { unit: 'hours'; hours: number; minutes: number };

export const roughDurationParts = (ms: number): RoughDuration => {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return { unit: 'underMinute' };
  if (minutes < 60) return { unit: 'minutes', minutes };
  return { unit: 'hours', hours: Math.floor(minutes / 60), minutes: minutes % 60 };
};
