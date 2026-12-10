/**
 * True when the page is running inside Neutralino (its server injects the NL_* globals).
 * Plain `npm run dev` in a normal browser has none of them, and the app still renders.
 */
export const isNeutralino = (): boolean => typeof window !== 'undefined' && typeof window.NL_PORT !== 'undefined';

// Native features need the Neutralino *window*. `./runFE.sh web` also runs Neutralino
// (`neu run -- --mode=browser`), which injects NL_* globals but blocks filesystem.* —
// that is the web build, so it gets the web capability set.
const native = isNeutralino() && typeof window !== 'undefined' && window.NL_MODE === 'window';

export const CAPS = {
  localLibrary: native,
  offlineMode: native,
  /** Downloads (the screen, its Settings section, the download buttons): the window only. */
  downloads: native,
  /** Downloads join the local library, so they play from disk and in Offline mode. */
  offlineDownloads: native,
  nativeEq: native,
  /** The /admin page is part of the web build only. */
  admin: !native,
  /** `/` is the intro page with the downloads in the web build; the window opens on Home. */
  landing: !native,
  /** Settings → About checks for a newer build and downloads it; the web build lists them all. */
  appUpdates: native,
  /** Songs played in the browser are kept by a service worker (the window has its stream cache). */
  songCache: !native,
  /** The web player streams through the server, so it suggests the app (lib/getAppReminder.ts). */
  getAppReminder: !native,
} as const;

/** Which app this is, sent as X-Sonare-Client for the admin analytics. */
export const CLIENT: 'web' | 'linux' | 'windows' = !native
  ? 'web'
  : typeof window !== 'undefined' && window.NL_OS === 'Windows'
    ? 'windows'
    : 'linux';
