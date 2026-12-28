import { api } from '../data/api';
import type { Track } from '../data/types';
import i18n, { errorText } from '../i18n';
import { openInCurrentTab } from '../navigation/openInCurrentTab';
import { useLibraryStore } from '../store/library';
import { showSnackbar } from '../store/snackbar';

/** Saves a queue as a new playlist, named from the names already taken, and offers to open it. */
export const saveQueueAsPlaylist = async (tracks: Track[], nameFor: (taken: string[]) => string): Promise<void> => {
  const library = useLibraryStore.getState;
  try {
    // Asked again: a playlist made on another device takes its name too.
    await library().reloadPlaylists();
    const name = nameFor(library().playlists.map((p) => p.name));
    const { id } = await library().createPlaylist(name);
    try {
      await api.addToPlaylist(id, tracks);
    } catch (e) {
      // Without its songs it would only be an empty playlist in the way of the next try.
      await library()
        .deletePlaylist(id)
        .catch(() => {});
      throw e;
    }
    showSnackbar({
      title: i18n.t('player:queuePanel.savedAs', { name }),
      icon: 'playlist',
      action: { label: i18n.t('common:actions.open'), onPress: () => openInCurrentTab('Playlist', { id }) },
    });
    // For its number of songs and cover in the Library.
    library()
      .reloadPlaylists()
      .catch(() => {});
  } catch (e: unknown) {
    showSnackbar({ title: errorText(e, i18n.t('player:queuePanel.couldNotSave')) });
  }
};
