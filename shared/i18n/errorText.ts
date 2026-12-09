/**
 * What to tell someone when something failed, in the app language. Both apps wrap this as
 * `errorText(err, fallback?)` in their i18n module.
 *
 * The backend answers errors as `{ error: { code, message, retryAfter? } }`. The code picks the
 * text (`errors:code.<CODE>`); the English message is for logs, older builds and the admin pages.
 * Errors the apps raise themselves can carry a code too (AppError).
 */

/** The bits of an i18next instance this needs (shared/i18n stays free of dependencies). */
export interface Translator {
  t: (key: string, options?: Record<string, unknown>) => string;
  exists: (key: string) => boolean;
  language: string;
}

/**
 * An error the app raises itself that people may see: `code` picks its text
 * (`errors:code.<code>`, with `params` filled in), the English message is for logs.
 */
export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly params?: Record<string, string | number>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

interface ErrorLike {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  status?: unknown;
  retryAfter?: unknown;
  params?: unknown;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/**
 * The request never got an answer: fetch's TypeError ("Failed to fetch", "Load failed", …) on
 * desktop, NetworkError ("Network request failed" / "… timed out") on Android.
 */
export const isNetworkError = (err: unknown): boolean => {
  const e = (typeof err === 'object' && err ? err : {}) as ErrorLike;
  const message = str(e.message) ?? '';
  if (e.name === 'NetworkError' || /^Network request (failed|timed out)$/.test(message)) return true;
  return e.name === 'TypeError' && /fetch|network|load failed|could not connect/i.test(message);
};

/**
 * In this order:
 * 1. a code with a text of its own (`errors:code.<CODE>`), RATE_LIMITED saying how long to wait;
 * 2. no answer at all: the network or timeout text;
 * 3. a server code the app has no text for: the server's English message;
 * 4. an answer with no code (`Request failed (500)`): `fallback`, else errors:generic;
 * 5. any other error: its message while the app is in English, else `fallback`, else errors:generic.
 *    Those messages are the app's own English, so other languages get the fallback instead.
 */
export const errorText = (i18n: Translator, err: unknown, fallback?: string): string => {
  const e = (typeof err === 'object' && err ? err : {}) as ErrorLike;
  const code = str(e.code);
  const message = str(e.message);
  const orFallback = () => fallback ?? i18n.t('errors:generic');

  if (code === 'RATE_LIMITED') {
    const seconds = typeof e.retryAfter === 'number' && e.retryAfter > 0 ? e.retryAfter : undefined;
    return seconds
      ? i18n.t('errors:code.RATE_LIMITED', { count: Math.ceil(seconds / 60) })
      : i18n.t('errors:tooManyTries');
  }
  if (code && i18n.exists(`errors:code.${code}`)) {
    const params = typeof e.params === 'object' && e.params ? (e.params as Record<string, unknown>) : undefined;
    return i18n.t(`errors:code.${code}`, params);
  }
  if (e.name === 'ServerTimeoutError') return i18n.t('errors:serverTimeout');
  if (isNetworkError(err)) return i18n.t('errors:networkTryAgain');
  if (code) return message ?? orFallback();
  if (typeof e.status === 'number') return orFallback();
  if (message && i18n.language.split('-')[0] === 'en') return message;
  return orFallback();
};
