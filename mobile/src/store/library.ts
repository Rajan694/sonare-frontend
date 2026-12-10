import { create } from 'zustand';
import { api } from '../data/api';
import type { Playlist, Track } from '../data/types';
import { showErrorSnackbar } from './snackbar';
import { isNetworkError } from '../../../shared/i18n/errorText';
import i18n from '../i18n';
import { tap as tapHaptic } from '../lib/haptics';

/**
 * The signed-in user's favourites, playlists and followed artists, shared so a heart toggled on one screen
 * shows on every other. Loaded after sign-in; cleared on sign-out.
 */
interface LibraryStore {
  favouriteIds: Record<string, true>;
  playlists: Playlist[];
  playlistsLoaded: boolean;
  followingArtistIds: Record<string, true>;
  load: () => Promise<void>;
  reset: () => void;
  isFavourite: (trackId: string) => boolean;
  toggleFavourite: (track: Track) => Promise<void>;
  isArtistFollowed: (artistId: string) => boolean;
  setArtistFollowed: (artistId: string, following: boolean) => void;
  reloadPlaylists: () => Promise<void>;
  createPlaylist: (name: string) => Promise<Playlist>;
  /** Rejects if the server refuses; the playlist stays listed until it is really gone. */
  deletePlaylist: (id: string) => Promise<void>;
  addToPlaylist: (playlistId: string, track: Track | Track[]) => Promise<void>;
  /** Bulk un-favourite tracks optimistically; rolls back if server fails. */
  removeFavourites: (trackIds: string[]) => Promise<void>;
}

/** Artist pages from the in-app catalog can't ask the backend who you follow; this list answers. */
const followKey = (artistId: string) => (artistId.startsWith('yt:') ? artistId : `yt:${artistId}`);

export const useLibraryStore = create<LibraryStore>((set, get) => ({
  favouriteIds: {},
  playlists: [],
  playlistsLoaded: false,
  followingArtistIds: {},

  load: async () => {
    // One snackbar for the whole load, and none offline: a signed-in launch without a
    // connection is normal, and the downloads still play.
    let failure: unknown;
    const failed = <T>(p: Promise<T>): Promise<T | null> =>
      p.catch((e) => {
        if (!isNetworkError(e)) failure ??= e;
        return null;
      });
    const [favourites, lists, artists] = await Promise.all([
      failed(api.favouriteIds()),
      failed(api.myPlaylists()),
      failed(api.libraryArtists()),
    ]);
    set({
      ...(favourites && {
        favouriteIds: Object.fromEntries(favourites.ids.map((id) => [id, true as const])),
      }),
      ...(lists && { playlists: lists.items }),
      // The library also lists artists of liked songs; only `following` ones are followed.
      ...(artists && {
        followingArtistIds: Object.fromEntries(
          artists.items.filter((a) => a.following).map((a) => [followKey(a.id), true as const]),
        ),
      }),
      playlistsLoaded: true,
    });
    if (failure) showErrorSnackbar(failure, () => void get().load(), i18n.t('library:error.couldNotLoadLibrary'));
  },

  reset: () => set({ favouriteIds: {}, playlists: [], playlistsLoaded: false, followingArtistIds: {} }),

  isFavourite: (trackId) => !!get().favouriteIds[trackId],

  isArtistFollowed: (artistId) => !!get().followingArtistIds[followKey(artistId)],

  setArtistFollowed: (artistId, following) =>
    set((state) => {
      const next = { ...state.followingArtistIds };
      if (following) next[followKey(artistId)] = true;
      else delete next[followKey(artistId)];
      return { followingArtistIds: next };
    }),

  toggleFavourite: async (track) => {
    const next = !get().favouriteIds[track.id];
    tapHaptic();
    const apply = (on: boolean) =>
      set((state) => {
        const ids = { ...state.favouriteIds };
        if (on) ids[track.id] = true;
        else delete ids[track.id];
        return { favouriteIds: ids };
      });
    // Optimistic; undone if the server refuses.
    apply(next);
    try {
      await api.setFavourite(track.id, next, track);
    } catch (e) {
      apply(!next);
      throw e;
    }
  },

  reloadPlaylists: async () => {
    try {
      const lists = await api.myPlaylists();
      set({ playlists: lists.items, playlistsLoaded: true });
    } catch (e) {
      set({ playlistsLoaded: true });
      throw e;
    }
  },

  createPlaylist: async (name) => {
    const playlist = await api.createPlaylist(name);
    set((state) => ({ playlists: [playlist, ...state.playlists] }));
    return playlist;
  },

  deletePlaylist: async (id) => {
    await api.deletePlaylist(id);
    set((state) => ({ playlists: state.playlists.filter((p) => p.id !== id) }));
  },

  addToPlaylist: async (playlistId, track) => {
    const tracks = Array.isArray(track) ? track : [track];
    await api.addToPlaylist(playlistId, tracks);
    await get()
      .reloadPlaylists()
      .catch((e) =>
        showErrorSnackbar(
          e,
          () =>
            void get()
              .reloadPlaylists()
              .catch(() => {}),
          i18n.t('library:error.couldNotLoadPlaylists'),
        ),
      );
  },

  removeFavourites: async (trackIds: string[]) => {
    const prev = get().favouriteIds;
    const next = { ...prev };
    for (const id of trackIds) {
      delete next[id];
    }
    set({ favouriteIds: next });
    try {
      await api.deleteTrackFavourites(trackIds);
    } catch (e) {
      set({ favouriteIds: prev });
      throw e;
    }
  },
}));

/**
 * Hearts or un-hearts a song; when the server refuses, the heart is already back and a
 * snackbar says which way failed, with Retry trying the same change again.
 */
export const toggleFavouriteOrSay = (track: Track): void => {
  const liking = !useLibraryStore.getState().favouriteIds[track.id];
  useLibraryStore
    .getState()
    .toggleFavourite(track)
    .catch((e) =>
      showErrorSnackbar(
        e,
        () => toggleFavouriteOrSay(track),
        i18n.t(liking ? 'library:toast.couldNotSaveLibrary' : 'library:toast.couldNotRemoveLibrary'),
      ),
    );
};
