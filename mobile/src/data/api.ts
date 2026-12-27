import { apiBase } from './config';
import { accessTokenExpired, useAuthStore } from './auth';
import { httpRequest } from './http';
import { REQUEST_TIMEOUT_MS } from '../../../shared/net/serverWake';
import { isInAppYoutubeEnabled } from '../youtube/appConfig';
import { getInAppCatalog, type InAppCatalog } from '../youtube/inApp';
import { useLibraryStore } from '../store/library';
import { artistMeta, trackMeta, trackMetas } from '../../../shared/catalog/meta';
import { ApiError, apiErrorFrom, createCatalogFallback, isYouTubeId, ytId } from '../../../shared/api/client';
import type {
  AiPlaylistDraft,
  AiSearchPlan,
  AiTitleFixes,
  AiYouMayLike,
  RecentQueue,
  RecentQueueSave,
  RemovedCount,
} from '../../../shared/apiTypes';
import type { PendingTitle } from '../../../shared/catalog/titleFixes';
import type {
  Album,
  AlbumMeta,
  AppRelease,
  Artist,
  Lyrics,
  Page,
  Playlist,
  SavedPlaylist,
  SearchItem,
  StreamInfo,
  Track,
  TrackMeta,
  User,
} from './types';

export { ApiError, isYouTubeId };

type Params = Record<string, string | number | boolean | undefined | null>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  params?: Params;
  body?: unknown;
  timeoutMs?: number;
}

