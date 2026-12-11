import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, RefreshControl } from 'react-native';
import { Text } from '../ui/Text';
import { Pressable } from '../ui/Pressable';
import { IconButton } from '../ui/IconButton';
import { Button } from '../ui/Button';
import { Artwork } from './Artwork';
import { formatBytes, formatDate } from '../../lib/format';
import Icon from '../ui/Icon';
import { artworkUrl } from '../../data/config';
import { useBottomOverlayHeight } from '../../hooks/useBottomOverlayHeight';
import { usePlayerStore } from '../../store/player';
import { useModeStore } from '../../store/mode';
import {
  useDownloadsStore,
  downloadProgress,
  downloadTrack,
  downloadedTracks,
  type DownloadItem,
} from '../../store/downloads';
import { cn } from '../../lib/cn';
import { confirmRemoveDownloads } from '../../lib/confirmRemoveDownloads';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { useThemeColors, useHardShadows } from '../../theme';

const statusLine = (d: DownloadItem): string => {
  const pct = downloadProgress(d);
  const size =
    d.totalBytes > 0
      ? i18n.t('library:download.sizeLine', {
          received: formatBytes(d.receivedBytes),
          total: formatBytes(d.totalBytes),
          pct: Math.round((pct ?? 0) * 100),
        })
      : d.receivedBytes > 0
        ? formatBytes(d.receivedBytes)
        : '';
  switch (d.status) {
    case 'queued':
      return size ? i18n.t('library:download.state.waitingSize', { size }) : i18n.t('library:download.state.waiting');
    case 'downloading':
      return size || i18n.t('library:download.starting');
    case 'paused':
      return size ? i18n.t('library:download.state.pausedSize', { size }) : i18n.t('library:download.paused');
    case 'failed':
      return d.error
        ? i18n.t('library:download.state.failedReason', { reason: d.error })
        : i18n.t('library:download.state.failed');
    default:
      return '';
  }
};

const fileLine = (d: DownloadItem): string => {
  return [
    d.codec && d.bitrateKbps ? `${d.codec} ${d.bitrateKbps} kbps` : d.codec,
    d.totalBytes ? formatBytes(d.totalBytes) : null,
    d.completedAt ? formatDate(new Date(d.completedAt)) : null,
  ]
    .filter(Boolean)
    .join(' · ');
};

const Row = ({
  d,
  children,
  sub,
  subClass,
  onPress,
}: {
  d: DownloadItem;
  children: React.ReactNode;
  sub: React.ReactNode;
  subClass?: string;
  onPress?: () => void;
}) => {
  return (
    <Pressable onPress={onPress} disabled={!onPress} className="flex-row items-center gap-3 px-3 py-2.5">
      <Artwork uri={artworkUrl({ thumbnail: d.thumbnail ?? `/api/v1/tracks/${d.id}/artwork` }, 64)} size={44} />
      <View className="flex-1 min-w-0 gap-0.5">
        <Text className="text-t1 text-tm font-medium" numberOfLines={1}>
          {d.title}
        </Text>
        <Text className="text-t2 text-bs" numberOfLines={1}>
          {d.artist}
        </Text>
        <View>
          {typeof sub === 'string' ? (
            <Text className={cn('text-bs', subClass ?? 'text-t3')} numberOfLines={2}>
              {sub}
            </Text>
          ) : (
            sub
          )}
        </View>
      </View>
      <View className="flex-row items-center gap-1">{children}</View>
    </Pressable>
  );
};

