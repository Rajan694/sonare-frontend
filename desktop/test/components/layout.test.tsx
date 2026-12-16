import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import BottomPlayer from '../../src/components/layout/BottomPlayer';
import MiniPlayer from '../../src/components/layout/MiniPlayer';
import MobileTabBar from '../../src/components/layout/MobileTabBar';
import IconRail from '../../src/components/layout/IconRail';
import SearchField from '../../src/components/layout/SearchField';
import Sidebar from '../../src/components/layout/Sidebar';
import QueuePanel from '../../src/components/layout/QueuePanel';
import Topbar from '../../src/components/layout/Topbar';
import AppShell from '../../src/components/layout/AppShell';
import { usePlayerShortcuts } from '../../src/components/layout/usePlayerShortcuts';
import { useToasts } from '../../src/store/toasts';
import i18n from '../../src/i18n';
import { bindAccountGateNavigator } from '../../src/api/accountGate';
import { clearSession, setSession } from '../../src/api/auth';
import { requestSync } from '../../src/api/sync';
import * as player from '../../src/audio/player';
import { makePlayer, makeStore, renderWithProviders } from '../helpers/render';
import { API, apiError, http, HttpResponse, server, useMockServer } from '../helpers/server';
import { makePlaylist, makeSavedPlaylist, makeTrack, page, testUser } from '../helpers/fixtures';
import { answerPrompt, answerConfirm, dialogGone, submitPrompt } from '../helpers/dialogs';

// Downloads are the window's (CAPS.downloads); these tests drive its download controls.
const caps = vi.hoisted(() => ({ downloads: true }));
vi.mock('../../src/lib/caps', async (importOriginal) =>
  (await import('../helpers/caps')).capsWith(await importOriginal(), caps),
);
const dl = vi.hoisted(() => ({ active: 0 }));
vi.mock('../../src/storage/downloads', () => ({
  downloads: { enqueue: vi.fn(), pause: vi.fn(), resume: vi.fn(), remove: vi.fn(), removeMany: vi.fn() },
  useDownloads: () => ({ ready: true, items: [], byId: new Map(), activeCount: dl.active }),
  useDownload: () => undefined,
  downloadProgress: () => null,
}));
vi.mock('../../src/audio/player', () => ({
  retry: vi.fn(async () => {}),
  toggle: vi.fn(),
  seek: vi.fn(),
  setVolume: vi.fn(),
  getVolume: vi.fn(() => 0.5),
  getStatus: vi.fn(() => ({ positionMs: 60_000 })),
}));

useMockServer(
  http.get(`${API}/tracks/:id/peaks`, () => HttpResponse.json({ peaks: [0.5, 1] })),
  http.get(`${API}/me/playlists`, () => HttpResponse.json(page([]))),
  http.get(`${API}/me/saved-playlists`, () => HttpResponse.json(page([]))),
  http.get(`${API}/search/suggestions`, () => HttpResponse.json([])),
);

const song = makeTrack({ id: 'yt:np', title: 'Nude', artist: 'Radiohead', durationMs: 200_000 });
const queue = [
  makeTrack({ id: 'yt:q0', title: 'Before' }),
  song,
  makeTrack({ id: 'yt:q2', title: 'Next One', durationMs: 90_000 }),
  makeTrack({ id: 'yt:q3', title: 'Last One' }),
];

const ToastProbe = () => {
  return (
    <ul aria-label="toasts">
      {useToasts().map((t) => (
        <li key={t.id}>{t.title}</li>
      ))}
    </ul>
  );
};

const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });

