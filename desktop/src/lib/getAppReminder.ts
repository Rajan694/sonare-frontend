import { api } from '../api/api';
import { detectOs, featuredDownload, type DownloadKey } from './downloads';

/**
 * The web player streams every song through the backend relay (and that through the Piped host),
 * while the apps fetch from YouTube themselves. So every time the web app opens it suggests the
 * app, except to a signed-in account that already uses one.
 */

/** Shown this long after the first song of the visit starts playing. */
export const SHOW_AFTER_MS = 5000;

/** "Not now" lasts for this visit (the browser tab), so the next one asks again. */
const DISMISSED_KEY = 'sonare_get_app_dismissed';
/** Accounts seen using an app; once true it's remembered, so the question isn't asked again. */
const appUserKey = (userId: string) => `sonare_uses_app:${userId}`;

/** Pages it never covers: the full-screen player and the account forms. */
const QUIET_PATHS = ['/now-playing', '/signin', '/reset-password', '/verify-email'];

export const isQuietPath = (pathname: string): boolean => QUIET_PATHS.includes(pathname.replace(/\/$/, ''));

type Nav = Pick<Navigator, 'userAgent'> & { userAgentData?: { platform?: string } };

/** The build to offer this visitor, or null where there is no app (macOS, iOS, ChromeOS). */
export const appToOffer = (nav: Nav): DownloadKey | null => featuredDownload(detectOs(nav));

export const isDismissedForVisit = (): boolean => {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
};

export const dismissForVisit = (): void => {
  try {
    sessionStorage.setItem(DISMISSED_KEY, '1');
  } catch {
    // Storage blocked: it only stays closed until the page reloads.
  }
};

/** Already known to use an app, without asking the server. */
export const knownAppUser = (userId: string): boolean => {
  try {
    return localStorage.getItem(appUserKey(userId)) === '1';
  } catch {
    return false;
  }
};

/**
 * Whether this account has used the Android, Linux or Windows app (GET /me/app-usage). When the
 * server can't say, the answer is no: suggesting the app to someone who has it is the lesser harm.
 */
export const accountUsesApp = async (userId: string): Promise<boolean> => {
  if (knownAppUser(userId)) return true;
  try {
    const { usesApp } = await api.getAppUsage();
    if (usesApp !== true) return false;
    try {
      localStorage.setItem(appUserKey(userId), '1');
    } catch {
      // Not remembered: it is asked again next time.
    }
    return true;
  } catch {
    return false;
  }
};
