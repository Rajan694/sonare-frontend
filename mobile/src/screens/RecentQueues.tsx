import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { Artwork } from '../components/music/Artwork';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { IconButton } from '../components/ui/IconButton';
import Icon from '../components/ui/Icon';
import { Sheet } from '../components/ui/Sheet';
import { Text } from '../components/ui/Text';
import { api } from '../data/api';
import { refreshRecentQueues } from '../data/sync';
import { errorText } from '../i18n';
import { cn } from '../lib/cn';
import { formatRelativeTime } from '../lib/format';
import { playRecentQueue } from '../lib/playRecentQueue';
import { useTrackArtwork } from '../store/deviceArt';
import { useDownloadsStore } from '../store/downloads';
import { useLibraryStore } from '../store/library';
import { useLocalMusicStore } from '../store/localMusic';
import { useModeStore } from '../store/mode';
import { useNetworkStore } from '../store/network';
import { canPlay, usePlayerStore } from '../store/player';
import { forgetQueue, useRecentQueuesStore } from '../store/recentQueues';
import { showSnackbar } from '../store/snackbar';
import { useStreamCacheStore } from '../store/streamCache';
import { useThemeColors } from '../theme';
import { earlierQueues, instantName, pickSongs, type DeviceQueue } from '../../../shared/player/recentQueues';

/** The AI needs a few seconds for a name; the list asks for it once more after this. */
const NAME_WAIT_MS = 15_000;

/** The queue playing now, and up to 10 played before it (opened from the Queue screen). */
export const RecentQueuesScreen = () => {
  const { t } = useTranslation(['player', 'common']);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const online = useModeStore((state) => state.mode) === 'online';
  const connected = useNetworkStore((state) => state.connected);
  const saved = useRecentQueuesStore((state) => state.items);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const queue = usePlayerStore((state) => state.queue);
  const index = usePlayerStore((state) => state.index);
  const playingFrom = usePlayerStore((state) => state.playingFrom);
  const recentId = usePlayerStore((state) => state.recentId);
  // What can play here changes with the files on the phone.
  useDownloadsStore((state) => state.items);
  useLocalMusicStore((state) => state.songs);
  useStreamCacheStore((state) => state.complete);
  const [menu, setMenu] = useState<DeviceQueue | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const queues = earlierQueues(saved, { playingFrom, recentId });
  const playingName =
    saved.find((q) => q.id === recentId)?.name ?? instantName(playingFrom, pickSongs(queue, index).tracks);

  useEffect(() => {
    refreshRecentQueues();
    const timer = setTimeout(() => {
      if (useRecentQueuesStore.getState().items.some((q) => q.nameState === 'pending')) refreshRecentQueues();
    }, NAME_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  const saveAsPlaylist = async ({ name, tracks }: DeviceQueue) => {
    setMenuOpen(false);
    try {
      const playlist = await useLibraryStore.getState().createPlaylist(name);
      await api.addToPlaylist(playlist.id, tracks);
      showSnackbar({ title: t('queuePanel.savedAs', { name }), icon: 'playlist' });
      await useLibraryStore.getState().reloadPlaylists();
    } catch (e: unknown) {
      showSnackbar({ title: errorText(e, t('queuePanel.couldNotSave')) });
    }
  };

  const detail = (entry: DeviceQueue, here: number): string => {
    const total = entry.tracks.length;
    if (!online || !connected) return t('recentQueues.onDevice', { here, total });
    if (here < total) return t('recentQueues.canPlay', { here, total });
    return `${t('songs', { count: entry.trackCount })} · ${formatRelativeTime(entry.lastPlayedAt)}`;
  };

  return (
    <Screen scrollable={false}>
      <Header
        title={t('recentQueues.title')}
        titleAlign="start"
        left={
          <IconButton
            icon={<Icon name="chevron-left" size={22} color={colors.t1} />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('common:actions.back')}
          />
        }
      />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 24 }}
      >
        {currentTrack && (
          <View className="mb-6">
            <Text className="text-t3 text-ov uppercase mb-2 px-2">{t('queuePanel.nowPlaying')}</Text>
            <View className="flex-row items-center gap-3 p-2 bg-s2 border border-ln2 rounded-md">
              <Cover track={currentTrack} />
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className={cn('text-tm', online ? 'text-acc' : 'text-goldtx')} numberOfLines={1}>
                  {playingName}
                </Text>
                <Text className="text-bs text-t2" numberOfLines={1}>
                  {t('songs', { count: queue.length })}
                </Text>
              </View>
            </View>
          </View>
        )}

        {queues.length === 0 ? (
          <EmptyState icon="clock" title={t('recentQueues.empty')} body={t('recentQueues.emptyDesc')} />
        ) : (
          queues.map((entry) => {
            const here = entry.tracks.filter(canPlay).length;
            return (
              <View key={entry.id} className="flex-row items-center">
                <Pressable
                  className={cn('flex-1 flex-row items-center gap-3 px-2 py-2 min-w-0', here === 0 && 'opacity-50')}
                  disabled={here === 0}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: here === 0 }}
                  accessibilityLabel={t('common:card.play', { title: entry.name })}
                  onPress={() => {
                    void playRecentQueue(entry);
                    navigation.goBack();
                  }}
                >
                  <Cover track={entry.tracks[entry.position] ?? entry.tracks[0]} />
                  <View className="flex-1 gap-0.5 min-w-0">
                    <Text className="text-tm text-t1" numberOfLines={1}>
                      {entry.name}
                    </Text>
                    <Text className="text-bs text-t2" numberOfLines={1}>
                      {detail(entry, here)}
                    </Text>
                  </View>
                </Pressable>
                <IconButton
                  icon={<Icon name="more" size={20} color={colors.t2} />}
                  onPress={() => {
                    setMenu(entry);
                    setMenuOpen(true);
                  }}
                  accessibilityLabel={t('common:card.moreOptionsFor', { title: entry.name })}
                />
              </View>
            );
          })
        )}
      </ScrollView>

      {/* The entry stays set while the sheet slides away, so its content doesn't vanish first. */}
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)}>
        {menu && (
          <View className="px-6 pb-6 gap-2">
            <Text className="text-t1 text-h2 font-medium" numberOfLines={1}>
              {menu.name}
            </Text>
            {menu.sourceKey === null && online && connected && (
              <Button
                variant="ghost"
                className="justify-start px-2 py-3"
                icon={<Icon name="playlist" size={18} color={colors.t1} />}
                onPress={() => void saveAsPlaylist(menu)}
              >
                {t('queuePanel.saveAsPlaylist')}
              </Button>
            )}
            <Button
              variant="ghost"
              className="justify-start px-2 py-3"
              icon={<Icon name="trash" size={18} color={colors.t1} />}
              onPress={() => {
                setMenuOpen(false);
                forgetQueue(menu.id);
              }}
            >
              {t('common:actions.remove')}
            </Button>
          </View>
        )}
      </Sheet>
    </Screen>
  );
};

const Cover = ({ track }: { track: DeviceQueue['tracks'][number] }) => (
  <Artwork uri={useTrackArtwork(track, 140)} size={44} className="rounded-sm" />
);
