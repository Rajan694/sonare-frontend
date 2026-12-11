import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { useNavigation } from '@react-navigation/native';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { IconButton } from '../components/ui/IconButton';
import { Button } from '../components/ui/Button';
import { Switch } from '../components/ui/Switch';
import Icon from '../components/ui/Icon';
import { folderLabel, musicFolders, useLocalMusicStore } from '../store/localMusic';
import { openAppSettings } from '../lib/musicPermission';
import { formatBytes } from '../lib/format';
import { useTranslation } from 'react-i18next';
import { useThemeColors, useHardShadows } from '../theme';

/**
 * Music folders on the phone: every folder Android knows holds music, with a switch to show or
 * hide its songs in Offline Mode (Library, Home, Search). Reading them needs the music and
 * audio permission; this screen asks for it, or sends the user to the app's settings once
 * Android won't ask again.
 */
export const FoldersScreen = () => {
  const hard = useHardShadows();
  const { t } = useTranslation(['library', 'common', 'settings']);
  const navigation = useNavigation<any>();
  const permission = useLocalMusicStore((state) => state.permission);
  const songs = useLocalMusicStore((state) => state.songs);
  const hidden = useLocalMusicStore((state) => state.hidden);
  const scanning = useLocalMusicStore((state) => state.scanning);
  const error = useLocalMusicStore((state) => state.error);
  const scan = useLocalMusicStore((state) => state.scan);
  const requestAccess = useLocalMusicStore((state) => state.requestAccess);
  const setHidden = useLocalMusicStore((state) => state.setHidden);
  const folders = useMemo(() => musicFolders({ songs, hidden }), [songs, hidden]);
  const colors = useThemeColors();

  const header = (
    <Header
      titleAlign="start"
      title={t('folder.title')}
      left={
        <IconButton
          icon={<Icon name="back" size={20} color={colors.t1} />}
          onPress={() => navigation.goBack()}
          accessibilityLabel={t('common:actions.goBack')}
        />
      }
      right={
        permission === 'granted' ? (
          <IconButton
            icon={
              scanning ? (
                <ActivityIndicator size="small" color={colors.t2} />
              ) : (
                <Icon name="refresh" size={18} color={colors.t2} />
              )
            }
            onPress={() => void scan()}
            disabled={scanning}
            accessibilityLabel={t('folder.scanAgain')}
          />
        ) : undefined
      }
    />
  );

  if (permission !== 'granted') {
    const blocked = permission === 'blocked';
    return (
      <Screen scrollable={false} className="bg-s0">
        {header}
        <View className="flex-1 items-center justify-center px-8 pb-40 gap-3">
          <View className="w-14 h-14 rounded-full bg-goldbg items-center justify-center mb-1">
            <Icon name="folder" size={22} color={colors.goldtx} />
          </View>
          <Text className="text-t1 text-tl font-medium text-center">{t('folder.seeMusicTitle')}</Text>
          <Text className="text-t3 text-bm text-center max-w-[300px]">
            {blocked ? t('folder.blockedBody') : t('folder.allowBody')}
          </Text>
          <Button
            variant="accent"
            className="mt-2"
            onPress={() => void (blocked ? openAppSettings() : requestAccess())}
          >
            {blocked ? t('settings:musicAccess.openSettings') : t('folder.allowAccess')}
          </Button>
        </View>
      </Screen>
    );
  }

  return (
    <Screen scrollable={false} className="bg-s0">
      {header}
      <ScrollView contentContainerClassName="px-[22px] pb-40 gap-3">
        <Text className="text-t3 text-bs">{t('folder.phoneIntro')}</Text>
        {error && (
          <View className="flex-row items-center gap-3 p-3 rounded-md bg-s1 border border-ln" style={hard.card}>
            <Text className="flex-1 text-t2 text-bs">{error}</Text>
            <Button variant="outline" size="sm" onPress={() => void scan()}>
              {t('common:actions.tryAgain')}
            </Button>
          </View>
        )}
        {folders.length === 0 && !scanning && !error ? (
          <View className="items-center py-16 gap-2">
            <Text className="text-t1 text-tm font-medium">{t('folder.phoneEmptyTitle')}</Text>
            <Text className="text-t3 text-bs text-center max-w-[280px]">{t('folder.phoneEmptyBody')}</Text>
          </View>
        ) : (
          <View className="bg-s1 border border-ln rounded-lg overflow-hidden" style={hard.card}>
            {folders.map((folder, i) => (
              <View
                key={folder.path}
                className={`flex-row items-center gap-3.5 px-4 py-3 ${i > 0 ? 'border-t border-ln' : ''}`}
              >
                <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                  <Icon name="folder" size={18} color={folder.hidden ? colors.t4 : colors.goldtx} />
                </View>
                <View className="flex-1 min-w-0 gap-0.5">
                  <Text numberOfLines={1} className="text-tm font-medium text-t1">
                    {folderLabel(folder)}
                  </Text>
                  <Text numberOfLines={1} className="text-bs text-t3">
                    {t('folder.rowMeta', {
                      path: folder.path,
                      count: folder.songCount,
                      size: formatBytes(folder.bytes),
                    })}
                  </Text>
                </View>
                <Switch
                  value={!folder.hidden}
                  onValueChange={(on) => setHidden(folder.path, !on)}
                  accessibilityLabel={t('folder.show', { name: folder.name })}
                />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
};
