import React, { useSyncExternalStore } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { useTranslation } from 'react-i18next';
import { isServerWaking, subscribeServerWaking } from '../../../../shared/net/serverWake';
import { useTheme, useThemeColors, useTokenRings } from '../../theme';
import { GlassBlur, GLASS_SHEET_TINT } from '../../theme/GlassBlur';
import { cn } from '../../lib/cn';

// Rounds the Glass frost to the notice's rounded-[14px].
const NOTICE_BLUR_STYLE = { borderRadius: 14 };

/** Shown while a request waits for the sleeping server to start (shared/net/serverWake.ts). */
export const ServerWakeNotice = () => {
  const waking = useSyncExternalStore(subscribeServerWaking, isServerWaking);
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const tokenRings = useTokenRings();
  // Glass frosts the notice: its s1 alone let the screen underneath read through it.
  const glass = useTheme().id === 'glass';
  const { t } = useTranslation('common');
  if (!waking) return null;
  return (
    <Animated.View
      entering={FadeInUp.springify().damping(20).reduceMotion(ReduceMotion.System)}
      exiting={FadeOutUp.reduceMotion(ReduceMotion.System)}
      accessibilityLiveRegion="polite"
      className={cn(
        'absolute left-5 right-5 z-50 flex-row items-center gap-3 px-3.5 py-3 rounded-[14px] border shadow-e3',
        glass ? 'overflow-hidden' : 'bg-s1',
        tokenRings ? 'border-accbg2' : 'border-[rgba(0,226,138,0.32)]',
      )}
      style={{ top: insets.top + 8 }}
    >
      {glass && <GlassBlur tint={GLASS_SHEET_TINT} style={NOTICE_BLUR_STYLE} />}
      <ActivityIndicator size="small" color={colors.acc} />
      <View className="flex-1 gap-0.5">
        <Text className="text-ll text-acc">{t('wake.title')}</Text>
        <Text className="text-t2 text-bs">{t('wake.desc')}</Text>
      </View>
    </Animated.View>
  );
};
