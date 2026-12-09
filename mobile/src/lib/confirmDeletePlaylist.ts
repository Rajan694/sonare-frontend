import { Alert } from 'react-native';
import i18n from '../i18n';
import { useLibraryStore } from '../store/library';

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
              Alert.alert(i18n.t('library:playlist.couldNotDeleteTitle'), i18n.t('library:trackList.checkConnection'));
              resolve(false);
            }
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
};
