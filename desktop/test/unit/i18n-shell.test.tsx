import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import i18n from '../../src/i18n';
import AppShell from '../../src/components/layout/AppShell';
import MobileTabBar from '../../src/components/layout/MobileTabBar';
import Sidebar from '../../src/components/layout/Sidebar';
import Topbar from '../../src/components/layout/Topbar';
import { clearSession, setSession } from '../../src/api/auth';
import { renderWithProviders } from '../helpers/render';
import { API, http, HttpResponse, server, useMockServer } from '../helpers/server';
import { makePlaylist, page, testUser } from '../helpers/fixtures';
import { useFakeHindi } from '../helpers/fakeHindi';

// Downloads are the window's (CAPS.downloads); these tests drive its download controls.
const caps = vi.hoisted(() => ({ downloads: true }));
vi.mock('../../src/lib/caps', async (importOriginal) =>
  (await import('../helpers/caps')).capsWith(await importOriginal(), caps),
);
vi.mock('../../src/storage/downloads', () => ({
  downloads: { enqueue: vi.fn(), pause: vi.fn(), resume: vi.fn(), remove: vi.fn(), removeMany: vi.fn() },
  useDownloads: () => ({ ready: true, items: [], byId: new Map(), activeCount: 0 }),
  useDownload: () => undefined,
  downloadProgress: () => null,
}));
vi.mock('../../src/audio/player', () => ({
  retry: vi.fn(async () => {}),
  toggle: vi.fn(),
  seek: vi.fn(),
  setVolume: vi.fn(),
  getVolume: vi.fn(() => 0.5),
  getStatus: vi.fn(() => ({ positionMs: 0 })),
}));

useMockServer(
  http.get(`${API}/me/playlists`, () => HttpResponse.json(page([]))),
  http.get(`${API}/me/saved-playlists`, () => HttpResponse.json(page([]))),
  http.get(`${API}/search/suggestions`, () => HttpResponse.json([])),
);
useFakeHindi(['common', 'library']);

afterEach(() => {
  clearSession();
  vi.restoreAllMocks();
});

describe('the app shell in another language', () => {
  it('WEB-I18N-SHELL-001 the sidebar nav, library links and connection strip read in the app language', () => {
    renderWithProviders(<Sidebar />);
    const nav = screen.getByRole('navigation', { name: '«Main»' });
    expect(within(nav).getByText('«Home»')).toBeInTheDocument();
    expect(within(nav).getByText('«Search»')).toBeInTheDocument();
    expect(screen.getByText('«Liked Songs»')).toBeInTheDocument();
    expect(screen.getByText('«Downloads»')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '«New playlist»' })).toBeInTheDocument();
    expect(screen.getByText('«ONLINE · GUEST»')).toBeInTheDocument();
  });

  it("WEB-I18N-SHELL-002 a playlist's kind is translated, not the raw server value", async () => {
    setSession('a', 'r', testUser);
    server.use(
      http.get(`${API}/me/playlists`, () =>
        HttpResponse.json(
          page([
            makePlaylist({ id: 'sonare:1', name: 'Gym', kind: 'synced', trackCount: 12 }),
            makePlaylist({ name: 'Car', kind: 'online', trackCount: null }),
          ]),
        ),
      ),
    );
    renderWithProviders(<Sidebar />);
    expect(await screen.findByText('««Synced» · 12»')).toBeInTheDocument();
    expect(screen.getByText('«Online»')).toBeInTheDocument();
  });

  it('WEB-I18N-SHELL-003 the top bar and the phone tab bar read in the app language', () => {
    renderWithProviders(
      <>
        <Topbar />
        <MobileTabBar />
      </>,
    );
    expect(screen.getByRole('button', { name: '«Sign in»' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: '«Main»' });
    expect(within(tabs).getByText('«Home»')).toBeInTheDocument();
    expect(within(tabs).getByText('«Library»')).toBeInTheDocument();
  });

  it('WEB-I18N-SHELL-004 the offline banner reads in the app language', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderWithProviders(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/home" element={<span>Home page</span>} />
        </Route>
      </Routes>,
      { route: '/home' },
    );
    const banner = screen.getByTestId('connection-banner');
    expect(banner).toHaveTextContent("«You're offline»");
    expect(banner).toHaveTextContent('«Songs, search and lyrics need internet. Sonare carries on when you reconnect.»');
  });

  it('WEB-I18N-SHELL-005 changing the language redraws the shell at once', async () => {
    renderWithProviders(<MobileTabBar />);
    expect(screen.getByText('«Search»')).toBeInTheDocument();
    await act(() => i18n.changeLanguage('en'));
    expect(screen.getByText('Search')).toBeInTheDocument();
    expect(screen.queryByText('«Search»')).not.toBeInTheDocument();
  });

  it('WEB-I18N-SHELL-006 English counts pick one or other from the base key, with grouped digits', () => {
    const en = i18n.getFixedT('en');
    expect(en('common:count.songs', { count: 1 })).toBe('1 song');
    expect(en('common:count.songs', { count: 2 })).toBe('2 songs');
    expect(en('common:count.songs', { count: 1200 })).toBe('1,200 songs');
  });
});
