import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import GetAppReminder from '../../src/components/layout/GetAppReminder';
import AppShell from '../../src/components/layout/AppShell';
import { clearSession, setSession } from '../../src/api/auth';
import { dismissForVisit, isQuietPath, knownAppUser } from '../../src/lib/getAppReminder';
import { LATEST_RELEASE_API } from '../../src/lib/downloads';
import { renderWithProviders } from '../helpers/render';
import { API, apiError, http, HttpResponse, server, useMockServer } from '../helpers/server';
import { page, testUser } from '../helpers/fixtures';

// A short wait instead of the real 5 s, so the tests run on real timers (motion needs them).
vi.mock('../../src/lib/getAppReminder', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/lib/getAppReminder')>()),
  SHOW_AFTER_MS: 30,
}));
// The card waits for the first song of the visit; these tests start with one playing unless told not to.
const playback = vi.hoisted(() => ({ playing: true }));
vi.mock('../../src/store/playerContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/store/playerContext')>();
  return { ...actual, usePlayerStore: () => ({ ...actual.usePlayerStore(), isPlaying: playback.playing }) };
});
vi.mock('../../src/storage/downloads', () => ({
  downloads: { enqueue: vi.fn(), pause: vi.fn(), resume: vi.fn(), remove: vi.fn(), removeMany: vi.fn() },
  useDownloads: () => ({ ready: true, items: [], byId: new Map(), activeCount: 0 }),
  useDownload: () => undefined,
  downloadProgress: () => null,
}));

const build = (id: string, platform: string, format: string, name: string) => ({
  id,
  platform,
  format,
  version: '1.6.0',
  fileName: `sonare-v1.6.0${name}`,
  sizeBytes: 1,
  sha256: null,
  notes: null,
  uploadedAt: '2026-12-07T00:00:00Z',
  url: asset(name),
});

// GitHub refuses here, so these also cover the backend fallback; landing.test.tsx covers GitHub.
useMockServer(
  http.get(LATEST_RELEASE_API, () => HttpResponse.json({ message: 'API rate limit exceeded' }, { status: 403 })),
  http.get(`${API}/releases`, () =>
    HttpResponse.json({
      items: [
        build('1', 'android', 'apk', '.apk'),
        build('2', 'linux', 'appimage', '.AppImage'),
        build('3', 'windows', 'exe', '.exe'),
      ],
    }),
  ),
  http.get(`${API}/me/playlists`, () => HttpResponse.json(page([]))),
  http.get(`${API}/me/saved-playlists`, () => HttpResponse.json(page([]))),
);

const UA = {
  android:
    'Mozilla/5.0 (Linux; Android 15; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  chromeos:
    'Mozilla/5.0 (X11; CrOS x86_64 15917.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
};

/** A file of the v1.6.0 release on GitHub. */
const asset = (name: string) => `https://github.com/Rajan694/sonare/releases/download/v1.6.0/sonare-v1.6.0${name}`;

const visitAs = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
const card = () => screen.findByRole('region', { name: 'Get the Sonare app' });
const noCard = () => expect(screen.queryByRole('region', { name: 'Get the Sonare app' })).not.toBeInTheDocument();
/** Longer than the mocked delay, to prove nothing turned up. */
const pause = () => new Promise((r) => setTimeout(r, 80));

/** GET /me/app-usage answers `usesApp` (or fails), counting the requests. */
const appUsage = (usesApp: boolean | 'error') => {
  const calls = { count: 0 };
  server.use(
    http.get(`${API}/me/app-usage`, () => {
      calls.count++;
      return usesApp === 'error' ? apiError(503, 'UPSTREAM_UNAVAILABLE', 'down') : HttpResponse.json({ usesApp });
    }),
  );
  return calls;
};

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  playback.playing = true;
});
afterEach(() => {
  clearSession();
  vi.restoreAllMocks();
});

