import React from 'react';
import { View, Alert, type LayoutChangeEvent } from 'react-native';
import { Text } from '../../components/ui/Text';
import { Pressable } from '../../components/ui/Pressable';
import { SegmentedControl } from '../../components/ui/Segmented';
import { useNavigation } from '@react-navigation/native';
import { useDownloadsStore } from '../../store/downloads';
import { useSettingsStore, type AudioQuality, type DownloadFormat } from '../../data/settings';
import { musicFolders, useLocalMusicStore } from '../../store/localMusic';
import { StreamCacheRow } from './PlaybackSection';
import Icon from '../../components/ui/Icon';
import { useThemeColors, useHardShadows } from '../../theme';
import { SECTION_LABELS } from './sections';
import { useTranslation } from 'react-i18next';
import { showErrorSnackbar } from '../../store/snackbar';
import type { SettingsSectionId } from './sections';

export const LibrarySection = ({
  layout,
}: {
  layout: (id: SettingsSectionId) => (event: LayoutChangeEvent) => void;
}) => {
  const hard = useHardShadows();
  const { t } = useTranslation(['settings', 'common', 'auth']);
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const musicPermission = useLocalMusicStore((state) => state.permission);
  const phoneSongs = useLocalMusicStore((state) => state.songs);
  const hiddenFolders = useLocalMusicStore((state) => state.hidden);
  const foldersSummary = React.useMemo(() => {
    if (musicPermission !== 'granted') return t('folders.allowAccess');
    const folders = musicFolders({ songs: phoneSongs, hidden: hiddenFolders });
    const shown = folders.filter((f) => !f.hidden).length;
    return folders.length === 0 ? t('folders.none') : t('folders.shown', { shown, count: folders.length });
  }, [musicPermission, phoneSongs, hiddenFolders, t]);
  const downloadQuality = useSettingsStore((s) => s.downloadQuality);
  const downloadFormat = useSettingsStore((s) => s.downloadFormat);
  const updateSettings = useSettingsStore((s) => s.update);
  const location = useDownloadsStore((s) => s.location);
  const doneCount = useDownloadsStore((s) => Object.values(s.items).filter((d) => d.status === 'done').length);
  const activeCount = useDownloadsStore(
    (s) => Object.values(s.items).filter((d) => d.status === 'queued' || d.status === 'downloading').length,
  );

  const changeLocation = async () => {
    try {
      await useDownloadsStore.getState().chooseLocation();
    } catch (e: unknown) {
      showErrorSnackbar(e, changeLocation, t('downloads.couldNotChangeFolder'));
    }
  };

  const locationOptions = () =>
    Alert.alert(t('downloads.downloadLocation'), t('downloads.locationBody', { location: location.label }), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      ...(location.treeUri
        ? [
            {
              text: t('downloads.useFolder', { folder: 'Music/Sonare' }),
              onPress: () => useDownloadsStore.getState().resetLocation(),
            },
          ]
        : []),
      { text: t('downloads.chooseFolder'), onPress: () => changeLocation() },
    ]);

  return (
    <View testID="settings-section-library" className="gap-2" onLayout={layout('library')}>
      <Text className="text-ov font-semibold text-t3 uppercase pl-1">{SECTION_LABELS.library}</Text>
      <View className="bg-s1 border border-ln rounded-lg overflow-hidden" style={hard.card}>
        <Pressable
          onPress={() => navigation.navigate('Folders')}
          className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="folder" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('common:nav.musicFolders')}</Text>
            <Text className="text-bs text-t3 truncate">{foldersSummary}</Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.t3} />
        </Pressable>

        <View className="px-4 py-3.5 gap-2.5 border-b border-ln">
          <View className="gap-0.5">
            <Text className="text-tm font-medium text-t1">{t('downloads.downloadQuality')}</Text>
            <Text className="text-bs text-t3">
              {downloadFormat === 'm4a' ? t('downloads.qualityHintM4a') : t('downloads.qualityHintOpus')}
            </Text>
          </View>
          <SegmentedControl
            options={[
              { value: 'low', label: t('qualities.lowShort') },
              { value: 'normal', label: t('qualities.normal') },
              { value: 'high', label: t('qualities.high') },
            ]}
            value={downloadQuality}
            onChange={(v) => updateSettings({ downloadQuality: v as AudioQuality })}
          />
        </View>
        <View className="px-4 py-3.5 gap-2.5 border-b border-ln">
          <View className="gap-0.5">
            <Text className="text-tm font-medium text-t1">{t('downloads.fileFormat')}</Text>
            <Text className="text-bs text-t3">{t('downloads.fileFormatDescription')}</Text>
          </View>
          <SegmentedControl
            options={[
              { value: 'opus', label: t('formats.opus') },
              { value: 'm4a', label: t('formats.m4a') },
            ]}
            value={downloadFormat}
            onChange={(v) => updateSettings({ downloadFormat: v as DownloadFormat })}
          />
        </View>
        <Pressable
          onPress={locationOptions}
          className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
          accessibilityRole="button"
          accessibilityLabel={t('downloads.downloadLocation')}
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="folder" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('downloads.downloadLocation')}</Text>
            <Text className="text-bs text-t3" numberOfLines={1}>
              {location.label}
            </Text>
          </View>
          <Text className="text-bs text-acc">{t('downloads.changeFolder')}</Text>
        </Pressable>
        <Pressable
          onPress={() => navigation.navigate('Downloads')}
          className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
          accessibilityRole="button"
          accessibilityLabel={t('downloads.manageDownloads')}
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="download" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('downloads.manageDownloads')}</Text>
            <Text className="text-bs text-t3">
              {activeCount > 0
                ? t('downloads.inProgressAndDownloaded', { activeCount, doneCount })
                : t('downloads.downloadedOnly', { doneCount })}
            </Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.t3} />
        </Pressable>
        <StreamCacheRow />
      </View>
    </View>
  );
};
