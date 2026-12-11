// Pure helpers/constants for the playback engine (see player.ts): tuning constants, url
// resolution, stream shape, error wording. No slot/playback state lives here.

import { API_BASE } from '../api/auth';
import { CAPS } from '../lib/caps';
import i18n, { errorText } from '../i18n';

// Linux only: WebKitGTK is where the element drops audio, and decoding costs memory
// (about 10 MB per minute), which other platforms' players don't need to spend.
export const DECODE_LOCAL_FILES = CAPS.localLibrary && window.NL_OS === 'Linux';
// Longer or bigger files (DJ mixes, audiobooks, whole-album recordings) are streamed.
export const MAX_DECODE_MS = 15 * 60_000;
export const MAX_DECODE_BYTES = 60 * 1024 * 1024;
/**
 * How long before the end of a song the next one is looked up and loaded. Late, so a song that is
 * skipped or stopped never costs the next one's download; still enough for gapless and the
 * crossfade on a slow connection.
 */
export const PREPARE_BEFORE_END_S = 15;
/** Quick fades on play/pause and track skip. */
export const FADE_MS = 300;
export const FADE_S = FADE_MS / 1000;

/** The backend returns a root-relative url ("/api/v1/stream/<token>"), so resolve it against the API origin. */
export const absolute = (url: string): string => {
  if (/^https?:\/\//.test(url)) return url;
  return new URL(url, API_BASE).origin + url;
};

export interface ResolvedStream {
  url: string;
  /** A googlevideo url from the in-app catalog (absolute), rather than the backend's relay path. */
  direct: boolean;
  rawId: string;
  itag: number;
  mimeType: string;
  contentLength: number;
  expiresAt: number;
  muxed: boolean;
}

/** Seconds of a downloading song that must be here before it starts playing. */
export const PROGRESSIVE_START_S = 4;
export const PROGRESSIVE_POLL_MS = 300;
/**
 * A seek into a part of a downloading song this far (bytes, ~2 min of audio) past where the
 * download has got fetches that part on its own instead of waiting for it.
 */
export const SEEK_FETCH_GAP_BYTES = 2 * 1024 * 1024;
/** The first range fetched for such a seek: about a minute of audio, so it starts quickly. */
export const SEEK_FIRST_BYTES = 1024 * 1024;
export const SEEK_CHUNK_BYTES = 2 * 1024 * 1024;
/** How far past the playhead such a stretch is fetched; the download from the start does the rest. */
export const SEEK_AHEAD_S = 300;

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A play() the browser refused: it wants a click first (autoplay), or it just failed. */
export const playFailure = (e: unknown): string =>
  i18n.t(
    e instanceof Error && e.name === 'NotAllowedError' ? 'player:engine.pressPlay' : 'player:engine.playbackFailed',
  );

/** The error name for a song Offline Mode meant to play from the stream cache, cleared since. */
export const SAVED_STREAM_GONE = 'SavedStreamGone';

/** Why a song couldn't load, in the listener's words rather than the browser's ("Failed to fetch"). */
export const loadFailure = (e: unknown): string => {
  if (e instanceof Error && e.name === SAVED_STREAM_GONE) return i18n.t('player:engine.offlineNotDownloaded');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return i18n.t(CAPS.offlineDownloads ? 'player:engine.offlineNotDownloaded' : 'player:engine.offlineNeedsInternet');
  }
  if (e instanceof TypeError || (e instanceof Error && /failed to fetch|networkerror|load failed/i.test(e.message))) {
    return i18n.t('player:engine.cantReach');
  }
  return errorText(e, i18n.t('player:engine.couldNotLoad'));
};

export const sameAlbum = (a: string | null, b: string | null) => !!a && a === b;

export const VOLUME_KEY = 'sonare_volume';

export const storedVolume = (): number => {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw === null) return 1;
    const v = Number(raw);
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
  } catch {
    // Private mode or blocked storage — fall back to full volume.
    return 1;
  }
};
