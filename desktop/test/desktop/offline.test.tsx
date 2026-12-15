import React from 'react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { storage } from '@neutralinojs/lib';
import { files, opened, resetFs, writeFile } from '../helpers/fakeNeutralino';
import { makeTrack } from '../helpers/fixtures';
import { makePlayer, renderWithProviders } from '../helpers/render';
import { API, http, HttpResponse, server } from '../helpers/server';
import type { Mode } from '../../src/types';
import type { PlayerStore } from '../../src/store/playerContext';

vi.mock('@neutralinojs/lib', async () => (await import('../helpers/fakeNeutralino')).lib);

const h = vi.hoisted(() => ({
  online: true,
  toast: vi.fn(),
  probe: { player: null as PlayerStore | null, mode: null as { mode: Mode; setMode: (m: Mode) => void } | null },
  ended: new Set<() => void>(),
  syncOnline: vi.fn(),
}));

vi.mock('../../src/lib/connectivity', () => ({ hasInternet: vi.fn(async () => h.online) }));
vi.mock('../../src/store/toasts', () => ({ showToast: h.toast, dismissToast: () => {}, useToasts: () => [] }));
vi.mock('../../src/audio/player', () => ({
  setOfflinePlayback: vi.fn(),
  getStatus: () => ({
    trackId: null,
    playing: false,
    loading: false,
    positionMs: 0,
    durationMs: 0,
    muxed: false,
    error: null,
    volume: 1,
  }),
  onPlaybackChange: () => () => {},
  onFailed: () => () => {},
  onEnded: (fn: () => void) => {
    h.ended.add(fn);
    return () => h.ended.delete(fn);
  },
  playTrackId: vi.fn(async () => {}),
  setNext: vi.fn(),
  onAdvance: () => () => {},
  play: vi.fn(),
  toggle: vi.fn(),
  seek: vi.fn(),
  setVolume: vi.fn(),
  toggleMute: vi.fn(),
}));
vi.mock('../../src/api/plays', () => ({ resetPlay: vi.fn(), maybeRecordPlay: vi.fn() }));
vi.mock('../../src/api/sync', () => ({
  setSyncOnline: h.syncOnline,
  startBackgroundSync: vi.fn(),
  useSyncStatus: () => ({ pending: 0, syncing: false }),
}));
vi.mock('../../src/storage/downloads', () => ({
  downloads: { init: vi.fn(async () => {}) },
  useDownloads: () => ({ ready: true, items: [], byId: new Map(), activeCount: 0 }),
  useDownload: () => undefined,
  downloadProgress: () => null,
}));
vi.mock('../../src/components/layout/AppShell', async () => {
  const { usePlayerStore } = await import('../../src/store/playerContext');
  const { useModeStore } = await import('../../src/store/modeContext');
  return {
    default: function Probe() {
      h.probe.player = usePlayerStore();
      h.probe.mode = useModeStore();
      return <span data-testid="mode">{h.probe.mode.mode}</span>;
    },
  };
});

import App from '../../src/App';
import ModeSwitch from '../../src/screens/ModeSwitch';
import MusicFolders from '../../src/components/library/MusicFolders';
import Settings from '../../src/screens/Settings';
import Home from '../../src/screens/Home';
import { localLibrary, getLocalSnapshot } from '../../src/storage/local';
import { getSettings, updateSettings } from '../../src/storage/settings';
import { APP_VERSION } from '../../src/lib/buildInfo';
import { streamCache } from '../../src/youtube/streamCache';

const MUSIC = '/home/me/Music';
const mode = () => screen.getByTestId('mode').textContent;

beforeEach(async () => {
  resetFs();
  h.online = true;
  h.toast.mockClear();
  h.syncOnline.mockClear();
  updateSettings({ stayOffline: false });
  for (const f of getLocalSnapshot().folders) await localLibrary.removeFolder(f.id);
  window.history.pushState({}, '', '/home');
});

