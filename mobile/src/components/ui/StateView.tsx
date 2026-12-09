import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { Text } from './Text';
import { Button } from './Button';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../i18n';
import { isNetworkError } from '../../../../shared/i18n/errorText';

interface StateViewProps {
  loading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  /** The error in words already in the app language, instead of the error's own. */
  message?: string;
  /** Shown when neither loading nor failed. */
  empty?: string;
}

/** The loading / error / empty placeholder shared by every data-backed list. */
export const StateView = ({ loading, error, message, onRetry, empty }: StateViewProps) => {
  const net = useNetInfo();
  const { t } = useTranslation(['common', 'errors']);
  // No network at all is the phone's doing, not the server's: say that, as the Home banner does.
  const noNetwork = net.isConnected === false || net.isInternetReachable === false;
  if (loading) {
    return (
      <View className="py-12 items-center">
        <ActivityIndicator color="#00E28A" />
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
    return (
      <View className="py-12 px-8 items-center">
        <Text className="text-t3 text-bm text-center">{empty}</Text>
      </View>
    );
  }
  return null;
};
