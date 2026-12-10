import { Alert } from 'react-native';
import i18n from '../i18n';
import { useLibraryStore } from '../store/library';
import { showSnackbar } from '../store/snackbar';

/**
 * Asks first, then deletes one of the user's playlists. Resolves true once it is gone;
 * a failure is reported here, so callers only decide where to go next.
 */
export const confirmDeletePlaylist = (playlist: { id: string; name?: string }): Promise<boolean> => {
  return new Promise((resolve) => {
    Alert.alert(
      i18n.t('library:playlist.deleteConfirm'),
      i18n.t('library:playlist.removedEverywhere', { name: playlist.name ?? i18n.t('library:playlist.thisPlaylist') }),
      [
        { text: i18n.t('common:actions.cancel'), style: 'cancel', onPress: () => resolve(false) },
        {
          text: i18n.t('common:actions.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await useLibraryStore.getState().deletePlaylist(playlist.id);
              resolve(true);
            } catch {
              showSnackbar({
                title: i18n.t('library:playlist.couldNotDeleteTitle'),
                subtitle: i18n.t('library:trackList.checkConnection'),
                icon: 'warning',
              });
              resolve(false);
            }
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
};
