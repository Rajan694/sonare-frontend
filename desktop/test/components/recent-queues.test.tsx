import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import QueuePanel from '../../src/components/layout/QueuePanel';
import Sidebar from '../../src/components/layout/Sidebar';
import Library from '../../src/screens/Library';
import * as local from '../../src/storage/local';
import { clearSession, setSession } from '../../src/api/auth';
import * as recentApi from '../../src/api/recentQueues';
import { setRecentQueues } from '../../src/store/recentQueuesSlice';
import { openRecentQueues } from '../../src/store/uiSlice';
import type { DeviceQueue } from '../../../shared/player/recentQueues';
import { makePlayer, makeStore, renderWithProviders, type ProviderOptions } from '../helpers/render';
import { makeTrack, testUser } from '../helpers/fixtures';
import { API, http, HttpResponse, server, useMockServer } from '../helpers/server';

const h = vi.hoisted(() => ({ refresh: vi.fn(), kept: { items: [] as { nameState: string }[], removed: [] } }));
vi.mock('../../src/api/sync', () => ({
  refreshRecentQueues: h.refresh,
  requestQueueSync: vi.fn(),
  requestSync: vi.fn(),
  updateSyncStatus: vi.fn(),
  useSyncStatus: () => ({ syncing: false, pending: false }),
}));
vi.mock('../../src/storage/recentQueues', () => ({ getRecentQueues: () => h.kept, saveRecentQueues: vi.fn() }));

useMockServer();

const queue = (id: string, over: Partial<DeviceQueue> = {}): DeviceQueue => ({
  id,
  sourceKey: null,
  playingFrom: null,
  tracks: Array.from({ length: 3 }, (_, i) => makeTrack({ id: `yt:${id}${i}`, title: `${id} song ${i}` })),
  trackCount: 3,
  position: 1,
  positionMs: 42_000,
  shuffle: false,
  repeat: 'off',
  name: `Queue ${id}`,
  nameState: 'ai',
  lastPlayedAt: Date.now() - 3_600_000,
  ...over,
});

const open = (items: DeviceQueue[], over: ProviderOptions = {}) => {
  const store = makeStore();
  store.dispatch(setRecentQueues({ items, removed: [] }));
  store.dispatch(openRecentQueues());
  const onClose = vi.fn();
  return { onClose, ...renderWithProviders(<QueuePanel onClose={onClose} />, { store, ...over }) };
};
const names = () => screen.getAllByRole('button', { name: /^Play Queue/ }).map((b) => b.getAttribute('aria-label'));

