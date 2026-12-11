import React, { useCallback, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Text } from '../../components/ui/Text';
import { Pressable } from '../../components/ui/Pressable';
import { SegmentedControl } from '../../components/ui/Segmented';
import { Switch } from '../../components/ui/Switch';
import { Button } from '../../components/ui/Button';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { usePlayerSheets } from '../../components/music/PlayerSheets';
import { headsetActionLabel, lyricsScriptLabel, useDevicePrefsStore } from '../../store/devicePrefs';
import { useSettingsStore, type AudioQuality } from '../../data/settings';
import { SEEK_STEPS, sanitizeSeekStep } from '../../../../shared/player/seek';
import { SonarePlayer } from '../../native/SonarePlayer';
import { formatBytes } from '../../lib/format';
import Icon from '../../components/ui/Icon';
import { useThemeColors, useHardShadows } from '../../theme';
import { SECTION_LABELS } from './sections';
import { useTranslation } from 'react-i18next';
import type { SettingsSectionId } from './sections';

export const PlaybackSection = ({
  layout,
}: {
  layout: (id: SettingsSectionId) => (event: LayoutChangeEvent) => void;
}) => {
  const hard = useHardShadows();
  const { t } = useTranslation(['settings', 'common', 'auth']);
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const showSheet = usePlayerSheets((st) => st.show);
  const lyricsScript = useDevicePrefsStore((st) => st.lyricsScript);
  const autoplaySimilar = useDevicePrefsStore((st) => st.autoplaySimilar);
  const setAutoplaySimilar = useDevicePrefsStore((st) => st.setAutoplaySimilar);
  const seekStep = useDevicePrefsStore((st) => st.seekStep);
  const setSeekStep = useDevicePrefsStore((st) => st.setSeekStep);
  const headsetActions = useDevicePrefsStore((st) => st.headsetActions);
  const headsetSummary = React.useMemo(
    () =>
      `${headsetActionLabel(headsetActions.single)} · ${headsetActionLabel(headsetActions.double)} · ${headsetActionLabel(headsetActions.triple)}`,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t changes with the language, so the labels do too
    [headsetActions, t],
  );
  const streamQuality = useSettingsStore((s) => s.streamQuality);
  const updateSettings = useSettingsStore((s) => s.update);

  return (
    <View testID="settings-section-playback" className="gap-2" onLayout={layout('playback')}>
      <Text className="text-ov font-semibold text-t3 uppercase pl-1">{SECTION_LABELS.playback}</Text>
      <View className="bg-s1 border border-ln rounded-lg py-1 overflow-hidden" style={hard.card}>
        <View className="px-4 py-3.5 gap-2.5 border-b border-ln">
          <View className="gap-0.5">
            <Text className="text-tm font-medium text-t1">{t('playback.streamingQuality')}</Text>
            <Text className="text-bs text-t3">{t('playback.appliesNextSongLowSaves')}</Text>
          </View>
          <SegmentedControl
            options={[
              { value: 'low', label: t('qualities.lowShort') },
              { value: 'normal', label: t('qualities.normal') },
              { value: 'high', label: t('qualities.high') },
            ]}
            value={streamQuality}
            onChange={(v) => updateSettings({ streamQuality: v as AudioQuality })}
          />
        </View>
        <View className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln">
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('playback.autoplay')}</Text>
            <Text className="text-bs text-t3">{t('playback.autoplayDescription')}</Text>
          </View>
          <Switch
            value={autoplaySimilar}
            onValueChange={setAutoplaySimilar}
            accessibilityLabel={t('playback.autoplay')}
          />
        </View>
        <View className="px-4 py-3.5 gap-2.5 border-b border-ln">
          <View className="gap-0.5">
            <Text className="text-tm font-medium text-t1">{t('playback.rewindFastForward')}</Text>
            <Text className="text-bs text-t3">{t('playback.rewindFastForwardDescription')}</Text>
          </View>
          <SegmentedControl
            options={SEEK_STEPS.map((step) => ({
              value: String(step),
              label: step === 0 ? t('seekSteps.off') : t('seekSteps.seconds', { step }),
            }))}
            value={String(seekStep)}
            onChange={(v) => setSeekStep(sanitizeSeekStep(Number(v)))}
          />
        </View>
        <Pressable
          onPress={() => navigation.navigate('Equalizer')}
          className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="equalizer" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('playback.equalizerEffects')}</Text>
            <Text className="text-bs text-t3 truncate">{t('playback.equalizerEffectsDescription')}</Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.t3} />
        </Pressable>

        <Pressable
          onPress={() => showSheet('lyrics')}
          className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
          accessibilityRole="button"
          accessibilityLabel={t('audio.lyricsLanguage')}
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="lyrics" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('audio.lyricsLanguage')}</Text>
            <Text className="text-bs text-t3 truncate" numberOfLines={1}>
              {lyricsScriptLabel(lyricsScript)}
            </Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.t3} />
        </Pressable>

        <Pressable
          onPress={() => showSheet('headset')}
          className="flex-row items-center gap-3.5 px-4 py-3.5"
          accessibilityRole="button"
          accessibilityLabel={t('headset.title')}
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="headphones" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('headset.title')}</Text>
            <Text className="text-bs text-t3 truncate" numberOfLines={1}>
              {headsetSummary}
            </Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.t3} />
        </Pressable>
      </View>
    </View>
  );
};

/** Songs played recently stay on the phone (300 MB, oldest first out), so a replay doesn't download. */
export const StreamCacheRow = () => {
  const { t } = useTranslation('settings');
  const colors = useThemeColors();
  const [bytes, setBytes] = useState<number | null>(null);
  const [clearing, setClearing] = useState(false);
  useFocusEffect(
    useCallback(() => {
      SonarePlayer.streamCacheBytes()
        .then(setBytes)
        .catch(() => setBytes(null));
    }, []),
  );
  const clear = () => {
    setClearing(true);
    SonarePlayer.clearStreamCache()
      .then(setBytes)
      .catch(() => {})
      .finally(() => setClearing(false));
  };
  return (
    <View className="flex-row items-center gap-3.5 px-4 py-3.5">
      <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
        <Icon name="history" size={18} color={colors.t2} />
      </View>
      <View className="flex-1 gap-0.5 min-w-0">
        <Text className="text-tm font-medium text-t1">{t('playback.streamCache')}</Text>
        <Text className="text-bs text-t3" numberOfLines={2}>
          {bytes === null
            ? t('playback.streamCacheRecent')
            : bytes > 0
              ? t('playback.streamCacheUsed', { used: formatBytes(bytes) })
              : t('playback.streamCacheEmptyShort')}
        </Text>
      </View>
      <Button
        variant="outline"
        size="sm"
        onPress={clear}
        disabled={clearing || !bytes}
        accessibilityLabel={t('playback.clearStreamCacheAria')}
      >
        {t('playback.clearStreamCache')}
      </Button>
    </View>
  );
};