export const DownloadsView = () => {
  const hard = useHardShadows();
  const items = useDownloadsStore((s) => s.items);
  const location = useDownloadsStore((s) => s.location);
  const ready = useDownloadsStore((s) => s.ready);
  const { pause, resume, pauseAll, resumeAll } = useDownloadsStore.getState();
  const mode = useModeStore((s) => s.mode);
  const currentId = usePlayerStore((s) => s.currentTrack?.id);
  const { t } = useTranslation('library');
  const colors = useThemeColors();
  const bottom = useBottomOverlayHeight();

  useEffect(() => {
    useDownloadsStore.getState().checkFiles();
  }, []);
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await useDownloadsStore.getState().checkFiles();
    } finally {
      setRefreshing(false);
    }
  };

  const list = useMemo(() => Object.values(items).sort((a, b) => b.addedAt - a.addedAt), [items]);
  const active = list.filter((d) => d.status !== 'done');
  const done = list.filter((d) => d.status === 'done');
  const running = active.filter((d) => d.status === 'queued' || d.status === 'downloading');
  const stopped = active.filter((d) => d.status === 'paused' || d.status === 'failed');
  const doneBytes = done.reduce((n, d) => n + d.totalBytes, 0);

  const play = (d: DownloadItem) => {
    const queue = downloadedTracks(items);
    const track = queue.find((track) => track.id === d.id) ?? (mode === 'online' ? downloadTrack(d) : null);
    if (track)
      usePlayerStore.getState().playTrack(track, queue.some((queued) => queued.id === track.id) ? queue : [track], {
        kind: 'Library',
        name: t('downloads.title'),
        nameKey: 'library:downloads.title',
      });
  };

  return (
    <ScrollView
      className="flex-1"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.acc} colors={[colors.acc]} />
      }
      contentContainerStyle={{
        paddingHorizontal: 20,
        paddingBottom: bottom,
        gap: 18,
      }}
    >
      <View className="gap-1 pt-1">
        <Text className="text-t2 text-bm">
          {t('downloads.all', { count: done.length })}
          {doneBytes > 0 ? ` · ${formatBytes(doneBytes)}` : ''}
        </Text>
        <Text className="text-t3 text-bs" numberOfLines={1}>
          {t('downloads.savingToMobile', { where: location.label })}
        </Text>
      </View>

      {(running.length > 0 || stopped.length > 0) && (
        <View className="flex-row gap-2.5">
          {running.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onPress={() => pauseAll()}
              icon={<Icon name="pause" size={15} color={colors.t1} />}
            >
              {t('downloads.pauseAll')}
            </Button>
          )}
          {stopped.length > 0 && (
            <Button
              variant="gold"
              size="sm"
              className="flex-1"
              onPress={resumeAll}
              icon={<Icon name="play" size={15} color={colors.goldink} />}
            >
              {t('downloads.resumeAll')}
            </Button>
          )}
        </View>
      )}

      {ready && list.length === 0 && (
        <View className="items-center justify-center py-16 gap-2">
          <Icon name="download" size={32} color={colors.t4} />
          <Text className="text-t1 text-tl">{t('downloads.empty')}</Text>
          <Text className="text-t3 text-bm text-center max-w-[300px]">{t('downloads.emptyDescMobile')}</Text>
        </View>
      )}

      {active.length > 0 && (
        <View className="gap-2">
          <Text className="text-t3 text-ov uppercase ml-1">{t('downloads.inProgress')}</Text>
          <View className="bg-s1 border border-ln rounded-lg overflow-hidden" style={hard.card}>
            {active.map((d, i) => {
              const pct = downloadProgress(d) ?? 0;
              const isRunning = d.status === 'queued' || d.status === 'downloading';
              return (
                <View key={d.id} className={cn(i > 0 && 'border-t border-ln')}>
                  <Row
                    d={d}
                    sub={
                      <View className="gap-1.5">
                        <Text
                          className={cn('text-bs', d.status === 'failed' ? 'text-red' : 'text-t3')}
                          numberOfLines={2}
                        >
                          {statusLine(d)}
                        </Text>
                        {d.status !== 'failed' && (
                          <View className="h-[3px] bg-ln2 rounded-full overflow-hidden">
                            <View
                              className={cn('h-full', d.status === 'downloading' ? 'bg-acc' : 'bg-gold opacity-70')}
                              style={{ width: `${Math.round(pct * 100)}%` }}
                            />
                          </View>
                        )}
                      </View>
                    }
                  >
                    {isRunning ? (
                      <IconButton
                        icon={<Icon name="pause" size={18} color={colors.t1} />}
                        size={40}
                        onPress={() => pause(d.id)}
                        accessibilityLabel={t('downloads.pauseTitle', { title: d.title })}
                      />
                    ) : (
                      <IconButton
                        icon={<Icon name={d.status === 'failed' ? 'refresh' : 'play'} size={18} color={colors.t1} />}
                        size={40}
                        onPress={() => resume(d.id)}
                        accessibilityLabel={
                          d.status === 'failed'
                            ? t('downloads.retryTitle', { title: d.title })
                            : t('downloads.resumeTitle', { title: d.title })
                        }
                      />
                    )}
                    <IconButton
                      icon={<Icon name="close" size={18} color={colors.t2} />}
                      size={40}
                      onPress={() => confirmRemoveDownloads([d])}
                      accessibilityLabel={t('downloads.cancelTitle', { title: d.title })}
                    />
                  </Row>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {done.length > 0 && (
        <View className="gap-2">
          <View className="flex-row items-center justify-between">
            <Text className="text-t3 text-ov uppercase ml-1">{t('downloads.downloaded')}</Text>
            <Pressable
              onPress={() => confirmRemoveDownloads(done)}
              accessibilityRole="button"
              accessibilityLabel={t('downloads.deleteAllAria')}
              className="px-2 py-1"
            >
              <Text className="text-t2 text-bs">{t('downloads.deleteAll')}</Text>
            </Pressable>
          </View>
          <View className="bg-s1 border border-ln rounded-lg overflow-hidden" style={hard.card}>
            {done.map((d, i) => (
              <View key={d.id} className={cn(i > 0 && 'border-t border-ln')}>
                <Row
                  d={d}
                  onPress={!d.missing || mode === 'online' ? () => play(d) : undefined}
                  subClass={d.missing ? 'text-goldtx' : currentId === d.id ? 'text-acc' : undefined}
                  sub={d.missing ? t('downloads.fileMissing') : fileLine(d)}
                >
                  <IconButton
                    icon={<Icon name="trash" size={18} color={colors.t2} />}
                    size={40}
                    onPress={() => confirmRemoveDownloads([d])}
                    accessibilityLabel={t('downloads.deleteTitle', { title: d.title })}
                  />
                </Row>
              </View>
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
};
