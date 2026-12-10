import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import i18n from '../../src/i18n';
import Library from '../../src/screens/Library';
import DownloadButton from '../../src/components/music/DownloadButton';
import TrackDownloadButton from '../../src/components/music/TrackDownloadButton';
import DownloadsView from '../../src/components/downloads/DownloadsView';
import { clearSession, setSession } from '../../src/api/auth';
import { showToast } from '../../src/store/toasts';
import { renderWithProviders } from '../helpers/render';
import { API, http, HttpResponse, useMockServer } from '../helpers/server';
import { makeTrack, page, testUser } from '../helpers/fixtures';
import { useFakeHindi } from '../helpers/fakeHindi';

const dl = vi.hoisted(() => ({ byId: new Map<string, { status: string }>(), one: undefined as unknown }));
// Downloads are the window's (CAPS.downloads); these tests drive its download controls.
const caps = vi.hoisted(() => ({ downloads: true }));
vi.mock('../../src/lib/caps', async (importOriginal) =>
  (await import('../helpers/caps')).capsWith(await importOriginal(), caps),
);
vi.mock('../../src/store/toasts', () => ({ showToast: vi.fn(), dismissToast: () => {}, useToasts: () => [] }));
vi.mock('../../src/storage/downloads', () => ({
  downloads: {
    enqueue: vi.fn(async () => {}),
    removeMany: vi.fn(async () => 0),
    remove: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
  },
  useDownloads: () => ({ ready: true, items: [], byId: dl.byId, activeCount: 0 }),
  useDownload: () => dl.one,
  downloadProgress: () => null,
}));
vi.mock('../../src/storage/local', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/storage/local')>()),
  useLocalLibrary: () => ({ ready: true, folders: [], tracks: [], downloads: new Map(), scanning: null }),
}));

const mine = [
  makeTrack({ id: 'yt:m1', title: 'Bravo' }),
  makeTrack({ id: 'yt:m2', title: 'Alpha' }),
  makeTrack({ id: 'yt:m3', title: 'Charlie' }),
];

useMockServer(
  http.get(`${API}/me/library/tracks`, () => HttpResponse.json(page(mine))),
  http.get(`${API}/me/favourites/ids`, () => HttpResponse.json([])),
  http.get(`${API}/me/playlists`, () => HttpResponse.json(page([]))),
);
useFakeHindi(['library', 'common']);

afterEach(() => {
  clearSession();
  dl.byId = new Map();
  dl.one = undefined;
  vi.clearAllMocks();
});

describe('library and downloads in another language', () => {
  it('WEB-I18N-LIBRARY-001 the songs library counts and labels its actions in the app language', async () => {
    setSession('a', 'r', testUser);
    renderWithProviders(<Library />, { route: '/library' });
    expect(await screen.findByText('«3 songs in your library»')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '«Play all»' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '«Shuffle»' })).toBeInTheDocument();
  });

  it('WEB-I18N-LIBRARY-002 downloading an album: the button and its toast read in the app language', async () => {
    dl.byId = new Map([['yt:m1', { status: 'done' }]]);
    const { user } = renderWithProviders(<DownloadButton tracks={mine} offline={false} />);
    await user.click(screen.getByRole('button', { name: '«Download 2 more»' }));
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: '«Added to downloads»', description: '«2 songs»' }),
    );
  });

  it('WEB-I18N-LIBRARY-003 deleting downloads asks in the app language', async () => {
    dl.byId = new Map(mine.map((t) => [t.id, { status: 'done' }]));
    const { user } = renderWithProviders(<DownloadButton tracks={mine} offline={false} />);
    await user.click(screen.getByRole('button', { name: '«Downloaded»' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('«Delete 3 downloaded songs?»')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '«Delete»' })).toBeInTheDocument();
  });

  it("WEB-I18N-LIBRARY-004 one song's download control is labelled in the app language", () => {
    const { rerender } = renderWithProviders(<TrackDownloadButton track={mine[0]} />);
    expect(screen.getByRole('button', { name: '«Download»' })).toBeInTheDocument();
    dl.one = { status: 'failed' };
    rerender(<TrackDownloadButton track={mine[0]} />);
    expect(screen.getByRole('button', { name: '«Download failed - retry»' })).toBeInTheDocument();
  });

  it('WEB-I18N-LIBRARY-006 the Downloads page says where songs go in the app language, hover text too', async () => {
    renderWithProviders(<DownloadsView />, { route: '/downloads' });
    const where = await screen.findByTitle("«your browser's Downloads folder»");
    expect(where).toHaveTextContent("«saving to «your browser's Downloads folder»»");
    expect(screen.queryByTitle('Browser downloads')).not.toBeInTheDocument();
  });

  it('WEB-I18N-LIBRARY-005 English library counts pick one or other from the base key', () => {
    const en = i18n.getFixedT('en');
    expect(en('library:library.songsInLibrary', { count: 1 })).toBe('1 song in your library');
    expect(en('library:library.songsInLibrary', { count: 3 })).toBe('3 songs in your library');
    expect(en('library:download.deleteConfirm', { count: 1 })).toBe('Delete 1 downloaded song?');
  });
});