describe('offline mode at launch', () => {
  it('DSK-026 with no internet the app starts in Offline Mode and says why', async () => {
    h.online = false;
    render(<App />);
    await waitFor(() => expect(mode()).toBe('offline'));
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No internet connection' }));
    // Sync follows the mode from an effect, which runs after the render that shows it.
    await waitFor(() => expect(h.syncOnline).toHaveBeenLastCalledWith(false));
  });

  it('DSK-027 with internet it stays online and syncs', async () => {
    render(<App />);
    await new Promise((r) => setTimeout(r, 20));
    expect(mode()).toBe('online');
    expect(h.syncOnline).toHaveBeenLastCalledWith(true);
    expect(h.toast).not.toHaveBeenCalled();
  });

  it('DSK-028 "stay offline" survives a restart; going online clears it', async () => {
    updateSettings({ stayOffline: true });
    render(<App />);
    await waitFor(() => expect(mode()).toBe('offline'));
    act(() => h.probe.mode!.setMode('online'));
    expect(mode()).toBe('online');
    expect(getSettings().stayOffline).toBe(false);
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Connected to Sonare Online' }));
    act(() => h.probe.mode!.setMode('offline'));
    expect(mode()).toBe('offline');
    expect(h.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Switched to Offline Mode' }));
  });

  it('DSK-101 when the connection returns, Offline Mode goes back online with Undo, unless "stay offline" is on', async () => {
    h.online = false;
    render(<App />);
    await waitFor(() => expect(mode()).toBe('offline'));
    h.online = true;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(mode()).toBe('online'));
    const back = h.toast.mock.calls.at(-1)![0];
    expect(back).toMatchObject({ title: 'Back online', action: { label: 'Undo' } });
    act(() => back.action.onClick());
    expect(mode()).toBe('offline');

    // Asked to stay offline: the connection coming back changes nothing.
    act(() => updateSettings({ stayOffline: true }));
    h.toast.mockClear();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(mode()).toBe('offline');
    expect(h.toast).not.toHaveBeenCalled();
  });

  it('DSK-112 going offline scans the music folders again, so deleted and moved songs drop out', async () => {
    writeFile(`${MUSIC}/kept.mp3`, new Uint8Array(8));
    writeFile(`${MUSIC}/deleted.mp3`, new Uint8Array(8));
    writeFile(`${MUSIC}/moved.mp3`, new Uint8Array(8));
    await localLibrary.addFolder(MUSIC);
    const titles = () =>
      getLocalSnapshot()
        .tracks.map((t) => t.title)
        .sort();
    expect(titles()).toEqual(['deleted', 'kept', 'moved']);
    render(<App />);
    await new Promise((r) => setTimeout(r, 20));
    expect(mode()).toBe('online');

    // Changed behind the app's back: one file deleted, one moved into a subfolder.
    files.delete(`${MUSIC}/deleted.mp3`);
    files.delete(`${MUSIC}/moved.mp3`);
    writeFile(`${MUSIC}/Elsewhere/moved.mp3`, new Uint8Array(8));
    act(() => h.probe.mode!.setMode('offline'));
    await waitFor(() => expect(titles()).toEqual(['kept', 'moved']));
    expect(getLocalSnapshot().tracks.find((t) => t.title === 'moved')?.localPath).toBe(`${MUSIC}/Elsewhere/moved.mp3`);
  });

  it('DSK-029 offline, the queue skips songs that are not on this device', async () => {
    writeFile(`${MUSIC}/one.mp3`, new Uint8Array(8));
    writeFile(`${MUSIC}/two.mp3`, new Uint8Array(8));
    await localLibrary.addFolder(MUSIC);
    const [first, second] = [...getLocalSnapshot().tracks].sort((a, b) => a.title.localeCompare(b.title));
    const streamOnly = makeTrack({ id: 'yt:cloud' });
    h.online = false;
    render(<App />);
    await waitFor(() => expect(mode()).toBe('offline'));
    act(() => h.probe.player!.playTrack(first, [first, streamOnly, second]));
    act(() => h.probe.player!.next());
    expect(h.probe.player!.currentTrack?.id).toBe(second.id);
    // Nothing playable after the last local song.
    act(() => h.probe.player!.next());
    expect(h.probe.player!.currentTrack?.id).toBe(second.id);
    act(() => h.probe.player!.skipToPrevious());
    expect(h.probe.player!.currentTrack?.id).toBe(first.id);
  });

  it('DSK-109 offline, the queue also plays songs whose whole stream was saved while streaming', async () => {
    writeFile(`${MUSIC}/one.mp3`, new Uint8Array(8));
    await localLibrary.addFolder(MUSIC);
    const [first] = getLocalSnapshot().tracks;
    const keptPath = '/home/me/.cache/sonare/yt-stream/kept-251.webm';
    writeFile(keptPath, new Uint8Array(8));
    const entry = { videoId: 'kept', itag: 251, path: keptPath, size: 8, ext: 'webm', mimeType: 'audio/webm' };
    await storage.setData('sonare_yt_stream_index', JSON.stringify([{ ...entry, lastAccessed: 1 }]));
    streamCache._reset();
    await streamCache.load();
    onTestFinished(() => streamCache._reset());
    const kept = makeTrack({ id: 'yt:kept' });
    const streamOnly = makeTrack({ id: 'yt:cloud' });
    h.online = false;
    render(<App />);
    await waitFor(() => expect(mode()).toBe('offline'));
    act(() => h.probe.player!.playTrack(first, [first, streamOnly, kept]));
    act(() => h.probe.player!.next());
    expect(h.probe.player!.currentTrack?.id).toBe('yt:kept');
  });
});

