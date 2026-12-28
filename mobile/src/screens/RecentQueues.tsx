import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { RecentQueuesList } from '../components/music/RecentQueuesList';
import { IconButton } from '../components/ui/IconButton';
import Icon from '../components/ui/Icon';
import { useThemeColors } from '../theme';

/** Recent queues as a screen of its own, opened from the Queue screen. */
export const RecentQueuesScreen = () => {
  const { t } = useTranslation(['player', 'common']);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();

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
      <RecentQueuesList paddingBottom={insets.bottom + 24} onPlayed={() => navigation.goBack()} />
    </Screen>
  );
};
