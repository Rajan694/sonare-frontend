import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAccountGate } from '../../../shared/account/accountGate';
import { ApiError } from '../../../shared/api/client';
import { genreQuery, DEFAULT_GENRES, genreName } from '../../../shared/catalog/genres';
import { formatBytes, formatDuration } from '../../../shared/format';
import { hasInternet } from '../../../shared/net/connectivity';
import { appendPageItems, asError, createBoundedCache, keepsCached } from '../../../shared/paging';
import { http, HttpResponse, server, useMockServer } from '../helpers/server';

useMockServer();

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

afterEach(() => {
  setOnline(true);
  vi.unstubAllGlobals();
});

describe('shared/catalog/genres', () => {
  it('WEB-P5-001 DEFAULT_GENRES is the server list, genreQuery falls back to the name, and genreName translates only known genres', () => {
    expect(DEFAULT_GENRES.map((g) => g.id)).toEqual([
      'popular',
      'top-this-year',
      'bollywood',
      'punjabi',
      'bhojpuri',
      'devotional',
      'party',
      'romantic',
      'sad',
      'lofi',
      'workout',
      'ghazal',
    ]);
    expect(DEFAULT_GENRES[0]).toEqual({ id: 'popular', name: 'Popular', query: 'popular hindi songs' });
    expect(DEFAULT_GENRES[1]?.query).toBe(`top songs ${new Date().getFullYear()}`);

    expect(genreQuery(DEFAULT_GENRES[0])).toBe('popular hindi songs');
    expect(genreQuery({ id: 'jazz', name: 'Jazz' })).toBe('Jazz');
    expect(genreQuery({ id: 'jazz', name: 'Jazz', query: '' })).toBe('Jazz');

    const hindi = { exists: () => true, t: (k: string) => `hi:${k}` };
    expect(genreName({ id: 'popular', name: 'Popular' }, hindi)).toBe('hi:search:genre.popular');
    const none = { exists: () => false, t: (k: string) => k };
    expect(genreName({ id: 'server-only', name: 'Server only' }, none)).toBe('Server only');
  });
});

describe('shared/net/connectivity', () => {
  it('WEB-P5-002 hasInternet honours navigator.onLine only when asked, and probes both endpoints', async () => {
    setOnline(false);
    await expect(hasInternet(50, { useNavigatorOnLine: true, noCors: true })).resolves.toBe(false);

    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: { method?: string; mode?: string; cache?: string }) => {
        seen.push(`${init?.method} ${url} mode=${init?.mode ?? '-'} cache=${init?.cache ?? '-'}`);
        return { ok: true } as Response;
      }),
    );
    // Without the option, being "offline" per navigator does not short-circuit the probes.
    await expect(hasInternet(50, { noCors: true })).resolves.toBe(true);
    expect(seen).toContain('HEAD https://www.gstatic.com/generate_204 mode=no-cors cache=no-store');
    expect(seen).toContain('GET https://cloudflare.com/cdn-cgi/trace mode=no-cors cache=no-store');
    vi.unstubAllGlobals();
    setOnline(true);

    server.use(
      http.head('https://www.gstatic.com/generate_204', () => HttpResponse.error()),
      http.get('https://cloudflare.com/cdn-cgi/trace', () => HttpResponse.error()),
    );
    await expect(hasInternet()).resolves.toBe(false);
  });
});

describe('shared/format', () => {
  it('WEB-P5-003 formatDuration treats bad input as 0:00 and formatBytes keeps both apps rounding styles', () => {
    expect(formatDuration(59_999)).toBe('0:59');
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(3_725_000)).toBe('62:05');
    for (const bad of [null, undefined, NaN, -1]) expect(formatDuration(bad as number)).toBe('0:00');

    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(999_999)).toBe('1000 KB');
    expect(formatBytes(1_000_000)).toBe('1 MB');
    expect(formatBytes(1_500_000)).toBe('2 MB');
    expect(formatBytes(1_500_000_000)).toBe('1.5 GB');

    expect(formatBytes(0, 'mobile')).toBe('1 KB');
    expect(formatBytes(999_999, 'mobile')).toBe('1000 KB');
    expect(formatBytes(1_000_000, 'mobile')).toBe('1.0 MB');
    expect(formatBytes(1_500_000, 'mobile')).toBe('1.5 MB');
    expect(formatBytes(1_500_000_000, 'mobile')).toBe('1.5 GB');
  });
});

describe('shared/account/accountGate', () => {
  it('WEB-P5-004 createAccountGate runs signed-in actions at once and parks a guest action until taken', () => {
    let signedIn = true;
    const asked: string[] = [];
    const goneTo: string[] = [];
    let onCreate: (() => void) | undefined;
    const gate = createAccountGate({
      isSignedIn: () => signedIn,
      ask: (reason, cb) => {
        asked.push(reason);
        onCreate = cb;
      },
      goToSignIn: (reason) => {
        goneTo.push(reason);
      },
    });

    const ran: string[] = [];
    gate.requireAccount('save it', () => {
      ran.push('now');
    });
    expect(ran).toEqual(['now']);
    expect(asked).toEqual([]);

    signedIn = false;
    const guestAction = () => {
      ran.push('later');
    };
    gate.requireAccount('save it', guestAction);
    expect(ran).toEqual(['now']);
    expect(asked).toEqual(['save it']);
    expect(gate.takePendingAction()).toBeNull();

    onCreate?.();
    expect(goneTo).toEqual(['save it']);
    const taken = gate.takePendingAction();
    expect(taken).toBe(guestAction);
    taken?.();
    expect(ran).toEqual(['now', 'later']);
    expect(gate.takePendingAction()).toBeNull();

    gate.requireAccount('save again', guestAction);
    onCreate?.();
    gate.clearPendingAction();
    expect(gate.takePendingAction()).toBeNull();
  });
});

describe('shared/paging', () => {
  it('WEB-P5-005 appendPageItems dedupes by id, asError wraps, keepsCached keeps network failures, and the bounded cache evicts oldest', () => {
    const items = [{ id: 'a' }, { id: 'b' }];
    const page = [{ id: 'b' }, { id: 'c' }, { id: 'c' }, { id: 'd' }];
    expect(appendPageItems(items, page).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(items).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(appendPageItems([], [])).toEqual([]);

    const boom = new Error('boom');
    expect(asError(boom)).toBe(boom);
    expect(asError('nope')).toEqual(new Error('nope'));
    expect(asError(undefined)).toEqual(new Error('undefined'));

    expect(keepsCached(new ApiError('down', 503))).toBe(true);
    expect(keepsCached(new Error('offline'))).toBe(true);
    expect(keepsCached('string failure')).toBe(true);
    expect(keepsCached(new ApiError('gone', 404))).toBe(false);
    expect(keepsCached(new ApiError('bad', 400))).toBe(false);
    expect(keepsCached(new ApiError('redirect', 302))).toBe(true);

    const cache = createBoundedCache<number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('a', 10);
    expect(cache.keys()).toEqual(['b', 'a']);
    cache.set('c', 3);
    expect(cache.keys()).toEqual(['a', 'c']);
    expect(cache.get('a')).toBe(10);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.has('c')).toBe(true);
    expect(cache.size).toBe(2);
    cache.delete('a');
    expect(cache.has('a')).toBe(false);
    cache.clear();
    expect(cache.size).toBe(0);
  });
});
