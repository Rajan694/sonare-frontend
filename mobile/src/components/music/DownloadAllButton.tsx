import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { IconButton } from '../ui/IconButton';
import Icon from '../ui/Icon';
import { useDownloadsStore, type DownloadItem } from '../../store/downloads';
import { useModeStore } from '../../store/mode';
import { confirmRemoveDownloads } from '../../lib/confirmRemoveDownloads';
import { showSnackbar } from '../../store/snackbar';
import { useThemeColors } from '../../theme';
import type { Track } from '../../data/types';

/**
 * Download every song of an album or playlist. While any are downloading it opens the
 * Downloads screen; once all are on the phone it offers to delete them.
 */
export const DownloadAllButton = ({ tracks }: { tracks: Track[] }) => {
  const navigation = useNavigation<any>();
  const online = useModeStore((s) => s.mode) === 'online';
  const items = useDownloadsStore((s) => s.items);
  const { t } = useTranslation(['library', 'common']);
  const colors = useThemeColors();
  const server = tracks.filter((x) => x.source === 'server');
  if (server.length === 0) return null;

  const mine = server.map((x) => items[x.id]);
  const done = mine.filter((d): d is DownloadItem => d?.status === 'done');
  const active = mine.some((d) => d?.status === 'queued' || d?.status === 'downloading');
  const all = done.length === server.length;

  if (!online && !all) return null;

  const onPress = () => {
    if (active) return navigation.navigate('Downloads');
    if (all) return confirmRemoveDownloads(done);
    useDownloadsStore.getState().enqueue(server);
    const left = server.length - done.length;
    showSnackbar({
      title: t('download.added'),
      subtitle: t('trackList.willBeSaved', {
        count: left,
        location: useDownloadsStore.getState().location.label,
      }),
      icon: 'download',
    });
  };

  return (
    <IconButton
      icon={<Icon name={all ? 'check' : 'download'} size={20} color={all || active ? colors.acc : colors.t2} />}
      size={44}
      onPress={onPress}
      accessibilityLabel={
        all ? t('download.deleteAllTip') : active ? t('download.activeOpenAria') : t('download.downloadAll')
      }
    />
  );
};
