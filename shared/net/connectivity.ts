export interface HasInternetOptions {
  /**
   * When `navigator.onLine` is `false`, resolve `false` without probing (desktop). Mobile
   * never did this; its wrapper leaves it off.
   */
  useNavigatorOnLine?: boolean;
  /** Fetch options per probe. Desktop's browser build needs `mode: 'no-cors'` (and `cache`). */
  noCors?: boolean;
}

const probe = (url: string, method: string, noCors: boolean, signal: AbortSignal): Promise<Response> =>
  fetch(url, {
    method,
    ...(noCors ? { mode: 'no-cors' as const, cache: 'no-store' as const } : {}),
    signal,
  });

export const hasInternet = (timeoutMs = 4000, options: HasInternetOptions = {}): Promise<boolean> => {
  const nav = typeof navigator !== 'undefined' ? (navigator as { onLine?: boolean }) : undefined;
  if (options.useNavigatorOnLine && nav?.onLine === false) {
    return Promise.resolve(false);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const requests = [
    probe('https://www.gstatic.com/generate_204', 'HEAD', options.noCors ?? false, controller.signal),
    probe('https://cloudflare.com/cdn-cgi/trace', 'GET', options.noCors ?? false, controller.signal),
  ];

  return Promise.any(requests)
    .then(() => {
      clearTimeout(timeoutId);
      return true;
    })
    .catch(() => {
      clearTimeout(timeoutId);
      return false;
    });
};
