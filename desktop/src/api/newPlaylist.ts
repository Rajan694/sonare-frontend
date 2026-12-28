import { api } from './api';
import { notifyPlaylistsChanged } from './hooks';
import { promptDialog } from '../store/dialogs';
import { showToast } from '../store/toasts';
import type { Playlist, Track } from '../types';
import i18n, { errorText } from '../i18n';

const failure = (e: unknown, fallback: string): string => errorText(e, fallback);

/**
 * Asks for a name in the app's own dialog and creates a synced playlist; null when cancelled. A
 * failed create keeps the dialog open with the error and the name.
 */
export const createPlaylistWithPrompt = async (
  options: { title?: string; initialValue?: string; confirmLabel?: string } = {},
): Promise<Playlist | null> => {
  const made: { playlist?: Playlist } = {};
  const name = await promptDialog({
    title: options.title ?? i18n.t('library:playlist.new'),
    label: i18n.t('library:playlist.nameLabel'),
    placeholder: i18n.t('library:playlist.namePlaceholder'),
    initialValue: options.initialValue,
    confirmLabel: options.confirmLabel ?? i18n.t('common:dialog.create'),
    submit: async (text) => {
      try {
        made.playlist = await api.createPlaylist({ name: text, kind: 'synced' });
        notifyPlaylistsChanged();
        return null;
      } catch (e) {
        return failure(e, i18n.t('library:playlist.couldNotCreatePrompt'));
      }
    },
  });
  return name ? (made.playlist ?? null) : null;
};

/**
 * Asks for a new name for one of the user's playlists and saves it; the new name, or null. A
 * failed save keeps the dialog open with the error and the typed name.
 */
export const renamePlaylistWithPrompt = async (playlist: { id: string; name: string }): Promise<string | null> => {
  const name = await promptDialog({
    title: i18n.t('library:playlist.renameTitle'),
    label: i18n.t('library:playlist.nameLabel'),
    placeholder: i18n.t('library:playlist.namePlaceholder'),
    initialValue: playlist.name,
    confirmLabel: i18n.t('common:actions.rename'),
    maxLength: 100,
    submit: async (text) => {
      if (text === playlist.name) return null;
      try {
        await api.updatePlaylist(playlist.id, { name: text });
        notifyPlaylistsChanged();
        return null;
      } catch (e) {
        return failure(e, i18n.t('library:playlist.couldNotRename'));
      }
    },
  });
  if (!name || name === playlist.name) return null;
  showToast({ title: i18n.t('library:playlist.renamed'), description: name, icon: 'check' });
  return name;
};

/** Creates a synced playlist; null (after a toast) when it failed. */
export const createPlaylistNamed = async (name: string): Promise<Playlist | null> => {
  try {
    const created = await api.createPlaylist({ name, kind: 'synced' });
    notifyPlaylistsChanged();
    return created;
  } catch (e) {
    showToast({
      title: i18n.t('library:playlist.couldNotCreate'),
      description: errorText(e),
      icon: 'info',
    });
    return null;
  }
};

/** Saves a queue as a new playlist and says so in a toast; null when it failed. */
export const saveQueueAsPlaylist = async (
  tracks: Track[],
  nameFor: (taken: string[]) => string,
): Promise<Playlist | null> => {
  try {
    const existing = await api.getMyPlaylists();
    const name = nameFor(existing.items.map((p) => p.name));
    const playlist = await api.createPlaylist({ name, kind: 'synced' });
    try {
      await api.addTracksToPlaylist(playlist.id, tracks);
    } catch (e) {
      // Without its songs it would only be an empty playlist in the way of the next try.
      await api.deleteMyPlaylist(playlist.id).catch(() => {});
      throw e;
    }
    notifyPlaylistsChanged();
    showToast({ title: i18n.t('player:toasts.playlistSaved'), description: name, icon: 'playlist', variant: 'acc' });
    return playlist;
  } catch {
    showToast({ title: i18n.t('player:toasts.couldNotSavePlaylist'), icon: 'info' });
    return null;
  }
};

/** Adds the tracks and says so in a toast; false when it failed. */
export const addTracksWithToast = async (playlist: { id: string; name: string }, tracks: Track[]): Promise<boolean> => {
  try {
    await api.addTracksToPlaylist(playlist.id, tracks);
    notifyPlaylistsChanged();
    showToast({
      title: i18n.t('library:playlist.addedTo', { name: playlist.name }),
      description: tracks.length === 1 ? tracks[0].title : i18n.t('common:count.songs', { count: tracks.length }),
      icon: 'playlist',
      variant: 'acc',
    });
    return true;
  } catch {
    showToast({ title: i18n.t('library:playlist.couldNotAdd'), icon: 'info' });
    return false;
  }
};
