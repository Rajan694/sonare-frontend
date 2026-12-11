import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { Text } from './Text';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { SkeletonRows, SkeletonBlock, SkeletonCircle, SkeletonLine } from './Skeleton';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../i18n';
import { isNetworkError } from '../../../../shared/i18n/errorText';
import type { IconName } from './Icon';
import { useThemeColors } from '../../theme';

type LoadingVariant = 'spinner' | 'rows' | 'grid';

interface StateViewProps {
  loading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  /** The error in words already in the app language, instead of the error's own. */
  message?: string;
  /** Shown when neither loading nor failed. */
  empty?: string;
  /** What the loading state holds the layout of: rows or a card grid (detail headers: DetailHeaderSkeleton). */
  variant?: LoadingVariant;
  /** Tile shown above the empty text. */
  emptyIcon?: IconName;
  /** Optional button under the empty text. */
  emptyAction?: { label: string; onPress: () => void };
}

/** The loading / error / empty placeholder shared by every data-backed list. */
export const StateView = ({
  loading,
  error,
  message,
  onRetry,
  empty,
  variant = 'spinner',
  emptyIcon = 'music',
  emptyAction,
}: StateViewProps) => {
  const net = useNetInfo();
  const colors = useThemeColors();
  const { t } = useTranslation(['common', 'errors']);
  // No network at all is the phone's doing, not the server's: say that, as the Home banner does.
  const noNetwork = net.isConnected === false || net.isInternetReachable === false;
  if (loading) {
    if (variant === 'rows') {
      return (
        <View className="px-2.5 py-2" accessibilityLabel={t('status.loading')}>
          <SkeletonRows count={6} />
        </View>
      );
    }
    if (variant === 'grid') {
      return (
        <View className="flex-row flex-wrap justify-between px-3 pt-3" accessibilityLabel={t('status.loading')}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} className="w-[48.5%] mb-3">
              <SkeletonBlock width="100%" height={160} className="rounded-xl" />
              <SkeletonLine width="70%" height={12} className="mt-2" />
              <SkeletonLine width="45%" height={11} className="mt-1.5" />
            </View>
          ))}
        </View>
      );
    }
    return (
      <View className="py-12 items-center">
        <ActivityIndicator color={colors.acc} />
      </View>
    );
  }
  if (error) {
    const offline = isNetworkError(error);
    // The backend is up but Piped isn't; its raw message names a localhost URL.
    const upstreamDown = (error as { code?: string }).code === 'UPSTREAM_UNAVAILABLE';
    return (
      <View className="py-12 px-8 items-center gap-3">
        <Text className="text-t2 text-bm text-center">
          {offline
            ? noNetwork
              ? t('errors:offlineReload')
              : t('errors:networkSentence')
            : upstreamDown
              ? t('errors:upstreamUnavailable')
              : (message ?? errorText(error))}
        </Text>
        {onRetry && (
          <Button variant="outline" size="sm" onPress={onRetry}>
            {t('actions.tryAgain')}
          </Button>
        )}
      </View>
    );
  }
  if (empty) {
    return <EmptyState icon={emptyIcon} title={empty} action={emptyAction} />;
  }
  return null;
};

/** A detail-screen header placeholder (cover, title lines, actions) for Album/Artist/PlaylistDetail. */
export const DetailHeaderSkeleton = ({ round, label }: { round?: boolean; label: string }) => (
  <View className="px-5 pt-2 pb-4" accessibilityLabel={label}>
    {round ? (
      <View className="items-center">
        <SkeletonCircle size={132} />
        <SkeletonLine width="45%" height={20} className="mt-4" />
        <SkeletonLine width="30%" height={13} className="mt-2" />
      </View>
    ) : (
      <View className="flex-row items-start gap-4">
        <SkeletonBlock width={132} height={132} className="rounded-lg flex-none" />
        <View className="flex-1 justify-center gap-2">
          <SkeletonLine width="80%" height={20} />
          <SkeletonLine width="55%" height={13} />
          <SkeletonLine width="40%" height={13} />
        </View>
      </View>
    )}
  </View>
);
