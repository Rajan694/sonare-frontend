import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import NowPlaying from '../../src/screens/NowPlaying';
import i18n, { playingFromName } from '../../src/i18n';
import { dropsQueue, samePlayingFrom, type PlayingFrom } from '../../../shared/player/queue';
import { fromAccountState, readPlayingFrom, readSavedQueue } from '../../../shared/player/savedQueue';
import { makePlayer, renderWithProviders } from '../helpers/render';
import { makeTrack } from '../helpers/fixtures';
import { API, http, HttpResponse, useMockServer } from '../helpers/server';

/**
 * "Playing from …" names the app wrote ("Liked Songs", "AI picks") carry their catalog key, so
 * Now Playing shows them in today's language rather than the one the queue was started in.
 */
vi.mock('../../src/storage/downloads', () => ({
  downloads: { enqueue: vi.fn() },
  useDownloads: () => ({ ready: true, items: [], byId: new Map(), activeCount: 0 }),
  useDownload: () => undefined,
  downloadProgress: () => null,
}));
vi.mock('../../src/audio/player', () => ({ retry: vi.fn(async () => {}) }));

useMockServer(
  http.get(`${API}/tracks/:id/peaks`, () => HttpResponse.json({ peaks: [0.2, 0.8] })),
  http.get(`${API}/tracks/:id/lyrics`, () =>
    HttpResponse.json({ synced: false, provider: 'lrclib', offsetMs: 0, lines: [], plain: 'La' }),
  ),
);

afterEach(async () => {
  await i18n.changeLanguage('en');
});

const song = makeTrack({ id: 'yt:np', title: 'Nude', artist: 'Radiohead', album: 'In Rainbows' });
const liked: PlayingFrom = { kind: 'Library', name: 'पसंद किए गाने', nameKey: 'library:library.liked' };

describe('Playing from in the app language', () => {
  it('WEB-PLAYFROM-001 Now Playing shows a name started in Hindi in English, and follows a switch back', async () => {
    renderWithProviders(<NowPlaying />, {
      player: makePlayer({ queue: [song], index: 0, state: { playingFrom: liked } as never }),
      route: '/now-playing',
    });
    expect(screen.getByText('Playing from Library')).toBeInTheDocument();
    expect(screen.getByText('Liked Songs')).toBeInTheDocument();
    await act(() => i18n.changeLanguage('hi'));
    expect(screen.getByText('पसंद किए गाने')).toBeInTheDocument();
    expect(screen.getByText('लाइब्रेरी से चल रहा है')).toBeInTheDocument();
    await act(() => i18n.changeLanguage('en'));
    expect(screen.getByText('Liked Songs')).toBeInTheDocument();
  });

  it('WEB-PLAYFROM-002 user names show as saved; a key fills its placeholders; an unknown key falls back to the name', () => {
    expect(playingFromName({ kind: 'Album', name: 'In Rainbows' })).toBe('In Rainbows');
    expect(playingFromName({ kind: 'Search', name: 'AI के सुझाव', nameKey: 'search:aiPicks.title' })).toBe('AI picks');
    expect(
      playingFromName({ kind: 'Search', name: 'x', nameKey: 'search:queueName', nameArgs: { query: 'lofi' } }),
    ).toBe('“lofi”');
    expect(playingFromName({ kind: 'Library', name: 'Old name', nameKey: 'library:gone.fromCatalog' })).toBe(
      'Old name',
    );
  });

  it('WEB-PLAYFROM-003 the same list started again in another language is the same "Playing from"; other arguments are not', () => {
    const likedEn: PlayingFrom = { ...liked, name: 'Liked Songs' };
    expect(samePlayingFrom(liked, likedEn)).toBe(true);
    expect(samePlayingFrom(liked, { ...likedEn, kind: 'Home' })).toBe(false);
    const search = (query: string): PlayingFrom => ({
      kind: 'Search',
      name: `“${query}”`,
      nameKey: 'search:queueName',
      nameArgs: { query },
    });
    expect(samePlayingFrom(search('lofi'), search('lofi'))).toBe(true);
    expect(samePlayingFrom(search('lofi'), search('jazz'))).toBe(false);
    // An old saved queue has no key: the names are compared, as before.
    expect(samePlayingFrom({ kind: 'Library', name: 'Liked Songs' }, likedEn)).toBe(true);
    expect(samePlayingFrom({ kind: 'Library', name: 'Liked Songs' }, liked)).toBe(false);

    // dropsQueue: playing another Liked song after the switch keeps the lined-up songs (no Undo).
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }));
    const state = { queue: [a, b, c], index: 0, shuffle: false, repeat: 'off' as const };
    expect(dropsQueue(state, [a], liked, likedEn)).toBe(false);
    expect(
      dropsQueue(state, [a], liked, { kind: 'Library', name: 'Most played', nameKey: 'library:library.mostPlayed' }),
    ).toBe(true);
  });

  it('WEB-PLAYFROM-004 a saved key and its arguments come back; a damaged one is dropped and the name kept', () => {
    const track = { id: 'yt:a', title: 'A' };
    const back = (playingFrom: unknown) => readSavedQueue({ queue: [track], index: 0, playingFrom })?.playingFrom;
    expect(back(liked)).toEqual(liked);
    expect(back({ kind: 'Search', name: '“lofi”', nameKey: 'search:queueName', nameArgs: { query: 'lofi' } })).toEqual({
      kind: 'Search',
      name: '“lofi”',
      nameKey: 'search:queueName',
      nameArgs: { query: 'lofi' },
    });
    expect(back({ kind: 'Library', name: 'Liked', nameKey: 42 })).toEqual({ kind: 'Library', name: 'Liked' });
    expect(back({ kind: 'Search', name: 'x', nameKey: 'search:queueName', nameArgs: { query: { no: 1 } } })).toEqual({
      kind: 'Search',
      name: 'x',
    });
    expect(back({ kind: 'Album', name: 'In Rainbows', extra: 'junk' })).toEqual({ kind: 'Album', name: 'In Rainbows' });
    expect(back({ kind: 'Album' })).toBeNull();
    expect(readPlayingFrom(null)).toBeNull();
    // The account copy carries it in its header entry.
    expect(fromAccountState({ queue: [{ v: 1, playingFrom: liked }, track], index: 0 })?.playingFrom).toEqual(liked);
  });
});
