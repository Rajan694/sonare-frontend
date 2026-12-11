import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { IconButton } from '../components/ui/IconButton';
import Icon from '../components/ui/Icon';
import { DownloadsView } from '../components/music/DownloadsView';
import { useThemeColors } from '../theme';

/**
 * Downloads (M-downloads): what's in progress, with pause / resume / delete, and what is on
 * the phone. Deleting a finished song deletes its file from the folder it was saved to; if
 * the file has moved (or can't be deleted), it is only taken off this list.
 */
export const DownloadsScreen = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation(['library', 'common']);
  const colors = useThemeColors();

  return (
    <Screen scrollable={false} className="bg-bg">
      <Header
        titleAlign="start"
        title={t('download.title')}
        left={
          <IconButton
            icon={<Icon name="back" size={20} color={colors.t1} />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('common:actions.goBack')}
          />
        }
        right={
          <IconButton
            icon={<Icon name="settings" size={20} color={colors.t1} />}
            onPress={() => navigation.navigate('Settings')}
            accessibilityLabel={t('download.settingsAria')}
          />
        }
      />
      <DownloadsView />
    </Screen>
  );
};
