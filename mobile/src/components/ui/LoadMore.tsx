import React from 'react';
import { View } from 'react-native';
import { Button } from './Button';
import { useTranslation } from 'react-i18next';

/**
 * The end of a paged list: asks for the next page, says it is loading, and turns into a retry
 * when the page failed. A failure keeps the songs already loaded.
 */
export const LoadMore = ({ loading, failed, onPress }: { loading: boolean; failed?: boolean; onPress: () => void }) => {
  const { t } = useTranslation('common');
  const label = loading ? t('status.loading') : failed ? t('actions.loadMoreRetry') : t('actions.loadMore');
  return (
    <View className="items-center py-4">
      <Button variant="outline" size="sm" onPress={onPress} disabled={loading} accessibilityLabel={label}>
        {label}
      </Button>
    </View>
  );
};
