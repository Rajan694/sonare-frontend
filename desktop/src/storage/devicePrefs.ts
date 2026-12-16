import { useSyncExternalStore } from 'react';
import { DEFAULT_SEEK_STEP, sanitizeSeekStep, type SeekStep } from '../../../shared/player/seek';

/**
 * Preferences that belong to this device rather than the account: the script lyrics are
 * shown in, whether similar songs play when the queue ends, how far the rewind and
 * fast-forward buttons jump, and whether error reports are sent. Kept in localStorage.
 * Sonare plays on the system's audio output.
 */

export type LyricsScript =
  'original' | 'latin' | 'devanagari' | 'gurmukhi' | 'arabic' | 'bengali' | 'gujarati' | 'tamil' | 'telugu';

/**
 * The scripts Settings offers (labels: settings:audio.lyricsScripts.*); the server matches
 * LRCLIB versions by script (GET /tracks/:id/lyrics?script=).
 */
export const LYRICS_SCRIPTS: { value: LyricsScript }[] = [
  { value: 'original' },
  { value: 'latin' },
  { value: 'devanagari' },
  { value: 'gurmukhi' },
  { value: 'arabic' },
  { value: 'bengali' },
  { value: 'gujarati' },
  { value: 'tamil' },
  { value: 'telugu' },
];

export interface DevicePrefs {
  lyricsScript: LyricsScript;
  /** Keeps at least 10 songs lined up with similar ones (shared/player/autoplay.ts). */
  autoplaySimilar: boolean;
  /** Seconds the rewind and fast-forward buttons jump; 0 hides them (shared/player/seek.ts). */
  seekStep: SeekStep;
  /**
   * Sends a report when something breaks (lib/errorReporting.ts). On unless turned off in
   * Settings → About, or in the Windows setup (lib/setupOptions.ts).
   */
  errorReports: boolean;
}

const KEY = 'sonare_device_prefs';
const DEFAULTS: DevicePrefs = {
  lyricsScript: 'original',
  autoplaySimilar: true,
  seekStep: DEFAULT_SEEK_STEP,
  errorReports: true,
};

const read = (): DevicePrefs => {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<DevicePrefs>) : {};
    const lyricsScript = LYRICS_SCRIPTS.some((s) => s.value === saved.lyricsScript)
      ? (saved.lyricsScript as LyricsScript)
      : DEFAULTS.lyricsScript;
    const autoplaySimilar =
      typeof saved.autoplaySimilar === 'boolean' ? saved.autoplaySimilar : DEFAULTS.autoplaySimilar;
    const errorReports = typeof saved.errorReports === 'boolean' ? saved.errorReports : DEFAULTS.errorReports;
    // Only known keys: an output device saved by an older version is dropped.
    return { lyricsScript, autoplaySimilar, seekStep: sanitizeSeekStep(saved.seekStep), errorReports };
  } catch {
    return DEFAULTS;
  }
};

let prefs = read();
const listeners = new Set<() => void>();

export const getDevicePrefs = (): DevicePrefs => {
  return prefs;
};

export const updateDevicePrefs = (patch: Partial<DevicePrefs>): void => {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Applies for this session only.
  }
  for (const l of listeners) l();
};

/** Calls `fn` after each change; returns the unsubscribe. */
export const subscribeDevicePrefs = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export const useDevicePrefs = (): DevicePrefs => {
  return useSyncExternalStore(subscribeDevicePrefs, () => prefs);
};