beforeEach(() => {
  h.refresh.mockClear();
  h.kept.items = [];
  setSession('acc', 'ref', testUser);
});
afterEach(() => {
  act(() => clearSession());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Recent queues list', () => {
  it('WEB-RQUI-001 the clock button opens the list in the panel, and Back returns to the queue', async () => {
    const { user, store } = renderWithProviders(<QueuePanel onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Recent Queues' }));
    expect(screen.getByText('No recent queues yet')).toBeInTheDocument();
    expect(h.refresh).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(store.getState().ui.recentQueuesOpen).toBe(false);
    expect(screen.getByRole('button', { name: 'Recent Queues' })).toBeInTheDocument();
  });

  it('WEB-RQUI-002 a guest is asked to sign in instead', async () => {
    act(() => clearSession());
    const { user, store } = renderWithProviders(<QueuePanel onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Recent Queues' }));
    expect(store.getState().ui.recentQueuesOpen).toBe(false);
    expect(await screen.findByText(/Create a free account to keep your recent queues/)).toBeInTheDocument();
  });

  it('WEB-RQUI-003 shows the queue playing now, then the earlier ones without it', () => {
    const playing = queue('now', { name: 'Night drive' });
    const player = makePlayer({ queue: playing.tracks, index: 0 });
    player.state.recentId = 'now';
    open([playing, queue('a'), queue('b')], { player });
    expect(screen.getByText('Night drive')).toBeInTheDocument();
    expect(names()).toEqual(['Play Queue a', 'Play Queue b']);
    expect(screen.getAllByText('3 songs · 1 hour ago')).toHaveLength(2);
  });

  it('WEB-RQUI-004 a click plays the queue and goes back to the panel', async () => {
    const entry = queue('a');
    const { user, player, store } = open([entry]);
    await user.click(screen.getByRole('button', { name: 'Play Queue a' }));
    expect(player.playRecentQueue).toHaveBeenCalledWith(entry);
    expect(store.getState().ui.recentQueuesOpen).toBe(false);
  });

  it('WEB-RQUI-005 offline says how many songs are on the device; a queue with none cannot be played', () => {
    vi.spyOn(local, 'isAvailableOffline').mockImplementation((id) => id === 'yt:a0');
    open([queue('a'), queue('b')], { mode: 'offline' });
    expect(screen.getByText('1 of 3 on this device')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play Queue a' })).toBeEnabled();
    expect(screen.getByText('0 of 3 on this device')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play Queue b' })).toBeDisabled();
  });

  it('WEB-RQUI-006 Remove takes a queue out; the menu closes with Escape or a click outside', async () => {
    const forget = vi.spyOn(recentApi, 'forgetQueue').mockImplementation(() => {});
    const { user } = open([queue('a')]);
    const more = screen.getByRole('button', { name: 'More options for Queue a' });
    await user.click(more);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(more).toHaveFocus();
    await user.click(more);
    await user.click(screen.getByText('Recent Queues'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(more);
    await user.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(forget).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });

  it('WEB-RQUI-007 an online queue can be saved as a playlist under its name; a playlist cannot', async () => {
    let created: unknown;
    let added: unknown;
    server.use(
      http.get(`${API}/me/playlists`, () => HttpResponse.json({ items: [], nextCursor: null })),
      http.post(`${API}/me/playlists`, async ({ request }) => {
        created = await request.json();
        return HttpResponse.json({ id: 'sonare:new', name: 'Queue a' }, { status: 201 });
      }),
      http.post(`${API}/me/playlists/:id/tracks`, async ({ request }) => {
        added = await request.json();
        return HttpResponse.json({ ok: true });
      }),
    );
    const { user, location, onClose } = open([queue('a'), queue('p', { sourceKey: 'playlist:x', nameState: 'given' })]);
    await user.click(screen.getByRole('button', { name: 'More options for Queue p' }));
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'More options for Queue a' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as playlist' }));
    await waitFor(() => expect(location()).toBe('/playlist/sonare:new'));
    expect(created).toMatchObject({ name: 'Queue a' });
    expect(JSON.stringify(added)).toContain('a2');
    expect(onClose).toHaveBeenCalled();
  });

  it('WEB-RQUI-008 while a name is still coming, the list asks again every 15 seconds, four times at most', () => {
    vi.useFakeTimers();
    h.kept.items = [{ nameState: 'pending' }];
    open([queue('a', { nameState: 'pending' })]);
    act(() => void vi.advanceTimersByTime(15_000));
    expect(h.refresh).toHaveBeenCalledTimes(2);
    act(() => void vi.advanceTimersByTime(300_000));
    expect(h.refresh).toHaveBeenCalledTimes(5);
  });

  it('WEB-RQUI-009 the row menu is not inside the scrolling list, and stays within the window', async () => {
    const { user, container } = open([queue('a')]);
    const more = screen.getByRole('button', { name: 'More options for Queue a' });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      // The button at the bottom right of the window, and a menu of 180 × 90.
      const { innerWidth: w, innerHeight: ht } = window;
      return this === more ? new DOMRect(w - 40, ht - 40, 28, 28) : new DOMRect(0, 0, 180, 90);
    });
    await user.click(more);
    const menu = screen.getByRole('menu');
    expect(container).not.toContainElement(menu);
    const { top, left } = menu.parentElement!.style;
    expect(parseFloat(top) + 90).toBeLessThanOrEqual(window.innerHeight - 40);
    expect(parseFloat(left) + 180).toBeLessThanOrEqual(window.innerWidth - 8);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('WEB-RQUI-010 "minutes ago" moves on while the list is open', () => {
    vi.useFakeTimers();
    open([queue('a', { lastPlayedAt: Date.now() - 60_000 })]);
    expect(screen.getByText('3 songs · 1 minute ago')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.getByText('3 songs · 2 minutes ago')).toBeInTheDocument();
  });

  it('WEB-RQUI-011 songs that are files of another device count as not playable here', () => {
    const files = [1, 2].map((n) => makeTrack({ id: `local:elsewhere${n}`, source: 'local' }));
    open([
      queue('a', { tracks: files, trackCount: 2 }),
      queue('b', { tracks: [files[0], makeTrack()], trackCount: 2 }),
    ]);
    expect(screen.getByRole('button', { name: 'Play Queue a' })).toBeDisabled();
    expect(screen.getByText('0 of 2 can play here')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play Queue b' })).toBeEnabled();
  });

  it('WEB-RQUI-012 saving a queue again numbers the playlist; one that got no songs is deleted', async () => {
    const created: unknown[] = [];
    const deleted: string[] = [];
    server.use(
      http.get(`${API}/me/playlists`, () =>
        HttpResponse.json({ items: [{ id: 'sonare:1', name: 'Queue a' }], nextCursor: null }),
      ),
      http.post(`${API}/me/playlists`, async ({ request }) => {
        created.push(await request.json());
        return HttpResponse.json({ id: 'sonare:new', name: 'Queue a (2)' }, { status: 201 });
      }),
      http.post(`${API}/me/playlists/:id/tracks`, () => HttpResponse.json({}, { status: 400 })),
      http.delete(`${API}/me/playlists/:id`, ({ params }) => {
        deleted.push(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, location } = open([queue('a')]);
    const before = location();
    await user.click(screen.getByRole('button', { name: 'More options for Queue a' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as playlist' }));
    await waitFor(() => expect(deleted).toEqual(['sonare:new']));
    expect(created).toEqual([expect.objectContaining({ name: 'Queue a (2)' })]);
    expect(location()).toBe(before);
  });
});

describe('Recent Queues in the Library', () => {
  const VIEW = '/library?view=recent-queues';
  const library = (items: DeviceQueue[], over: ProviderOptions = {}) => {
    const store = makeStore();
    store.dispatch(setRecentQueues({ items, removed: [] }));
    return renderWithProviders(<Library />, { store, route: VIEW, ...over });
  };

  it('WEB-RQLIB-001 the sidebar has Recent Queues in its Library section', async () => {
    const { user, location } = renderWithProviders(<Sidebar />, { route: '/library' });
    const link = screen.getByRole('link', { name: 'Recent Queues' });
    expect(link).not.toHaveClass('on');
    await user.click(link);
    expect(location()).toBe(VIEW);
    expect(screen.getByRole('link', { name: 'Recent Queues' })).toHaveClass('on');
  });

  it('WEB-RQLIB-002 the page lists the queues without the song tools, and playing one stays there', async () => {
    const entry = queue('a');
    const { user, player, location } = library([entry, queue('b')]);
    expect(screen.getByRole('heading', { name: 'Recent Queues' })).toBeInTheDocument();
    expect(names()).toEqual(['Play Queue a', 'Play Queue b']);
    expect(h.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Play all' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Play Queue a' }));
    expect(player.playRecentQueue).toHaveBeenCalledWith(entry);
    expect(location()).toBe(VIEW);
  });

  it('WEB-RQLIB-003 a guest is asked to sign in, offline too', () => {
    act(() => clearSession());
    for (const mode of ['online', 'offline'] as const) {
      const view = library([queue('a')], { mode });
      expect(screen.getByText('Create a free account to keep your recent queues.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Play Queue a' })).not.toBeInTheDocument();
      view.unmount();
    }
  });
});