describe('get-the-app reminder', () => {
  it('WEB-GETAPP-010 nothing is offered before the first song of the visit starts', async () => {
    visitAs(UA.android);
    playback.playing = false;
    const view = render(<GetAppReminder />);
    await pause();
    noCard();
    playback.playing = true;
    view.rerender(<GetAppReminder />);
    expect(await card()).toBeInTheDocument();
  });

  it('WEB-GETAPP-001 an Android phone is offered the APK a moment after the first song starts', async () => {
    visitAs(UA.android);
    render(<GetAppReminder />);
    noCard();

    const region = within(await card());
    expect(region.getByRole('heading', { name: 'Sonare is better in the app' })).toBeInTheDocument();
    expect(region.getByText(/Android app plays straight from YouTube/)).toBeInTheDocument();
    await waitFor(() =>
      expect(region.getByRole('link', { name: 'Download APK' })).toHaveAttribute('href', asset('.apk')),
    );
  });

  it('WEB-GETAPP-002 Windows gets the .exe and Linux the AppImage; macOS, iOS and ChromeOS see nothing', async () => {
    visitAs(UA.windows);
    const win = render(<GetAppReminder />);
    const winCard = within(await card());
    await waitFor(() =>
      expect(winCard.getByRole('link', { name: 'Download for Windows' })).toHaveAttribute('href', asset('.exe')),
    );
    expect(screen.getByText(/desktop app plays straight from YouTube/)).toBeInTheDocument();
    win.unmount();

    visitAs(UA.linux);
    const linux = render(<GetAppReminder />);
    const linuxCard = within(await card());
    await waitFor(() =>
      expect(linuxCard.getByRole('link', { name: 'Download AppImage' })).toHaveAttribute('href', asset('.AppImage')),
    );
    linux.unmount();

    for (const ua of [UA.mac, UA.iphone, UA.chromeos]) {
      visitAs(ua);
      const other = render(<GetAppReminder />);
      await pause();
      noCard();
      other.unmount();
    }
  });

  it('WEB-GETAPP-003 "Not now" closes it for this visit; the next visit shows it again', async () => {
    visitAs(UA.android);
    const first = render(<GetAppReminder />);
    fireEvent.click(within(await card()).getByRole('button', { name: 'Not now' }));
    await waitFor(noCard);
    first.unmount();

    // Same tab (a reload, or the shell switching layout): still closed.
    const again = render(<GetAppReminder />);
    await pause();
    noCard();
    again.unmount();

    // A new visit starts a new browser session.
    sessionStorage.clear();
    render(<GetAppReminder />);
    expect(await card()).toBeInTheDocument();
  });

  it('WEB-GETAPP-004 downloading closes it for this visit only', async () => {
    visitAs(UA.android);
    const first = render(<GetAppReminder />);
    const link = within(await card()).getByRole('link', { name: 'Download APK' });
    // jsdom can't follow a download; the click handler is what matters.
    link.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(link);
    await waitFor(noCard);
    first.unmount();

    sessionStorage.clear();
    render(<GetAppReminder />);
    expect(await card()).toBeInTheDocument();
  });

  it('WEB-GETAPP-005 the shell shows it on app pages, but not over the full-screen player or account forms', async () => {
    visitAs(UA.android);
    const shell = (route: string) =>
      renderWithProviders(
        <Routes>
          <Route element={<AppShell />}>
            <Route path="*" element={<p>screen body</p>} />
          </Route>
        </Routes>,
        { route },
      );

    const home = shell('/home');
    expect(await card()).toBeInTheDocument();
    home.unmount();

    for (const route of ['/now-playing', '/signin', '/reset-password', '/verify-email']) {
      const quiet = shell(route);
      await pause();
      noCard();
      quiet.unmount();
    }
    expect(isQuietPath('/signin/')).toBe(true);
    expect(isQuietPath('/home')).toBe(false);
  });

  it('WEB-GETAPP-006 a signed-in account that uses an app never sees it, and that is remembered', async () => {
    visitAs(UA.android);
    const calls = appUsage(true);
    setSession('a', 'r', testUser);
    const first = render(<GetAppReminder />);
    await waitFor(() => expect(calls.count).toBe(1));
    await pause();
    noCard();
    expect(knownAppUser(testUser.id)).toBe(true);
    first.unmount();

    // The next visit doesn't ask again.
    sessionStorage.clear();
    render(<GetAppReminder />);
    await pause();
    noCard();
    expect(calls.count).toBe(1);
  });

  it('WEB-GETAPP-007 signed in without the app, or when the server cannot say, it still shows', async () => {
    visitAs(UA.android);
    const noApp = appUsage(false);
    setSession('a', 'r', testUser);
    const first = render(<GetAppReminder />);
    expect(await card()).toBeInTheDocument();
    expect(noApp.count).toBe(1);
    expect(knownAppUser(testUser.id)).toBe(false);
    first.unmount();

    appUsage('error');
    render(<GetAppReminder />);
    expect(await card()).toBeInTheDocument();
  });

  it('WEB-GETAPP-008 signing in to an account that uses an app takes it away', async () => {
    visitAs(UA.android);
    appUsage(true);
    render(<GetAppReminder />);
    expect(await card()).toBeInTheDocument();

    act(() => setSession('a', 'r', testUser));
    await waitFor(noCard);
  });

  it('WEB-GETAPP-009 blocked storage still lets it show and close', async () => {
    visitAs(UA.android);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => dismissForVisit()).not.toThrow();

    render(<GetAppReminder />);
    fireEvent.click(within(await card()).getByRole('button', { name: 'Not now' }));
    await waitFor(noCard);
  });
});
