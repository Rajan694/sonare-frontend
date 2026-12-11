import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Circle } from 'react-native-svg';
import { IconButton } from '../ui/IconButton';
import Icon from '../ui/Icon';
import { downloadProgress, useDownloadsStore } from '../../store/downloads';
import { useModeStore } from '../../store/mode';
import { confirmRemoveDownloads } from '../../lib/confirmRemoveDownloads';
import type { Track } from '../../data/types';
import { useThemeColors } from '../../theme';

/**
 * One song's download control for Now Playing: Download → progress ring (tap pauses) →
 * gold check (tap deletes, after asking). Paused or failed shows a gold Download that
 * resumes. Nothing for local files, or offline when the song isn't on the phone.
 */
export const TrackDownloadButton = ({ track }: { track: Track }) => {
  const item = useDownloadsStore((s) => s.items[track.id]);
  const online = useModeStore((s) => s.mode) === 'online';
  const colors = useThemeColors();
  const { t } = useTranslation('library');
  if (track.source !== 'server') return null;

  if (item?.status === 'done') {
    return (
      <IconButton
        icon={<Icon name="check" size={22} color={colors.goldtx} />}
        size={44}
        onPress={() => confirmRemoveDownloads([item])}
        accessibilityLabel={t('download.downloadedDelete')}
      />
    );
  }

  if (item?.status === 'queued' || item?.status === 'downloading') {
    const ratio = downloadProgress(item) ?? 0;
    const r = 13;
    const circ = 2 * Math.PI * r;
    return (
      <IconButton
        icon={
          <View className="items-center justify-center w-[30px] h-[30px]">
            <Svg
              width={30}
              height={30}
              style={{
                position: 'absolute',
                transform: [{ rotate: '-90deg' }],
              }}
            >
              <Circle cx={15} cy={15} r={r} stroke={colors.ln2} strokeWidth={2} fill="none" />
              <Circle
                cx={15}
                cy={15}
                r={r}
                stroke={colors.gold}
                strokeWidth={2}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${circ}`}
                strokeDashoffset={circ * (1 - ratio)}
              />
            </Svg>
            <Icon name="pause" size={12} color={colors.goldtx} />
          </View>
        }
        size={44}
        onPress={() => useDownloadsStore.getState().pause(track.id)}
        accessibilityLabel={t('download.progressPause', { pct: Math.round(ratio * 100) })}
      />
    );
  }

  if (item) {
    return (
      <IconButton
        icon={<Icon name="download" size={22} color={colors.goldtx} />}
        size={44}
        onPress={() => useDownloadsStore.getState().resume(track.id)}
        accessibilityLabel={item.status === 'failed' ? t('download.retry') : t('download.resume')}
      />
    );
  }

  if (!online) return null;
  return (
    <IconButton
      icon={<Icon name="download" size={22} color={colors.t2} />}
      size={44}
      onPress={() => {
        useDownloadsStore.getState().enqueue([track]);
      }}
      accessibilityLabel={t('action.download')}
    />
  );
};