const buildUrl = (path: string, params?: Params): string => {
  const query = Object.entries(params ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${apiBase()}${path}${query ? `?${query}` : ''}`;
};

// An AI request found no provider answering (503 AI_UNAVAILABLE): App.tsx hides the AI features
// until the next /app-config says otherwise.
let aiUnavailableListener: (() => void) | null = null;
export const onAiUnavailable = (listener: () => void): void => {
  aiUnavailableListener = listener;
};

const request = async <T>(
  path: string,
  { method = 'GET', params, body, timeoutMs }: RequestOptions = {},
): Promise<T> => {
  const url = buildUrl(path, params);
  const send = (token: string | null) =>
    httpRequest(url, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      timeoutMs,
    });

  const auth = useAuthStore.getState();
  const stored = auth.accessToken;
  const sent = stored && accessTokenExpired(stored) ? await auth.usableAccessToken() : stored;
  let res = await send(sent);

  // Access tokens are short-lived: refresh once and retry. When another call refreshed while
  // this one was out, its new token is used instead of rotating the pair again.
  if (res.status === 401) {
    const current = useAuthStore.getState().accessToken;
    const fresh = current && current !== sent ? current : await useAuthStore.getState().refresh();
    if (fresh) res = await send(fresh);
  }

  if (res.status === 204) return {} as T;
  const { json } = res;
  if (res.status < 200 || res.status >= 300) {
    const err = apiErrorFrom(res.status, json);
    if (err.code === 'AI_UNAVAILABLE') aiUnavailableListener?.();
    throw err;
  }
  return json as T;
};

const enc = encodeURIComponent;

// Asks the in-app catalog first when the admin allows it (shared/api/client.ts).
const { localFirst, paged, resetWarnings } = createCatalogFallback<InAppCatalog>({
  allowed: isInAppYoutubeEnabled,
  catalog: getInAppCatalog,
});

export const resetFallbackLogThrottleForTesting = resetWarnings;

export const api = {
  // Catalog: YouTube from the phone first (see youtube/inApp.ts), the backend otherwise.
  search: (q: string, type: 'all' | 'songs' | 'albums' | 'artists' | 'playlists' = 'all', cursor?: string) =>
    paged<Page<SearchItem>>(
      'search',
      cursor,
      (c, cur) => c.search(q, type, cur) as Promise<Page<SearchItem>>,
      (cur) => request('/search', { params: { q, type, cursor: cur } }),
    ),
  /** Autocomplete for the search field. */
  suggestions: (q: string) =>
    localFirst<string[]>(
      'suggestions',
      (c) => c.suggestions(q),
      () => request('/search/suggestions', { params: { q } }),
    ),
  trending: (limit = 20) =>
    localFirst<Page<Track>>(
      'trending',
      (c) => c.trending('IN', limit),
      () => request('/trending', { params: { region: 'IN', limit } }),
    ),
  track: (id: string) =>
    localFirst<Track>(
      'track',
      (c) => c.track(ytId(id)),
      () => request(`/tracks/${enc(id)}`),
      id,
    ),
  album: (id: string) =>
    localFirst<Album>(
      'album',
      (c) => c.album(ytId(id)),
      () => request(`/albums/${enc(id)}`),
      id,
    ),
  albumTracks: (id: string, cursor?: string) =>
    paged<Page<Track>>(
      'albumTracks',
      cursor,
      (c, cur) => c.albumTracks(ytId(id), cur),
      (cur) => request(`/albums/${enc(id)}/tracks`, { params: { cursor: cur } }),
      id,
    ),
  artist: (id: string) =>
    localFirst<Artist>(
      'artist',
      // Only the backend knows who you follow; the library store keeps that list.
      async (c) => ({ ...(await c.artist(ytId(id))), following: useLibraryStore.getState().isArtistFollowed(id) }),
      () => request(`/artists/${enc(id)}`),
      id,
    ),
  artistTopTracks: (id: string, limit = 20) =>
    localFirst<Page<Track>>(
      'artistTopTracks',
      (c) => c.artistTopTracks(ytId(id), limit),
      () => request(`/artists/${enc(id)}/top-tracks`, { params: { limit } }),
      id,
    ),
  artistAlbums: (id: string, cursor?: string) =>
    paged<Page<Album>>(
      'artistAlbums',
      cursor,
      (c, cur) => c.artistAlbums(ytId(id), cur),
      (cur) => request(`/artists/${enc(id)}/albums`, { params: { cursor: cur } }),
      id,
    ),
  /** Songs like this one, played when the queue runs out (backend only). */
  relatedTracks: (id: string, limit = 20) =>
    localFirst<Page<Track>>(
      'relatedTracks',
      (c) => c.relatedTracks(ytId(id), limit),
      () => request(`/tracks/${enc(id)}/related`, { params: { limit } }),
      id,
    ).then((page) => page.items),

  /** YouTube playlists; the user's own ones go through the `my*` calls below. */
  playlist: (id: string) =>
    localFirst<Playlist>(
      'playlist',
      (c) => c.playlist(ytId(id)),
      () => request(`/playlists/${enc(id)}`),
      id,
    ),
  playlistTracks: (id: string, cursor?: string) =>
    paged<Page<Track>>(
      'playlistTracks',
      cursor,
      (c, cur) => c.playlistTracks(ytId(id), cur),
      (cur) => request(`/playlists/${enc(id)}/tracks`, { params: { cursor: cur } }),
      id,
    ),

  // Playback
  /** In-app, a direct googlevideo url (it can 403 later; see refreshInAppSession); else the backend's relay. */
  stream: (id: string, quality: 'auto' | 'low' | 'normal' | 'high' = 'auto', format?: 'opus' | 'm4a') =>
    localFirst<StreamInfo>(
      'stream',
      (c) => c.stream(ytId(id), { quality, format }),
      () => request(`/tracks/${enc(id)}/stream`, { params: { quality, format } }),
      id,
    ),
  /** `placeholder`: nobody has uploaded this song's waveform yet; these bars are made up. */
  peaks: (id: string, bars: number) =>
    request<{ peaks: number[]; placeholder?: boolean }>(`/tracks/${enc(id)}/peaks`, {
      params: { bars },
    }),
  /** The waveform heard on this phone (150 bars, 0..1); the first upload for a song wins. */
  putPeaks: (id: string, peaks: number[]) =>
    request<{ stored: boolean }>(`/tracks/${enc(id)}/peaks`, { method: 'PUT', body: { peaks } }),
  /**
   * `script` other than 'original' asks for the version in that script when LRCLIB has one.
   * `track` names the song for the lookup when the backend has never seen it (found in-app).
   */
  lyrics: (id: string, script: string = 'original', track?: Pick<Track, 'title' | 'artist' | 'durationMs'>) =>
    request<Lyrics>(`/tracks/${enc(id)}/lyrics`, {
      params: {
        prefer: 'synced',
        ...(script !== 'original' && { script }),
        ...(track?.title && track.artist && { title: track.title, artist: track.artist }),
        ...(track?.durationMs && { durationMs: track.durationMs }),
      },
    }),
  /** Shifts the account's lyric timing for a song; positive shows each line later. */
  updateLyricsOffset: (id: string, offsetMs: number) =>
    request<{ ok: boolean }>(`/tracks/${enc(id)}/lyrics/offset`, { method: 'PATCH', body: { offsetMs } }),
  /** App builds uploaded on the admin page: the newest of each platform and format. */
  releases: () => request<{ items: AppRelease[] }>('/releases'),
  releaseDownloadUrl: (id: string) => `${apiBase()}/releases/${enc(id)}/download`,
  /** Browse categories; `query` is what opening one searches for. */
  genres: () => request<{ id: string; name: string; query?: string }[]>('/genres'),
  /** Followed artists, then the artists of liked and playlisted songs. */
  libraryArtists: () => request<Page<Artist>>('/me/library/artists'),
  recentQueues: () => request<{ items: RecentQueue[] }>('/me/queues'),
  saveRecentQueue: (id: string, body: RecentQueueSave) =>
    request<RecentQueue>(`/me/queues/${enc(id)}`, { method: 'PUT', body }),
  deleteRecentQueue: (id: string) => request<unknown>(`/me/queues/${enc(id)}`, { method: 'DELETE' }),
  playerState: () =>
    request<{
      trackRef: { kind: 'server'; id: string } | { kind: 'local'; fingerprint: string } | null;
      positionMs: number;
      queue: unknown[];
      index: number;
      shuffle: boolean;
      repeat: 'off' | 'all' | 'one';
      updatedAt?: number;
    }>('/me/player-state'),
  savePlayerState: (body: {
    trackRef: { kind: 'server'; id: string } | null;
    positionMs: number;
    queue: unknown[];
    index: number;
    shuffle: boolean;
    repeat: 'off' | 'all' | 'one';
  }) => request<{ ok: boolean }>('/me/player-state', { method: 'PUT', body }),

  // The signed-in user
  me: () => request<User>('/me'),
  settings: () => request<Record<string, unknown>>('/me/settings'),
  saveSettings: (body: Record<string, unknown>) => request<{ ok: boolean }>('/me/settings', { method: 'PUT', body }),
  libraryTracks: ({
    filter = 'all',
    sort = 'addedAt',
    limit,
    cursor,
  }: {
    filter?: 'all' | 'liked';
    sort?: 'addedAt' | 'playCount' | 'title' | 'artist' | 'album' | 'durationMs';
    limit?: number;
    cursor?: string;
  } = {}) =>
    request<Page<Track>>('/me/library/tracks', {
      params: { filter, sort, limit, cursor },
    }),
  favourites: () => request<Page<Track>>('/me/favourites/tracks'),
  /** Just the ids, for the apps' heart state: no metadata lookups. */
  favouriteIds: () => request<{ ids: string[] }>('/me/favourites/ids'),
  // Saving one sends what the app knows about it (`meta`): the backend may never have seen
  // an item found in-app.
  setFavourite: (trackId: string, favourite: boolean, track?: Track) =>
    request<{ ok: boolean }>(`/me/favourites/tracks/${enc(trackId)}`, {
      method: favourite ? 'PUT' : 'DELETE',
      ...(favourite && track && { body: { meta: trackMeta(track) } }),
    }),
  /** Bulk unlike tracks: DELETE /me/favourites/tracks with body { ids: string[] }. */
  deleteTrackFavourites: (ids: string[]) =>
    request<RemovedCount>('/me/favourites/tracks', {
      method: 'DELETE',
      body: { ids },
    }),
  savedPlaylists: () => request<Page<SavedPlaylist>>('/me/saved-playlists'),
  /** Albums the user has saved (hearted). */
  libraryAlbums: () => request<Page<Album>>('/me/library/albums'),
  setAlbumFavourite: (albumId: string, favourite: boolean, meta?: AlbumMeta) =>
    request<{ ok: boolean }>(`/me/favourites/albums/${enc(albumId)}`, {
      method: favourite ? 'PUT' : 'DELETE',
      ...(favourite && meta && { body: { meta } }),
    }),
  setFollowing: async (artistId: string, following: boolean, artist?: Artist) => {
    useLibraryStore.getState().setArtistFollowed(artistId, following);
    try {
      return await request<{ ok: boolean }>(`/me/following/artists/${enc(artistId)}`, {
        method: following ? 'PUT' : 'DELETE',
        ...(following && artist && { body: { meta: artistMeta(artist) } }),
      });
    } catch (e) {
      useLibraryStore.getState().setArtistFollowed(artistId, !following);
      throw e;
    }
  },
  recentlyPlayed: (limit = 20) => request<Page<Track>>('/me/recently-played', { params: { limit } }),
  notPlayedLately: (limit = 20) => request<Page<Track>>('/me/not-played-lately', { params: { limit } }),
  mostPlayed: (limit = 20) => request<Page<Track>>('/me/most-played', { params: { limit } }),
  clearHistory: () =>
    request<RemovedCount>('/me/history', {
      method: 'DELETE',
    }),
  /** Plays the listener has actually heard; queued and sent by data/sync.ts. */
  reportPlays: (
    plays: {
      trackRef: { kind: 'server'; id: string } | { kind: 'local'; fingerprint: string };
      at: number;
      ms: number;
      meta?: TrackMeta;
    }[],
  ) =>
    request<{ ok: boolean }>('/me/sync', {
      method: 'POST',
      body: {
        // The song details matter: the backend may never have seen a song found in-app.
        plays: plays.map(({ trackRef, at, ms, meta }) => ({ trackRef, at, ms, meta })),
      },
      // A hung upload would hold the whole queue; time out and let sync.ts retry.
      timeoutMs: 15_000,
    }),

  // AI (forReference/ai-briefs/CONTRACT.md in the root repo). The AI names songs; songSearch finds them.
  // A model can take a while to answer, so these keep the long limit.
  aiYouMayLike: () => request<AiYouMayLike>('/me/ai/you-may-like', { timeoutMs: REQUEST_TIMEOUT_MS }),
  aiSearchPlan: (q: string) => request<AiSearchPlan>('/ai/search', { params: { q }, timeoutMs: REQUEST_TIMEOUT_MS }),
  aiPlaylistDraft: (body: { prompt: string; count: number }) =>
    request<AiPlaylistDraft>('/me/ai/playlist', { method: 'POST', body, timeoutMs: REQUEST_TIMEOUT_MS }),
  /** Signed in or not; the token goes along when there is one. */
  aiTitles: (items: PendingTitle[], options: { wait?: boolean } = {}) =>
    request<AiTitleFixes>('/ai/titles', {
      method: 'POST',
      body: { items, ...(options.wait ? { wait: true } : {}) },
      timeoutMs: REQUEST_TIMEOUT_MS,
    }),
  /** The songs on the first page of a song search (in-app YouTube first, like any search). */
  songSearch: async (q: string): Promise<Track[]> => {
    const page = await api.search(q, 'songs');
    return page.items.filter((item): item is SearchItem & { kind: 'track' } => item.kind === 'track');
  },

  // The user's playlists
  myPlaylists: () => request<Page<Playlist>>('/me/playlists'),
  myPlaylist: (id: string) => request<Playlist>(`/me/playlists/${enc(id)}`),
  myPlaylistTracks: (id: string) => request<Page<Track>>(`/me/playlists/${enc(id)}/tracks`),
  createPlaylist: (name: string) =>
    request<Playlist>('/me/playlists', {
      method: 'POST',
      body: { name, kind: 'synced' },
    }),
  deletePlaylist: (id: string) => request<{ ok: boolean }>(`/me/playlists/${enc(id)}`, { method: 'DELETE' }),
  /** Renames and/or re-describes an own playlist; an empty description clears it. */
  updatePlaylist: (id: string, body: { name?: string; description?: string }) =>
    request<Playlist>(`/me/playlists/${enc(id)}`, { method: 'PATCH', body }),
  addToPlaylist: (id: string, tracks: Track[]) =>
    request<{ ok: boolean }>(`/me/playlists/${enc(id)}/tracks`, {
      method: 'POST',
      body: { trackIds: tracks.map((t) => t.id), metas: trackMetas(tracks) },
    }),
  /**
   * Removes one playlist row: by its row id when the list knows it (the same song can be in
   * the playlist twice), by its position otherwise.
   */
  removeFromPlaylist: (id: string, entry: { entryId?: string; index: number }) =>
    request<{ ok: boolean }>(`/me/playlists/${enc(id)}/tracks`, {
      method: 'DELETE',
      body: entry.entryId ? { entryIds: [entry.entryId] } : { index: entry.index },
    }),
  /** Moves one playlist row (`entryId`) to position `to` (0-based, in the full list). */
  reorderPlaylist: (id: string, body: { entryId: string; to: number }) =>
    request<{ ok: boolean }>(`/me/playlists/${enc(id)}/tracks/order`, { method: 'PATCH', body }),
};

/** The user's own playlists live under /me; everything else is a YouTube playlist. */
export const isOwnPlaylist = (id: string) => id.startsWith('sonare:');
