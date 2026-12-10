import { Alert } from 'react-native';
import i18n from '../i18n';
import { useDownloadsStore, type DownloadItem } from '../store/downloads';
import { showSnackbar } from '../store/snackbar';

/**
 * Asks first, then deletes downloads: finished files from the folder they were saved to,
 * unfinished ones with their partial data. A file that moved (or can't be deleted) is only
 * taken off the list, and the user is told so.
 */
export const confirmRemoveDownloads = (items: DownloadItem[]) => {
  const done = items.some((d) => d.status === 'done');
  const title =
    items.length === 1
      ? i18n.t('library:download.deleteOneTitle', { title: items[0].title })
      : i18n.t('library:download.deleteManyTitle', { count: items.length });
  Alert.alert(title, done ? i18n.t('library:download.fileDeletedNote') : undefined, [
    { text: i18n.t('common:actions.cancel'), style: 'cancel' },
    {
      text: i18n.t('common:actions.delete'),
      style: 'destructive',
      onPress: async () => {
        let kept = 0;
        let reason: string | undefined;
        for (const d of items) {
          const r = await useDownloadsStore.getState().remove(d.id);
          if (!r.fileDeleted && d.status === 'done') {
            kept++;
            reason = r.reason;
          }
        }
        if (kept > 0) {
          showSnackbar({
            title: i18n.t('library:download.removed'),
            subtitle:
              items.length === 1
                ? i18n.t('library:download.onlyRemovedReason', {
                    reason: reason ?? i18n.t('library:download.fileCouldNotBeDeleted'),
                  })
                : i18n.t('library:download.keptSentence', { count: kept }),
            icon: 'trash',
          });
        } else {
          showSnackbar({ title: i18n.t('library:download.removed'), icon: 'trash' });
        }
      },
    },
  ]);
};
