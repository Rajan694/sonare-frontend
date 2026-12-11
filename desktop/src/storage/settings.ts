import { useSyncExternalStore } from 'react';
import { api } from '../api/api';
import { getCurrentUser, isAuthenticated, onAuthChange, onAuthReady } from '../api/auth';
import {
  API_QUALITY,
  DEFAULT_SETTINGS,
  sanitizeSettings,
  type AudioQuality,
  type DownloadFormat,
  type UserSettings,
} from '../../../shared/settings';
import { applyLanguage } from '../i18n';

/**
 * Preferences, kept on this device (guests and offline included) and, signed in, in the
 * account (GET/PUT /me/settings, contract §9).
 *
 * A change applies at once and is saved here; it waits in an "unsynced" list until the account
 * has it, so a change made offline (or as a guest who then signs in) reaches the account once
 * it can. Only changed fields are sent: the backend keeps the ones it isn't sent, so a change
 * made on the phone since this app loaded its copy isn't overwritten.
 */
export type { AudioQuality, DownloadFormat, UserSettings };
export { API_QUALITY, DEFAULT_SETTINGS };

const STORE_KEY = 'sonare_settings';
/** Changes the account doesn't have yet, and whose they are (null: made as a guest). */
const UNSYNCED_KEY = 'sonare_settings_unsynced';

const readJson = (key: string): Record<string, unknown> | null => {
  try {
    const raw = localStorage.getItem(key);
    const value = raw ? JSON.parse(raw) : null;
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
};

const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: the values still apply until the app closes.
  }
};

// A hand-made (Custom) EQ is kept too: dsp.ts reads its gains from this device.
const sanitize = (s: Record<string, unknown> | null | undefined): Partial<UserSettings> =>
  sanitizeSettings(s, { allowCustom: true });

let settings: UserSettings = { ...DEFAULT_SETTINGS, ...sanitize(readJson(STORE_KEY)) };

const savedUnsynced = readJson(UNSYNCED_KEY);
let unsynced: { userId: string | null; changes: Partial<UserSettings> } = {
  userId: typeof savedUnsynced?.userId === 'string' ? savedUnsynced.userId : null,
  changes: sanitize(savedUnsynced?.changes as Record<string, unknown> | undefined),
};

const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let visibleTimer: ReturnType<typeof setInterval> | null = null;
let sending = false;
let loaded = false;

// The app language is this setting: as soon as the saved one is read, and on every change.
applyLanguage(settings.language);

const emit = () => {
  applyLanguage(settings.language);
  for (const l of listeners) l();
};

export const getSettings = (): UserSettings => {
  return settings;
};

export const subscribeSettings = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Waiting changes that belong to another account than the signed-in one are dropped. */
const unsyncedFor = (userId: string): Partial<UserSettings> => {
  if (unsynced.userId !== null && unsynced.userId !== userId) {
    unsynced = { userId, changes: {} };
    writeJson(UNSYNCED_KEY, unsynced);
  }
  return unsynced.changes;
};

/** Sends what the account doesn't have yet; on failure it stays queued for the next chance. */
const sendUnsynced = async (): Promise<void> => {
  const user = getCurrentUser();
  if (!user || !isAuthenticated() || sending) return;
  const body = { ...unsyncedFor(user.id) };
  if (!Object.keys(body).length) return;
  sending = true;
  try {
    await api.saveSettings(body);
    // Keep anything changed again while the request was out.
    const left = { ...unsynced.changes };
    for (const [k, v] of Object.entries(body))
      if (left[k as keyof UserSettings] === v) delete left[k as keyof UserSettings];
    unsynced = { userId: user.id, changes: left };
    writeJson(UNSYNCED_KEY, unsynced);
  } catch {
    // Offline or the server is down: tried again when the network is back or on the next change.
  } finally {
    sending = false;
  }
};

export const updateSettings = (patch: Partial<UserSettings>): void => {
  settings = { ...settings, ...patch };
  writeJson(STORE_KEY, settings);
  unsynced = { userId: getCurrentUser()?.id ?? unsynced.userId, changes: { ...unsynced.changes, ...patch } };
  writeJson(UNSYNCED_KEY, unsynced);
  emit();
  clearTimeout(saveTimer);
  // Guests keep them here; they go to the account once someone signs in.
  if (!isAuthenticated()) return;
  // Sent together once the user stops changing things.
  saveTimer = setTimeout(() => void sendUnsynced(), 400);
};

let watching = false;

export const loadSettings = (): void => {
  if (!watching) {
    watching = true;
    // Signing in (again) brings that account's settings back.
    onAuthChange((user) => {
      if (!user) return;
      loaded = false;
      loadSettings();
    });
    // Back online: the account gets what changed meanwhile, and this device what changed there.
    window.addEventListener('online', () => {
      loaded = false;
      loadSettings();
    });
    // Another device may change them: refetch when the window comes back into view, and every
    // 60 s while it stays visible. Hidden windows don't poll.
    const reload = () => {
      loaded = false;
      loadSettings();
    };
    const watchVisible = () => {
      if (visibleTimer !== null) clearInterval(visibleTimer);
      visibleTimer = null;
      if (document.visibilityState !== 'visible') return;
      visibleTimer = setInterval(reload, 60_000);
    };
    document.addEventListener('visibilitychange', () => {
      watchVisible();
      if (document.visibilityState === 'visible') reload();
    });
    watchVisible();
  }
  if (loaded) return;
  loaded = true;
  onAuthReady(() => {
    const user = getCurrentUser();
    if (!user || !isAuthenticated()) {
      loaded = false;
      return;
    }
    void api
      .getSettings()
      .then((s: Partial<UserSettings>) => {
        // What changed on this device and isn't in the account yet wins over the account's copy.
        settings = { ...settings, ...sanitize(s as Record<string, unknown>), ...unsyncedFor(user.id) };
        writeJson(STORE_KEY, settings);
        emit();
        return sendUnsynced();
      })
      .catch(() => {
        loaded = false;
      });
  });
};

export const useSettings = (): UserSettings => {
  return useSyncExternalStore(subscribeSettings, getSettings);
};