describe('switching to Offline Mode', () => {
  it('DSK-030 the confirmation shows what stays available and remembers "stay offline"', async () => {
    writeFile(`${MUSIC}/a.mp3`, new Uint8Array(8));
    writeFile(`${MUSIC}/b.mp3`, new Uint8Array(8));
    await localLibrary.addFolder(MUSIC);
    const setMode = vi.fn();
    const { user, location } = renderWithProviders(<ModeSwitch />, { route: '/mode-switch', setMode });
    expect(screen.getByText('2 songs on device')).toBeInTheDocument();
    expect(screen.getByText(/^1 music folders? & local lists$/)).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Stay offline until manual switch' }));
    await user.click(screen.getByRole('button', { name: 'Go offline' }));
    expect(setMode).toHaveBeenCalledWith('offline');
    expect(getSettings().stayOffline).toBe(true);
    expect(location()).toBe('/home');
  });

  it('DSK-031 settings on the desktop include connection mode and not library & scanning', async () => {
    const { user, container, location } = renderWithProviders(<Settings />, {
      route: '/settings?section=connection',
    });
    const wide = within(container.firstElementChild!.children[1] as HTMLElement);
    expect(wide.queryByRole('button', { name: 'Library & scanning' })).not.toBeInTheDocument();
    expect(wide.getByText('Online · songs stream from the internet')).toBeInTheDocument();
    await user.click(wide.getByRole('button', { name: 'Offline' }));
    expect(location()).toBe('/mode-switch');
  });

  it("DSK-075 an address saved by an older build's server setting is ignored", async () => {
    localStorage.setItem('sonare_server_origin', 'http://192.168.1.20:3010');
    vi.resetModules();
    try {
      const { API_BASE } = await import('../../src/api/server');
      expect(API_BASE).not.toContain('192.168.1.20');
    } finally {
      vi.resetModules();
      localStorage.removeItem('sonare_server_origin');
    }
  });

  it('DSK-053 About in the desktop app checks for a newer build; "What\'s new" shows its changes in a dialog', async () => {
    // Only this test answers requests; the rest of this file runs without a server.
    server.listen({ onUnhandledRequest: 'bypass' });
    onTestFinished(() => {
      server.resetHandlers();
      server.close();
    });
    server.use(
      http.get(`${API}/releases`, () =>
        HttpResponse.json({
          items: [
            {
              id: 'n',
              platform: 'linux',
              format: 'tar.gz',
              version: '9.0.0',
              fileName: 'sonare-9.0.0-linux-x64.tar.gz',
              sizeBytes: 2_000_000,
              sha256: 'x',
              notes: 'Faster search',
              uploadedAt: '2026-10-11T00:00:00Z',
            },
            {
              id: 'w',
              platform: 'windows',
              format: 'exe',
              version: '10.0.0',
              fileName: 'sonare.exe',
              sizeBytes: 1,
              sha256: 'x',
              notes: null,
              uploadedAt: '2026-10-11T00:00:00Z',
            },
          ],
        }),
      ),
    );
    const { container, user } = renderWithProviders(<Settings />, { route: '/settings?section=about' });
    const wide = within(container.firstElementChild!.children[1] as HTMLElement);
    expect(wide.getByText('About Sonare')).toBeInTheDocument();
    expect(wide.queryByText('Get Sonare')).toBeNull();
    // Only this platform's builds count.
    expect(await wide.findByText('Sonare 9.0.0 is available')).toBeInTheDocument();
    expect(wide.getByRole('button', { name: 'Download .tar.gz' })).toBeInTheDocument();
    // The changes open in a dialog, which can start the download too.
    expect(wide.queryByText(/Faster search/)).toBeNull();
    await user.click(wide.getByRole('button', { name: "What's new" }));
    const dialog = await screen.findByRole('dialog', { name: "What's new in Sonare 9.0.0" });
    expect(within(dialog).getByText('Faster search')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Download .tar.gz' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Later' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('DSK-082 on the latest release About says so, offers its notes and no download', async () => {
    server.listen({ onUnhandledRequest: 'bypass' });
    onTestFinished(() => {
      server.resetHandlers();
      server.close();
    });
    server.use(
      http.get(`${API}/releases`, () =>
        HttpResponse.json({
          items: [
            {
              id: 'n',
              platform: 'linux',
              format: 'tar.gz',
              version: APP_VERSION,
              fileName: 'sonare-linux-x64.tar.gz',
              sizeBytes: 2_000_000,
              sha256: 'x',
              notes: '- Faster search',
              uploadedAt: '2026-10-11T00:00:00Z',
            },
          ],
        }),
      ),
    );
    const { container, user } = renderWithProviders(<Settings />, { route: '/settings?section=about' });
    const wide = within(container.firstElementChild!.children[1] as HTMLElement);
    expect(await wide.findByText("You're on the latest version")).toBeInTheDocument();
    expect(wide.queryByRole('button', { name: /^Download \./ })).toBeNull();
    await user.click(wide.getByRole('button', { name: "What's new" }));
    const dialog = await screen.findByRole('dialog', { name: `What's new in Sonare ${APP_VERSION}` });
    expect(within(dialog).getByText('Faster search')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /^Download \./ })).toBeNull();
  });
});

describe('music folders', () => {
  it('DSK-102 an empty device library says so and offers a music folder or going online', async () => {
    const setMode = vi.fn();
    const { user } = renderWithProviders(<Home />, { mode: 'offline', setMode });
    expect(await screen.findByText('No music on this device yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add music folder' })).toHaveAttribute(
      'href',
      '/settings?section=connection',
    );
    // The header button is named for where it goes.
    expect(screen.getByRole('link', { name: 'Music folders' })).toHaveAttribute('href', '/settings?section=connection');
    expect(screen.queryByText('Scan folders')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Go online' }).at(-1)!);
    expect(setMode).toHaveBeenCalledWith('online');
  });

  it('DSK-032 with no folders it invites the user to add one, using the folder picker', async () => {
    writeFile('/home/me/Picked/x.flac', new Uint8Array(8));
    const { user } = renderWithProviders(<MusicFolders />);
    expect(await screen.findByText('No music folders added')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Add folder' })[0]);
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Added Picked' })));
    expect(await screen.findByText(/^1 songs? across 1 folders? · 0 KB$/)).toBeInTheDocument();
  });

  it('DSK-033 lists folders; scanning reports what changed; open, exclude and remove work', async () => {
    writeFile(`${MUSIC}/a.mp3`, new Uint8Array(8));
    await localLibrary.addFolder(MUSIC);
    const { user } = renderWithProviders(<MusicFolders />);
    expect(await screen.findByText('Music', { selector: 'span.text-body-m' })).toBeInTheDocument();
    writeFile(`${MUSIC}/b.mp3`, new Uint8Array(8));
    await user.click(screen.getByRole('button', { name: 'Scan now' }));
    await waitFor(() =>
      expect(h.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Library rescanned', description: '1 added · 0 removed' }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Open folder' }));
    expect(opened).toEqual([`file://${MUSIC}`]);
    await user.click(screen.getByRole('switch', { name: 'Exclude Music' }));
    await waitFor(() => expect(getLocalSnapshot().tracks).toHaveLength(0));
    expect(screen.getByRole('switch', { name: 'Include Music' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Music' }));
    expect(await screen.findByText('No music folders added')).toBeInTheDocument();
  });

  it('DSK-034 a failed scan is reported instead of breaking the page', async () => {
    writeFile(`${MUSIC}/a.mp3`, new Uint8Array(8));
    await localLibrary.addFolder(MUSIC);
    const spy = vi.spyOn(localLibrary, 'rescan').mockRejectedValueOnce(new Error('Disk unplugged'));
    const { user } = renderWithProviders(<MusicFolders />);
    await user.click(await screen.findByRole('button', { name: 'Scan now' }));
    await waitFor(() =>
      expect(h.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Rescan failed', description: 'Disk unplugged' }),
      ),
    );
    expect(screen.getByRole('button', { name: 'Scan now' })).toBeEnabled();
    spy.mockRestore();
  });

  it('DSK-035 the downloads folder cannot be removed from the list', async () => {
    writeFile(`${MUSIC}/Sonare/x.webm`, new Uint8Array(8));
    await localLibrary.addDownload({
      serverId: 'yt:x',
      path: `${MUSIC}/Sonare/x.webm`,
      dir: `${MUSIC}/Sonare`,
      title: 'X',
      artist: 'Y',
      album: null,
      durationMs: null,
    });
    renderWithProviders(<MusicFolders />, { player: makePlayer() });
    expect(await screen.findByRole('button', { name: 'Rescan Sonare downloads' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Sonare downloads' })).not.toBeInTheDocument();
  });

  it('DSK-092 settings Connection mode renders music folders and add folder in desktop window', () => {
    const { container } = renderWithProviders(<Settings />, { route: '/settings?section=connection' });
    const wide = within(container.firstElementChild!.children[1] as HTMLElement);
    expect(wide.getByText('Music folders')).toBeInTheDocument();
    expect(wide.getAllByRole('button', { name: 'Add folder' })[0]).toBeInTheDocument();
    expect(wide.queryByRole('button', { name: 'Library & scanning' })).not.toBeInTheDocument();

    const phone = within(container.firstElementChild!.children[0] as HTMLElement);
    const tabs = phone.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual([
      'Account',
      'Connection mode',
      'Playback',
      'Downloads',
      'Audio & effects',
      'Language',
      'Appearance',
      'About',
    ]);
    expect(phone.getByRole('tab', { name: 'Connection mode' })).toHaveAttribute('aria-selected', 'true');
  });
});
