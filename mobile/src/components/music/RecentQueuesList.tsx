import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Artwork } from './Artwork';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { IconButton } from '../ui/IconButton';
import Icon from '../ui/Icon';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { refreshRecentQueues } from '../../data/sync';
import { playingQueueName, queueName } from '../../i18n';
import { cn } from '../../lib/cn';
import { formatRelativeTime } from '../../lib/format';
import { playRecentQueue } from '../../lib/playRecentQueue';
import { saveQueueAsPlaylist } from '../../lib/saveQueueAsPlaylist';
import { useTrackArtwork } from '../../store/deviceArt';
import { useDownloadsStore } from '../../store/downloads';
import { useLocalMusicStore } from '../../store/localMusic';
import { useModeStore } from '../../store/mode';
import { useNetworkStore } from '../../store/network';
import { canPlay, usePlayerStore } from '../../store/player';
import { forgetQueue, useRecentQueuesStore } from '../../store/recentQueues';
import { useStreamCacheStore } from '../../store/streamCache';
import { useThemeColors } from '../../theme';
import { freePlaylistName } from '../../../../shared/player/playlistNames';
import { earlierQueues, ownSongCount, type DeviceQueue } from '../../../../shared/player/recentQueues';

/** The open list looks at the clock this often ("5 minutes ago"), and for names the AI still owes. */
const TICK_MS = 15_000;
/** The AI needs a few seconds for a name; after this many looks it isn't coming soon. */
const NAME_LOOKS = 4;

interface RecentQueuesListProps {
  paddingBottom: number;
  /** A queue from the list started playing. */
  onPlayed?: () => void;
}

/** The queue playing now, and up to 10 played before it: from the Queue screen and in the Library. */
export const RecentQueuesList = ({ paddingBottom, onPlayed }: RecentQueuesListProps) => {
  const { t } = useTranslation(['player', 'common']);
  const colors = useThemeColors();
  const online = useModeStore((state) => state.mode) === 'online';
  const connected = useNetworkStore((state) => state.connected);
  const saved = useRecentQueuesStore((state) => state.items);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const queue = usePlayerStore((state) => state.queue);
  const index = usePlayerStore((state) => state.index);
  const listTotal = usePlayerStore((state) => state.listTotal);
  const playingFrom = usePlayerStore((state) => state.playingFrom);
  const recentId = usePlayerStore((state) => state.recentId);
  // What can play here changes with the files on the phone.
  useDownloadsStore((state) => state.items);
  useLocalMusicStore((state) => state.songs);
  useStreamCacheStore((state) => state.complete);
  const [menu, setMenu] = useState<DeviceQueue | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [, setTick] = useState(0);

  const playing = { queue, index, playingFrom, recentId, listTotal };
  const queues = earlierQueues(saved, playing);

  useEffect(() => {
    refreshRecentQueues();
    let looks = 0;
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      if (looks >= NAME_LOOKS || !useRecentQueuesStore.getState().items.some((q) => q.nameState === 'pending')) return;
      looks += 1;
      refreshRecentQueues();
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const saveAsPlaylist = (entry: DeviceQueue) => {
    setMenuOpen(false);
    void saveQueueAsPlaylist(entry.tracks, (taken) => freePlaylistName(queueName(entry), taken));
  };

  const detail = (entry: DeviceQueue, here: number): string => {
    const total = entry.tracks.length;
    if (!online || !connected) return t('recentQueues.onDevice', { here, total });
    if (here < total) return t('recentQueues.canPlay', { here, total });
    return `${t('songs', { count: entry.trackCount })} · ${formatRelativeTime(entry.lastPlayedAt)}`;
  };

  return (
    <>
      <ScrollView className="flex-1" contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 16, paddingBottom }}>
        {currentTrack && (
          <View className="mb-6">
            <Text className="text-t3 text-ov uppercase mb-2 px-2">{t('queuePanel.nowPlaying')}</Text>
            <View className="flex-row items-center gap-3 p-2 bg-s2 border border-ln2 rounded-md">
              <Cover track={currentTrack} />
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className={cn('text-tm', online ? 'text-acc' : 'text-goldtx')} numberOfLines={1}>
                  {playingQueueName(playing, saved)}
                </Text>
                <Text className="text-bs text-t2" numberOfLines={1}>
                  {t('songs', { count: ownSongCount(playing) })}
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
                  accessibilityLabel={t('common:card.play', { title: queueName(entry) })}
                  onPress={() => {
                    void playRecentQueue(entry);
                    onPlayed?.();
                  }}
                >
                  <Cover track={entry.tracks[entry.position] ?? entry.tracks[0]} />
                  <View className="flex-1 gap-0.5 min-w-0">
                    <Text className="text-tm text-t1" numberOfLines={1}>
                      {queueName(entry)}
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
                  accessibilityLabel={t('common:card.moreOptionsFor', { title: queueName(entry) })}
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
              {queueName(menu)}
            </Text>
            {menu.sourceKey === null && online && connected && (
              <Button
                variant="ghost"
                className="justify-start px-2 py-3"
                icon={<Icon name="playlist" size={18} color={colors.t1} />}
                onPress={() => saveAsPlaylist(menu)}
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
                forgetQueue(menu);
              }}
            >
              {t('common:actions.remove')}
            </Button>
          </View>
        )}
      </Sheet>
    </>
  );
};

const Cover = ({ track }: { track: DeviceQueue['tracks'][number] }) => (
  <Artwork uri={useTrackArtwork(track, 140)} size={44} className="rounded-sm" />
);
