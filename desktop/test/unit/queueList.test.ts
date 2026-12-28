import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromAccountState, readSavedQueue, toAccountState } from '../../../shared/player/savedQueue';
import { hasList, loadList, localGroupId } from '../../src/app/queueList';
import * as local from '../../src/storage/local';
import { makeTrack } from '../helpers/fixtures';
import { API, http, HttpResponse, server, useMockServer } from '../helpers/server';
import type { Track } from '../../src/types';

useMockServer();
afterEach(() => vi.restoreAllMocks());

const page = (items: Track[], nextCursor: string | null = null) => HttpResponse.json({ items, meta: { nextCursor } });
const a = makeTrack({ id: 'yt:a' });
const b = makeTrack({ id: 'yt:b' });
const ids = (tracks: Track[]) => tracks.map((t) => t.id);

describe('the list a reopened queue came from', () => {
  it('WEB-RQLIST-001 a playlist, album, artist or library list can be loaded again; a search cannot', () => {
    expect(hasList({ kind: 'Playlist', name: 'Gym', id: 'sonare:gym' })).toBe(true);
    expect(hasList({ kind: 'Album', name: 'Kid A', id: 'yt:kida' })).toBe(true);
    expect(hasList({ kind: 'Library', name: 'Liked', nameKey: 'library:library.liked' })).toBe(true);
    expect(hasList({ kind: 'Playlist', name: 'Gym' })).toBe(false);
    expect(hasList({ kind: 'Artist', name: 'Radiohead', id: 'yt:rh' })).toBe(true);
    expect(hasList({ kind: 'Search', name: '“lofi”' })).toBe(false);
    expect(hasList(null)).toBe(false);
  });

  it('WEB-RQLIST-002 reads every page of an album, and the user’s own playlist', async () => {
    server.use(
      http.get(`${API}/albums/:id/tracks`, ({ request }) =>
        new URL(request.url).searchParams.get('cursor') ? page([b]) : page([a], 'next'),
      ),
      http.get(`${API}/me/playlists/:id/tracks`, () => page([b, a])),
    );
    expect(ids(await loadList({ kind: 'Album', name: 'Kid A', id: 'yt:kida' }, 'online'))).toEqual(['yt:a', 'yt:b']);
    const gym = { kind: 'Playlist', name: 'Gym', id: 'sonare:gym' };
    expect(ids(await loadList(gym, 'online'))).toEqual(['yt:b', 'yt:a']);
    // Offline, only a playlist kept on the device could be read.
    expect(await loadList(gym, 'offline')).toEqual([]);
  });

  it('WEB-RQLIST-005 an artist queue loads the artist’s top songs again', async () => {
    server.use(http.get(`${API}/artists/:id/top-tracks`, () => page([b, a])));
    const artist = { kind: 'Artist', name: 'Radiohead', id: 'yt:rh' };
    expect(ids(await loadList(artist, 'online'))).toEqual(['yt:b', 'yt:a']);
    expect(await loadList(artist, 'offline')).toEqual([]);
  });

  it('WEB-RQLIST-003 the device’s own songs and albums are read from the device', async () => {
    const mine = makeTrack({ id: 'local:1', source: 'local', album: 'Demos' });
    const other = makeTrack({ id: 'local:2', source: 'local', album: 'Else' });
    vi.spyOn(local, 'getLocalSnapshot').mockReturnValue({ ...local.getLocalSnapshot(), tracks: [mine, other] });
    const songs = { kind: 'Library', name: 'Songs', nameKey: 'library:tab.songs' };
    expect(ids(await loadList(songs, 'offline'))).toEqual(['local:1', 'local:2']);
    const demos = { kind: 'Library', name: 'Demos', id: localGroupId('album', 'Demos') };
    expect(ids(await loadList(demos, 'online'))).toEqual(['local:1']);
  });

  it('WEB-RQLIST-004 the queue saved on the device and in the account keeps its Recent queues entry', () => {
    const saved = readSavedQueue<Track>({ queue: [a, b], index: 1, recentId: 'q1', savedAt: 5 })!;
    expect(saved.recentId).toBe('q1');
    expect(fromAccountState<Track>({ ...toAccountState(saved), updatedAt: 5 })).toMatchObject({
      recentId: 'q1',
      index: 1,
    });
    expect(readSavedQueue<Track>({ queue: [a], index: 0 })!.recentId).toBeNull();
  });
});
