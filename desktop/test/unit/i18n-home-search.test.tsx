import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import i18n from '../../src/i18n';
import Home from '../../src/screens/Home';
import Search from '../../src/screens/Search';
import { clearSession } from '../../src/api/auth';
import { setQuery } from '../../src/store/searchSlice';
import { makeStore, renderWithProviders } from '../helpers/render';
import { API, http, HttpResponse, server, useMockServer } from '../helpers/server';
import { makeTrack, page } from '../helpers/fixtures';
import { useFakeHindi } from '../helpers/fakeHindi';

vi.mock('../../src/store/toasts', () => ({ showToast: vi.fn(), dismissToast: () => {}, useToasts: () => [] }));
vi.mock('../../src/storage/downloads', () => ({
  downloads: { enqueue: vi.fn() },
  useDownloads: () => ({ ready: true, items: [], byId: new Map(), activeCount: 0 }),
  useDownload: () => undefined,
  downloadProgress: () => null,
}));

const trending = Array.from({ length: 8 }, (_, i) => makeTrack({ id: `yt:tr${i}`, title: `Hit ${i}` }));
const results = [
  makeTrack({ id: 'yt:s1', title: 'Paranoid Android', artist: 'Radiohead', album: 'OK Computer' }),
  makeTrack({ id: 'yt:s2', title: 'Android Dreams', artist: 'Someone', album: '' }),
];

useMockServer(
  http.get(`${API}/trending`, () => HttpResponse.json(page(trending))),
  http.get(`${API}/me/not-played-lately`, () => HttpResponse.json(page([]))),
  // One of our genres (its name comes from the app) and one only the server knows (its name stays).
  http.get(`${API}/genres`, () =>
    HttpResponse.json([
      { id: 'devotional', name: 'Devotional' },
      { id: 'g1', name: 'Sufi', query: 'sufi songs' },
    ]),
  ),
);
useFakeHindi(['home', 'search', 'common']);

afterEach(() => clearSession());

const search = (query = '') => {
  const store = makeStore();
  if (query) store.dispatch(setQuery(query));
  return renderWithProviders(<Search />, { route: '/search', store });
};

describe('home and search in another language', () => {
  it('WEB-I18N-HOME-001 a guest home greets, explains guest mode and titles its shelves in the app language', async () => {
    renderWithProviders(<Home />);
    expect(screen.getByRole('heading', { level: 1, name: '«Welcome to Sonare»' })).toBeInTheDocument();
    expect(screen.getByText("«You're listening as a guest»")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '«Create account»' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '«Trending locally this week»' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '«Play Hit 0»' }).length).toBeGreaterThan(0);
  });

  it('WEB-I18N-SEARCH-001 our genres read in the app language; a genre only the server knows keeps its name', async () => {
    search();
    expect(await screen.findByRole('button', { name: 'Sufi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '«Devotional»' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devotional' })).not.toBeInTheDocument();
  });

  it('WEB-I18N-SEARCH-002 the results page labels, sub-lines and count read in the app language', async () => {
    server.use(http.get(`${API}/search`, () => HttpResponse.json(page(results))));
    search('android');
    expect(await screen.findByText('«Top result»')).toBeInTheDocument();
    expect(screen.getByText('«Song · Radiohead · OK Computer»')).toBeInTheDocument();
    expect(screen.getByText('«2 results»')).toBeInTheDocument();
  });

  it('WEB-I18N-SEARCH-003 English result counts pick one or other from the base key', () => {
    const en = i18n.getFixedT('en');
    expect(en('search:resultCount', { count: 1 })).toBe('1 result');
    expect(en('search:resultCount', { count: 2 })).toBe('2 results');
    expect(en('search:sub.songBy', { artist: 'Radiohead' })).toBe('Song · Radiohead');
  });
});
