import { API_BASE } from '../api/auth';
import { CLIENT } from './caps';
import { APP_VERSION } from './buildInfo';
import { getInstallId } from './installId';
import { getDevicePrefs, subscribeDevicePrefs } from '../storage/devicePrefs';
import { createErrorReportGate } from '../../../shared/errorReportGate';

// Sends uncaught errors and unhandled rejections to the backend, where they show on the admin
// page's Errors section. React 19 reports uncaught render errors through window.reportError,
// so the 'error' listener covers those too.
//
// Only while "Send error reports" (Settings → About) is on. The Windows app first reads what
// its setup chose (lib/setupOptions.ts, from neutralino.ts); reports wait for that.

const MAX_PER_PAGE = 20;
const REPEAT_MS = 60_000;

let budget = MAX_PER_PAGE;
const lastSent = new Map<string, number>();

const gate = createErrorReportGate();
let setupChecked = CLIENT !== 'windows';
const followSetting = (): void => {
  if (setupChecked) gate.set(getDevicePrefs().errorReports);
};
followSetting();
subscribeDevicePrefs(followSetting);

/** The Windows app has applied its setup's choice (or found none): the setting is known. */
export const setupOptionsChecked = (): void => {
  setupChecked = true;
  followSetting();
};

/** Browser noise and network failures: not bugs, and offline mode makes the latter routine. */
const ignored = (err: Error): boolean => {
  return (
    err.name === 'AbortError' ||
    /ResizeObserver loop|^Script error\.?$/.test(err.message) ||
    (err.name === 'TypeError' && /fetch|NetworkError|Load failed|network/i.test(err.message))
  );
};

const toError = (value: unknown): Error => {
  if (value instanceof Error) return value;
  if (typeof value === 'string') return new Error(value);
  try {
    return new Error(JSON.stringify(value));
  } catch {
    return new Error(String(value));
  }
};

export const reportError = (value: unknown, level: 'error' | 'warning' = 'error'): void => {
  const err = toError(value);
  if (ignored(err) || !navigator.onLine) return;
  gate.run(() => send(err, level));
};

const send = (err: Error, level: 'error' | 'warning'): void => {
  const now = Date.now();
  if (now - (lastSent.get(err.message) ?? 0) < REPEAT_MS || budget <= 0) return;
  lastSent.set(err.message, now);
  budget--;

  const context: Record<string, string> = {};
  if (window.NL_OS) context.os = String(window.NL_OS);
  // Errors can carry their own details, such as the screen whose chunk failed (namedImport).
  const own = (err as Error & { context?: unknown }).context;
  if (own && typeof own === 'object') {
    for (const [key, val] of Object.entries(own)) if (typeof val === 'string') context[key] = val.slice(0, 500);
  }
  void fetch(`${API_BASE}/client-errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Sonare-Client': CLIENT, 'X-Sonare-Install': getInstallId() },
    body: JSON.stringify({
      source: CLIENT,
      level,
      message: `${err.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err.message || '(no message)'}`.slice(
        0,
        2000,
      ),
      stack: err.stack?.slice(0, 16_000),
      page: location.pathname,
      appVersion: APP_VERSION,
      context,
    }),
    keepalive: true,
  }).catch(() => {});
};

let installed = false;

export const installErrorReporting = (): void => {
  if (installed) return;
  installed = true;
  // In case neutralino.ts never gets to setup.ini (its connection failed): go by the setting.
  if (!setupChecked) setTimeout(setupOptionsChecked, 15_000);
  window.addEventListener('error', (e) => {
    // Failed <img>/<audio> loads also fire 'error', but not as an ErrorEvent with a message.
    if (e instanceof ErrorEvent && e.message) reportError(e.error ?? e.message);
  });
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
};