beforeEach(() => {
  dl.active = 0;
  setWidth(1280);
});
afterEach(() => {
  clearSession();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('bottom player', () => {
  it('WEB-LAYOUT-001 takes no space until a song is chosen, then shows it with play/pause', async () => {
    const { container } = renderWithProviders(<BottomPlayer />);
    expect(container.querySelector('footer')).toBeNull();
    const p = makePlayer({ queue: [song], index: 0 });
    const { user, rerender } = renderWithProviders(<BottomPlayer />, { player: p });
    const bar = screen.getByRole('contentinfo');
    expect(within(bar).getByText('Nude')).toBeInTheDocument();
    expect(within(bar).getByText('Radiohead')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Play' }));
    expect(p.togglePlay).toHaveBeenCalled();
    void rerender;
  });

  it('WEB-LAYOUT-002 play is disabled while loading and reads "Pause" while playing', () => {
    renderWithProviders(<BottomPlayer />, { player: makePlayer({ queue: [song], index: 0, isLoading: true }) });
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled();
    renderWithProviders(<BottomPlayer />, { player: makePlayer({ queue: [song], index: 0, isPlaying: true }) });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeEnabled();
  });

  it('WEB-LAYOUT-003 transport buttons drive the queue and show shuffle / repeat state', async () => {
    const p = makePlayer({ queue: [song], index: 0, state: { shuffle: true, repeat: 'one' } as never });
    const { user } = renderWithProviders(<BottomPlayer />, { player: p });
    await user.click(screen.getByRole('button', { name: 'Previous track' }));
    await user.click(screen.getByRole('button', { name: 'Next track' }));
    await user.click(screen.getByRole('button', { name: 'Shuffle on' }));
    await user.click(screen.getByRole('button', { name: 'Repeat one' }));
    expect(p.previous).toHaveBeenCalled();
    expect(p.next).toHaveBeenCalled();
    expect(p.toggleShuffle).toHaveBeenCalled();
    expect(p.cycleRepeat).toHaveBeenCalled();
  });

  it('WEB-LAYOUT-004 shows position and duration, and seeks from the waveform', () => {
    const p = makePlayer({ queue: [song], index: 0, positionMs: 90_000, durationMs: 200_000 });
    renderWithProviders(<BottomPlayer />, { player: p });
    expect(screen.getByText('1:30')).toBeInTheDocument();
    expect(screen.getByText('3:20')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Seek' }), { key: 'ArrowRight' });
    expect(vi.mocked(p.seekRatio).mock.calls[0][0]).toBeCloseTo(0.5);
  });

  it('WEB-LAYOUT-005 a playback error replaces the artist line and offers a retry', async () => {
    const { user } = renderWithProviders(<BottomPlayer />, {
      player: makePlayer({ queue: [song], index: 0, playbackError: 'Playback failed' }),
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Playback failed');
    expect(screen.queryByText('Radiohead')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry playback' }));
    expect(player.retry).toHaveBeenCalled();
  });

  it('WEB-LAYOUT-006 mute, unmute and the volume slider', async () => {
    const p = makePlayer({ queue: [song], index: 0, volume: 0.4 });
    const { user } = renderWithProviders(<BottomPlayer />, { player: p });
    await user.click(screen.getByRole('button', { name: 'Mute' }));
    expect(p.toggleMute).toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Volume' }), { key: 'ArrowUp' });
    expect(p.setVolume).toHaveBeenCalledWith(0.41);
    renderWithProviders(<BottomPlayer />, { player: makePlayer({ queue: [song], index: 0, volume: 0 }) });
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument();
  });

  it('WEB-LAYOUT-007 opens the queue panel and links to lyrics, equalizer and the full-screen player', async () => {
    const store = makeStore();
    const { user } = renderWithProviders(<BottomPlayer />, { player: makePlayer({ queue: [song], index: 0 }), store });
    await user.click(screen.getByRole('button', { name: 'Queue' }));
    expect(store.getState().ui.queueOpen).toBe(true);
    expect(screen.getByRole('link', { name: 'Lyrics' })).toHaveAttribute('href', '/lyrics');
    expect(screen.getByRole('link', { name: 'Equalizer' })).toHaveAttribute('href', '/equalizer');
    expect(screen.getByRole('link', { name: 'Full screen player' })).toHaveAttribute('href', '/now-playing');
    expect(screen.getByRole('link', { name: 'Open now playing' })).toHaveAttribute('href', '/now-playing');
  });

  it('WEB-LAYOUT-036 "Add to playlist" opens the playlist picker for the playing song', async () => {
    setSession('a', 'r', testUser);
    server.use(http.get(`${API}/me/playlists`, () => HttpResponse.json(page([makePlaylist({ name: 'Focus' })]))));
    const { user } = renderWithProviders(<BottomPlayer />, { player: makePlayer({ queue: [song], index: 0 }) });
    await user.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Add to playlist' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add to playlist' });
    expect(dialog).toHaveTextContent('Nude');
    expect(await within(dialog).findByRole('button', { name: /Focus/ })).toBeInTheDocument();
  });

  it('WEB-LAYOUT-037 a guest pressing "Add to playlist" is asked to create an account first', async () => {
    const navigate = vi.fn();
    bindAccountGateNavigator(navigate);
    const { user } = renderWithProviders(<BottomPlayer />, { player: makePlayer({ queue: [song], index: 0 }) });
    await user.click(screen.getByRole('button', { name: 'Add to playlist' }));
    // A guest is asked first, over the page; "Create account" goes on to sign-up.
    expect(await answerConfirm(user, true)).toBe('Create a free account');
    expect(navigate).toHaveBeenCalledWith('/signin', {
      state: { reason: 'Create a free account to make playlists.', mode: 'signup' },
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('mini player and navigation bars', () => {
  it('WEB-LAYOUT-008 the mini player opens now-playing from its body, but not from its buttons', async () => {
    const p = makePlayer({ queue: [song], index: 0, positionMs: 50_000, durationMs: 200_000 });
    const { user, location, container } = renderWithProviders(<MiniPlayer />, { player: p, route: '/home' });
    expect((container.querySelector('.h-full.transition-all') as HTMLElement).style.width).toBe('25%');
    await user.click(screen.getByRole('button', { name: 'Next track' }));
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(p.next).toHaveBeenCalled();
    expect(p.togglePlay).toHaveBeenCalled();
    expect(location()).toBe('/home');
    await user.click(screen.getByText('Nude'));
    expect(location()).toBe('/now-playing');
  });

  it('WEB-LAYOUT-009 the phone tab bar and tablet rail use one order and names, and highlight the section you are in', () => {
    renderWithProviders(
      <>
        <MobileTabBar />
        <IconRail />
      </>,
      { route: '/playlist/sonare:1' },
    );
    // Both are labelled "Main" navigation; the phone tab bar is rendered first here.
    const [tabs, rail] = screen.getAllByRole('navigation', { name: 'Main' });
    const names = (nav: HTMLElement) =>
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent);
    // The same sections, in the same order, under the same names (no "Lists").
    expect(names(tabs)).toEqual(['Home', 'Search', 'Library', 'Playlists']);
    expect(names(rail)).toEqual(['Home', 'Search', 'Library', 'Playlists']);
    expect(within(tabs).getByRole('link', { name: 'Playlists' })).toHaveClass('text-acc');
    expect(within(tabs).getByRole('link', { name: 'Home' })).not.toHaveClass('text-acc');
    expect(within(rail).getByRole('link', { name: 'Playlists' })).toHaveClass('text-acc');
    // Settings is behind the profile button on every layout, not in the rail.
    expect(within(rail).queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
  });

  it('WEB-P2-027 nav links carry aria-current="page" on the open page, and the open playlist row highlights', async () => {
    setSession('a', 'r', testUser);
    server.use(
      http.get(`${API}/me/playlists`, () =>
        HttpResponse.json(page([makePlaylist({ id: 'sonare:gym', name: 'Gym', kind: 'synced' })])),
      ),
      http.get(`${API}/me/saved-playlists`, () => HttpResponse.json(page([]))),
    );
    renderWithProviders(
      <>
        <Sidebar />
        <MobileTabBar />
        <IconRail />
      </>,
      { route: '/playlist/sonare:gym' },
    );
    // Three "Main" navs render here: the sidebar's (Home/Search only — its Playlists link sits by
    // the playlist list), the phone tab bar's and the tablet rail's.
    const navs = screen.getAllByRole('navigation', { name: 'Main' });
    expect(navs).toHaveLength(3);
    for (const nav of navs) {
      expect(within(nav).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    }
    const [sidebarNav, tabs, rail] = navs;
    expect(within(tabs).getByRole('link', { name: 'Playlists' })).toHaveAttribute('aria-current', 'page');
    expect(within(rail).getByRole('link', { name: 'Playlists' })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebarNav).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    // The open playlist's own row is current too — and only that row.
    const gym = await screen.findByRole('link', { name: /Gym/ });
    expect(gym).toHaveAttribute('aria-current', 'page');
    expect(gym).toHaveClass('on');
  });
});

describe('search field', () => {
  it('WEB-LAYOUT-010 typing stores the query and jumps to the search page; clearing empties it', async () => {
    const store = makeStore();
    const { user, location } = renderWithProviders(<SearchField />, { route: '/library', store });
    await user.type(screen.getByRole('combobox', { name: 'Search' }), 'blur');
    expect(store.getState().search.query).toBe('blur');
    expect(location()).toBe('/search');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(store.getState().search.query).toBe('');
    expect(screen.getByRole('combobox', { name: 'Search' })).toHaveFocus();
  });

  it('WEB-LAYOUT-011 spaces alone do not leave the page; Enter does', async () => {
    const { user, location } = renderWithProviders(<SearchField />, { route: '/home' });
    const box = screen.getByRole('combobox', { name: 'Search' });
    await user.type(box, '  ');
    expect(location()).toBe('/home');
    await user.type(box, '{Enter}');
    expect(location()).toBe('/search');
  });

  it('WEB-LAYOUT-012 "/" and Ctrl+K focus the search, but not while typing elsewhere', async () => {
    const { user } = renderWithProviders(
      <>
        <input aria-label="Other" />
        <SearchField />
      </>,
    );
    const box = screen.getByRole('combobox', { name: 'Search' });
    await user.keyboard('/');
    expect(box).toHaveFocus();
    await user.click(screen.getByRole('textbox', { name: 'Other' }));
    await user.keyboard('/');
    expect(screen.getByRole('textbox', { name: 'Other' })).toHaveValue('/');
    await user.keyboard('{Control>}k{/Control}');
    expect(box).toHaveFocus();
  });

  it('WEB-LAYOUT-039 suggestions show once typing pauses; arrows and Enter or a click pick one', async () => {
    const asked: string[] = [];
    server.use(
      http.get(`${API}/search/suggestions`, ({ request }) => {
        const q = new URL(request.url).searchParams.get('q') ?? '';
        asked.push(q);
        return HttpResponse.json([`${q} songs`, `${q} live`]);
      }),
    );
    const store = makeStore();
    const { user, location } = renderWithProviders(<SearchField />, { route: '/home', store });
    const box = screen.getByRole('combobox', { name: 'Search' });
    await user.type(box, 'blur');
    expect(await screen.findByRole('option', { name: 'blur songs' })).toBeInTheDocument();
    expect(asked).toEqual(['blur']);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('option', { name: 'blur live' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(store.getState().search.query).toBe('blur live');
    expect(location()).toBe('/search');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.type(box, ' 2');
    await user.click(await screen.findByRole('option', { name: 'blur live 2 songs' }));
    expect(store.getState().search.query).toBe('blur live 2 songs');
    expect(box).toHaveFocus();
    await user.keyboard('x{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('sidebar', () => {
  it('WEB-LAYOUT-043 with no network the status says "No internet" and a banner says what still works', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderWithProviders(<Sidebar />, { route: '/home' });
    expect(screen.getByText('NO INTERNET · GUEST')).toBeInTheDocument();
    expect(screen.getByText('Songs need internet to play')).toBeInTheDocument();
    expect(screen.queryByText('ONLINE · GUEST')).not.toBeInTheDocument();
    // The connection comes back: the status follows at once.
    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByText('ONLINE · GUEST')).toBeInTheDocument();
  });

  it('WEB-LAYOUT-045 the sidebar orders its sections Home, Search, Library, Playlists', () => {
    renderWithProviders(<Sidebar />, { route: '/playlists' });
    const links = screen.getAllByRole('link').map((a) => a.textContent?.trim() ?? '');
    const at = (name: string) => links.findIndex((t) => t.startsWith(name));
    expect(at('Home')).toBeLessThan(at('Search'));
    expect(at('Search')).toBeLessThan(at('Songs'));
    expect(at('Downloads')).toBeLessThan(at('Playlists'));
    expect(screen.getByRole('link', { name: 'Playlists' })).toHaveClass('on');
  });

  it('WEB-LAYOUT-044 the offline banner shows over every screen until the connection returns', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderWithProviders(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/home" element={<span>Home page</span>} />
        </Route>
      </Routes>,
      { route: '/home' },
    );
    const banner = screen.getByTestId('connection-banner');
    expect(banner).toHaveTextContent("You're offline");
    expect(banner).toHaveTextContent('Songs, search and lyrics need internet');
    expect(screen.getByRole('main')).toContainElement(banner);
    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByTestId('connection-banner')).not.toBeInTheDocument();
  });

  it('WEB-LAYOUT-013 a guest gets no extra sign-in prompts in the sidebar, and "New playlist" asks for an account', async () => {
    const navigate = vi.fn();
    bindAccountGateNavigator(navigate);
    const { user } = renderWithProviders(<Sidebar />, { route: '/home' });
    // Home's guest banner and the header button are the sign-in prompts; the sidebar adds none.
    expect(screen.queryByText('Sign in to make playlists')).not.toBeInTheDocument();
    expect(screen.queryByText('Sign in to sync')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /sign in/i })).not.toBeInTheDocument();
    expect(screen.getByText('ONLINE · GUEST')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveClass('on');
    expect(screen.getByRole('link', { name: 'Songs' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Albums' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Artists' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Folders' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New playlist' }));
    // A guest is asked first, over the page; "Create account" goes on to sign-up.
    // (Guest sees only the header +, signed-in sees the empty-state button too.)
    expect(await answerConfirm(user, true)).toBe('Create a free account');
    expect(navigate).toHaveBeenCalledWith('/signin', expect.anything());
  });

  it("WEB-LAYOUT-014 lists the signed-in user's playlists with kind and size", async () => {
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
    expect(await screen.findByRole('link', { name: /Gym/ })).toHaveAttribute('href', '/playlist/sonare:1');
    expect(screen.getByText('Synced · 12')).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
    expect(screen.getByText('ONLINE · SYNCED')).toBeInTheDocument();
  });

  it('WEB-LAYOUT-015 with no playlists yet it says so', async () => {
    setSession('a', 'r', testUser);
    renderWithProviders(<Sidebar />);
    expect(await screen.findByText('No playlists created')).toBeInTheDocument();
  });

  it('WEB-P2-030 with no playlists the sidebar empty state offers New playlist', async () => {
    setSession('a', 'r', testUser);
    const { user } = renderWithProviders(<Sidebar />);
    expect(await screen.findByText('Saved and created playlists will appear here.')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'New playlist' })[1]);
    expect(await screen.findByRole('dialog', { name: 'New playlist' })).toBeInTheDocument();
  });

  it('WEB-LAYOUT-016 creating a playlist names it and opens it; a failure stays in the dialog to fix or try again', async () => {
    setSession('a', 'r', testUser);
    let body: unknown;
    let posts = 0;
    server.use(
      http.post(`${API}/me/playlists`, async ({ request }) => {
        posts++;
        body = await request.json();
        return HttpResponse.json(makePlaylist({ id: 'sonare:new' }));
      }),
    );
    const { user, location } = renderWithProviders(
      <>
        <Sidebar />
        <ToastProbe />
      </>,
    );
    // The app's own dialog asks for the name; the native prompt froze playback.
    await user.click(screen.getAllByRole('button', { name: 'New playlist' })[0]);
    expect(await screen.findByRole('dialog', { name: 'New playlist' })).toBeInTheDocument();
    await answerPrompt(user, '  Focus  ');
    await waitFor(() => expect(location()).toBe('/playlist/sonare:new'));
    expect(body).toEqual({ name: 'Focus', kind: 'synced' });

    // A failed create keeps the dialog open with the error and the name.
    server.use(http.post(`${API}/me/playlists`, () => apiError(500, 'X', 'Database down')));
    await user.click(screen.getAllByRole('button', { name: 'New playlist' })[0]);
    const failed = await submitPrompt(user, 'Again');
    expect(await within(failed).findByRole('alert')).toHaveTextContent('Database down');
    expect(within(failed).getByRole('textbox')).toHaveValue('Again');
    expect(within(failed).getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    // Editing the name clears the error; trying again from the same dialog creates it.
    await user.type(within(failed).getByRole('textbox'), '!');
    expect(within(failed).queryByRole('alert')).not.toBeInTheDocument();
    server.use(http.post(`${API}/me/playlists`, () => HttpResponse.json(makePlaylist({ id: 'sonare:again' }))));
    await user.keyboard('{Enter}');
    await dialogGone();
    expect(location()).toBe('/playlist/sonare:again');

    // A blank name can't be submitted; cancelling creates nothing.
    await user.click(screen.getAllByRole('button', { name: 'New playlist' })[0]);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), '   ');
    expect(within(dialog).getByRole('button', { name: 'Create' })).toBeDisabled();
    await answerPrompt(user, '');
    expect(posts).toBe(1);
  });

  it('WEB-LAYOUT-041 lists saved YouTube playlists after user playlists with cloud badge and owner', async () => {
    setSession('a', 'r', testUser);
    server.use(
      http.get(`${API}/me/playlists`, () =>
        HttpResponse.json(page([makePlaylist({ id: 'sonare:1', name: 'Own Gym', kind: 'synced', trackCount: 5 })])),
      ),
      http.get(`${API}/me/saved-playlists`, () =>
        HttpResponse.json(
          page([
            makeSavedPlaylist({
              id: 'yt:PLabc',
              name: 'Saved Lofi',
              owner: 'ChilledCow',
              trackCount: 40,
            }),
          ]),
        ),
      ),
    );
    renderWithProviders(<Sidebar />);
    expect(await screen.findByRole('link', { name: /Own Gym/ })).toHaveAttribute('href', '/playlist/sonare:1');
    const savedLink = await screen.findByRole('link', { name: /Saved Lofi/ });
    expect(savedLink).toHaveAttribute('href', '/playlist/yt:PLabc');
    expect(within(savedLink).getByText('ChilledCow · 40')).toBeInTheDocument();
    expect(within(savedLink).getByTitle('Saved online playlist')).toBeInTheDocument();
  });

  it('WEB-LAYOUT-017 collapses to an icon rail with tooltips, and counts running downloads', async () => {
    dl.active = 2;
    const store = makeStore();
    const { user } = renderWithProviders(<Sidebar />, { store });
    expect(screen.getByLabelText('2 downloading')).toHaveTextContent('2');
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(store.getState().ui.sidebarCollapsed).toBe(true);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: 'Playlists' })).toHaveAttribute('data-tip-side', 'right');
    expect(screen.getByRole('link', { name: 'Most played' })).toHaveAttribute('href', '/library?view=most-played');
    expect(screen.queryByText('Sign in to make playlists')).not.toBeInTheDocument();
  });

  it('WEB-LAYOUT-018 shows how many plays are waiting to sync', async () => {
    setSession('a', 'r', testUser);
    localStorage.setItem(
      'sonare_pending_plays',
      JSON.stringify(
        [1, 2].map((at) => ({ trackRef: { kind: 'server', id: 'x' }, at, ms: 40_000, userId: testUser.id })),
      ),
    );
    renderWithProviders(<Sidebar />);
    act(() => requestSync());
    expect(await screen.findByText('2 plays waiting to sync')).toBeInTheDocument();
    expect(screen.getByText('ONLINE · SYNC PENDING')).toBeInTheDocument();
  });
});

describe('queue panel', () => {
  const panel = (over: Parameters<typeof makePlayer>[0] = {}, opts: { onClose?: () => void; sheet?: boolean } = {}) => {
    const p = makePlayer({ queue, index: 1, positionMs: 10_000, durationMs: 200_000, ...over });
    const onClose = opts.onClose ?? vi.fn();
    const utils = renderWithProviders(
      <>
        <QueuePanel onClose={onClose} isMobileSheet={opts.sheet} />
        <ToastProbe />
      </>,
      { player: p },
    );
    return { ...utils, p, onClose };
  };

  it('WEB-LAYOUT-019 summarises the queue, shows the current song, played songs and what comes next', () => {
    panel();
    expect(screen.getByText('4 songs')).toBeInTheDocument();
    expect(screen.getByText('ONLINE')).toBeInTheDocument();
    expect(screen.getByText('-3:10')).toBeInTheDocument();
    expect(screen.getByText('Next One')).toBeInTheDocument();
    expect(screen.getByText('Last One')).toBeInTheDocument();
    expect(screen.getByText('Played')).toBeInTheDocument();
    expect(screen.getByText('Before')).toBeInTheDocument();
  });

  it('WEB-LAYOUT-040 upcoming list keeps a minimum usable height and content scrolls', () => {
    panel();
    const list = screen.getByText('Next One').closest('.overflow-y-auto');
    expect(list).toHaveClass('min-h-[240px]');
    const content = list?.parentElement;
    expect(content).toHaveClass('overflow-y-auto');
  });

  it('WEB-LAYOUT-020 clicking an upcoming song plays it; its X removes it without playing', async () => {
    const { user, p } = panel();
    await user.click(screen.getByText('Last One'));
    expect(p.playAt).toHaveBeenCalledWith(3);
    await user.click(screen.getAllByRole('button', { name: 'Remove from queue' })[0]);
    expect(p.removeFromQueue).toHaveBeenCalledWith(2);
    expect(p.playAt).toHaveBeenCalledTimes(1);
  });

  it('WEB-LAYOUT-021 dragging a row onto another moves it', () => {
    const { p } = panel();
    const handles = screen.getAllByRole('button', { name: /^Reorder / });
    const list = screen.getByText('Next One').closest('[data-queue-row]')!.parentElement!;
    // Rows are measured from the first row's box; jsdom boxes are all zero, so stub them.
    const rows = list.querySelectorAll('[data-queue-row]');
    rows.forEach((row, i) => {
      vi.spyOn(row as HTMLElement, 'getBoundingClientRect').mockReturnValue({
        top: i * 50,
        height: 48,
        width: 300,
        bottom: i * 50 + 48,
        left: 0,
        right: 300,
        x: 0,
        y: i * 50,
        toJSON: () => ({}),
      } as DOMRect);
    });
    fireEvent.pointerDown(handles[1], { pointerId: 1, clientY: 10, button: 0 });
    fireEvent.pointerMove(handles[1], { pointerId: 1, clientY: 75 });
    fireEvent.pointerUp(handles[1], { pointerId: 1, clientY: 10 });
    expect(p.moveInQueue).toHaveBeenCalledWith(3, 2);
  });

  it('WEB-P2-008 Alt+Arrow keys on a focused upcoming row reorder it in the queue', async () => {
    const { user, p } = panel();
    const row = screen.getByRole('button', { name: /Next One by/ });
    row.focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(p.moveInQueue).toHaveBeenCalledWith(2, 3);
    // Focus follows the song to its new slot (the mock player does not move songs, so that
    // slot still holds the next row), so repeated presses keep walking the same song.
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('[data-queue-play="3"]')));
    expect(document.activeElement).not.toBe(row);
  });

  it('WEB-P2-009 upcoming and played rows are buttons that play their song', async () => {
    const { user, p } = panel();
    await user.click(screen.getByRole('button', { name: /Next One by/ }));
    expect(p.playAt).toHaveBeenCalledWith(2);
    await user.click(screen.getByRole('button', { name: /Before by/ }));
    expect(p.playAt).toHaveBeenCalledWith(0);
  });

  it('WEB-P2-010 the mini player body is a link to now-playing; its buttons do not navigate', async () => {
    const p = makePlayer({ queue: [song], index: 0 });
    const { user, location } = renderWithProviders(<MiniPlayer />, { player: p, route: '/home' });
    const link = screen.getByRole('link', { name: 'Open now playing' });
    await user.click(screen.getByRole('button', { name: 'Next track' }));
    expect(location()).toBe('/home');
    await user.click(link);
    expect(location()).toBe('/now-playing');
  });

  it('WEB-LAYOUT-022 Clear drops upcoming songs; with none left it says so', async () => {
    const { user, p } = panel();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(p.clearUpcoming).toHaveBeenCalled();
    panel({ index: 3 });
    expect(screen.getByText('No upcoming songs in queue')).toBeInTheDocument();
  });

  it('WEB-P2-029 an empty queue shows the empty state and Browse goes home', async () => {
    const { user, onClose, location } = panel({ queue: [], index: 0 });
    expect(screen.getByText('Queue is empty')).toBeInTheDocument();
    expect(screen.getByText('Play a song and it will show up here with what comes next.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Browse music' }));
    expect(onClose).toHaveBeenCalled();
    expect(location()).toBe('/home');
  });

  it('WEB-LAYOUT-023 saves the queue as the next "Queue N" playlist and opens it', async () => {
    setSession('a', 'r', testUser);
    let added: unknown;
    let created: unknown;
    server.use(
      http.get(`${API}/me/playlists`, () =>
        HttpResponse.json({
          items: [makePlaylist({ name: 'Queue 2' }), makePlaylist({ name: 'Road trip' })],
          meta: { total: 2 },
        }),
      ),
      http.post(`${API}/me/playlists`, async ({ request }) => {
        created = await request.json();
        return HttpResponse.json(makePlaylist({ id: 'sonare:sun', name: 'Queue 3' }));
      }),
      http.post(`${API}/me/playlists/:id/tracks`, async ({ request }) => {
        added = await request.json();
        return HttpResponse.json({ ok: true });
      }),
    );
    const { user, onClose, location } = panel();
    await user.click(screen.getByRole('button', { name: 'Save as playlist' }));
    // No name to type: it's one past the highest "Queue N" there is.
    await waitFor(() => expect(location()).toBe('/playlist/sonare:sun'));
    expect(created).toMatchObject({ name: 'Queue 3' });
    expect(added).toMatchObject({ trackIds: queue.map((t) => t.id) });
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByText('Playlist saved')).toBeInTheDocument();
  });

  it('WEB-LAYOUT-046 in Hindi the saved queue is named "क़तार N"; English "Queue N" names are not counted', async () => {
    setSession('a', 'r', testUser);
    let created: unknown;
    server.use(
      http.get(`${API}/me/playlists`, () =>
        HttpResponse.json({
          items: [makePlaylist({ name: 'Queue 6' }), makePlaylist({ name: 'क़तार 2' })],
          meta: { total: 2 },
        }),
      ),
      http.post(`${API}/me/playlists`, async ({ request }) => {
        created = await request.json();
        return HttpResponse.json(makePlaylist({ id: 'sonare:hi', name: 'क़तार 3' }));
      }),
      http.post(`${API}/me/playlists/:id/tracks`, () => HttpResponse.json({ ok: true })),
    );
    await act(() => i18n.changeLanguage('hi'));
    try {
      const { user, location } = panel();
      await user.click(screen.getByRole('button', { name: 'प्लेलिस्ट के रूप में सेव करें' }));
      await waitFor(() => expect(location()).toBe('/playlist/sonare:hi'));
      expect(created).toMatchObject({ name: 'क़तार 3' });
    } finally {
      await act(() => i18n.changeLanguage('en'));
    }
  });

  it('WEB-LAYOUT-024 a guest is asked to sign in first; an empty queue cannot be saved', async () => {
    const navigate = vi.fn();
    bindAccountGateNavigator(navigate);
    const { user } = panel();
    await user.click(screen.getByRole('button', { name: 'Save as playlist' }));
    // A guest is asked first, over the page; "Create account" goes on to sign-up.
    expect(await answerConfirm(user, true)).toBe('Create a free account');
    expect(navigate).toHaveBeenCalledWith('/signin', expect.anything());
    panel({ queue: [], index: 0 });
    expect(screen.getAllByRole('button', { name: 'Save as playlist' })[1]).toBeDisabled();
  });

  it('WEB-LAYOUT-025 the phone sheet has its own play button and a close button', async () => {
    const { user, p, onClose } = panel({ isPlaying: true }, { sheet: true });
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    await user.click(screen.getByRole('button', { name: 'Close queue' }));
    expect(p.togglePlay).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe('player keyboard shortcuts', () => {
  const Harness = () => {
    usePlayerShortcuts();
    return (
      <>
        <button>Some button</button>
        <input aria-label="Notes" />
        <span role="slider" tabIndex={0} aria-label="Fader" />
        <div role="menu">
          <button role="menuitem">Play next</button>
        </div>
      </>
    );
  };
  const setup = (p = makePlayer({ queue: [song], index: 0, positionMs: 60_000 })) => ({
    ...renderWithProviders(<Harness />, { player: p }),
    p,
  });

  it('WEB-LAYOUT-026 Space plays or pauses from anywhere, but not while typing', async () => {
    const { user, p } = setup();
    await user.keyboard(' ');
    expect(p.togglePlay).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('textbox', { name: 'Notes' }));
    await user.keyboard(' ');
    expect(p.togglePlay).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(' ');
  });

  it('WEB-LAYOUT-027 a clicked button does not swallow Space; a Tab-focused one keeps it', async () => {
    const { user, p } = setup();
    await user.click(screen.getByRole('button', { name: 'Some button' }));
    await user.keyboard(' ');
    expect(p.togglePlay).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Some button' })).not.toHaveFocus();
    await user.click(document.body);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Some button' })).toHaveFocus();
    await user.keyboard(' ');
    expect(p.togglePlay).toHaveBeenCalledTimes(1);
  });

  it('WEB-LAYOUT-028 arrows seek 10 seconds; a quick double press changes song', async () => {
    const { p } = setup();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(p.seek).toHaveBeenLastCalledWith(70_000);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(p.next).toHaveBeenCalledTimes(1);
    vi.spyOn(performance, 'now').mockReturnValue(1e9);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(p.seek).toHaveBeenLastCalledWith(50_000);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(p.skipToPrevious).toHaveBeenCalledTimes(1);
    // Holding the key repeats the seek, it never counts as a double press.
    fireEvent.keyDown(window, { key: 'ArrowRight', repeat: true });
    fireEvent.keyDown(window, { key: 'ArrowRight', repeat: true });
    expect(p.next).toHaveBeenCalledTimes(1);
  });

  it('WEB-LAYOUT-029 up and down change the volume by 5%; modified keys are left alone', () => {
    const { p } = setup();
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(vi.mocked(player.setVolume).mock.calls.map((c) => c[0])).toEqual([0.55, 0.45]);
    fireEvent.keyDown(window, { key: ' ', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'ArrowUp', shiftKey: true });
    expect(p.togglePlay).not.toHaveBeenCalled();
    expect(player.setVolume).toHaveBeenCalledTimes(2);
  });

  it('WEB-LAYOUT-047 an open menu keeps the arrows and Space even when it was opened with the mouse', async () => {
    const { user, p } = setup();
    await user.click(screen.getByRole('button', { name: 'Some button' }));
    // A menu focuses its first item itself when it opens; that is not a Tab.
    act(() => screen.getByRole('menuitem', { name: 'Play next' }).focus());
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Play next' }), { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Play next' }), { key: ' ' });
    expect(player.setVolume).not.toHaveBeenCalled();
    expect(p.togglePlay).not.toHaveBeenCalled();
    expect(screen.getByRole('menuitem', { name: 'Play next' })).toHaveFocus();
  });

  it('WEB-LAYOUT-030 with nothing playing the arrows do not seek', () => {
    const { p } = setup(makePlayer());
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(p.seek).not.toHaveBeenCalled();
  });
});

describe('top bar', () => {
  it('WEB-LAYOUT-031 a guest sees Sign in; a signed-in user sees their initial; both reach settings', async () => {
    const { user, location, unmount } = renderWithProviders(<Topbar />, { route: '/home' });
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(location()).toBe('/signin');
    unmount();
    setSession('a', 'r', testUser);
    const signedIn = renderWithProviders(<Topbar />, { route: '/home' });
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    const profile = screen.getByRole('button', { name: 'Profile and settings' });
    expect(profile).toHaveTextContent('T');
    expect(profile).toHaveAttribute('data-tip', 'Test Listener · Profile and settings');
    await signedIn.user.click(profile);
    expect(signedIn.location()).toBe('/settings');
  });
});

describe('app shell', () => {
  const shell = (route: string, store = makeStore()) => {
    return renderWithProviders(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="*" element={<p>screen body</p>} />
        </Route>
      </Routes>,
      { route, store },
    );
  };

  it('WEB-LAYOUT-032 picks the desktop, tablet or phone shell by width, and drops chrome on now-playing', () => {
    const web = shell('/home');
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();
    expect(screen.getByText('screen body')).toBeInTheDocument();
    web.unmount();

    setWidth(900);
    const tablet = shell('/home');
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Playlists' }),
    ).toBeInTheDocument();
    // A guest reaches Settings from the profile button, as on the phone and desktop layouts.
    expect(screen.getByRole('button', { name: 'Profile and settings' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).not.toBeInTheDocument();
    tablet.unmount();

    setWidth(390);
    const phone = shell('/home');
    expect(phone.container.querySelector('[data-shell="phone"]')).not.toBeNull();
    expect(within(screen.getByRole('navigation')).getByRole('link', { name: 'Search' })).toBeInTheDocument();
    phone.unmount();

    setWidth(1280);
    shell('/now-playing');
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).not.toBeInTheDocument();
    expect(screen.getByText('screen body')).toBeInTheDocument();
  });

  it('WEB-LAYOUT-033 Ctrl+Q toggles the queue, Escape closes it, Ctrl+B collapses the sidebar', async () => {
    const store = makeStore();
    const { user } = shell('/home', store);
    await user.keyboard('{Control>}q{/Control}');
    expect(store.getState().ui.queueOpen).toBe(true);
    await user.keyboard('{Escape}');
    expect(store.getState().ui.queueOpen).toBe(false);
    await user.keyboard('{Control>}b{/Control}');
    expect(store.getState().ui.sidebarCollapsed).toBe(true);
  });

  it('WEB-LAYOUT-034 Escape leaves a full-screen page, going home when there is no history', async () => {
    const { user, location } = shell('/lyrics');
    await user.keyboard('{Escape}');
    expect(location()).toBe('/home');
  });

  it('WEB-LAYOUT-035 shows toasts and lets them be dismissed', async () => {
    const { showToast } = await import('../../src/store/toasts');
    const { user } = shell('/home');
    act(() => showToast({ title: 'Added to queue', description: 'Nude' }));
    const region = screen.getByRole('status');
    expect(within(region).getByText('Added to queue')).toBeInTheDocument();
    // Earlier tests' toasts may still be up: close this one specifically.
    const toast = within(region).getByText('Added to queue').closest('.shadow-e3') as HTMLElement;
    await user.click(within(toast).getByRole('button', { name: 'Close message' }));
    await waitFor(() => expect(within(region).queryByText('Added to queue')).not.toBeInTheDocument());
  });

  it('WEB-LAYOUT-042 a toast with a button runs it once and closes', async () => {
    const { showToast } = await import('../../src/store/toasts');
    const onClick = vi.fn();
    const { user } = shell('/home');
    act(() =>
      showToast({
        title: 'Playing Second',
        description: 'Your queue was replaced',
        action: { label: 'Undo', onClick },
      }),
    );
    const region = screen.getByRole('status');
    const toast = within(region).getByText('Playing Second').closest('.shadow-e3') as HTMLElement;
    await user.click(within(toast).getByRole('button', { name: 'Undo' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(within(region).queryByText('Playing Second')).not.toBeInTheDocument());
  });
});
