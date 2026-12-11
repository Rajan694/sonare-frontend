import React from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Text } from '../components/ui/Text';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { IconButton } from '../components/ui/IconButton';
import { Button } from '../components/ui/Button';
import Icon from '../components/ui/Icon';
import { GuestPrompt } from '../components/ui/GuestPrompt';
import { TrackListView } from '../components/music/TrackListView';
import { useTrackList, type TrackListKind } from '../hooks/useTrackList';
import { useAuthStore } from '../data/auth';
import { useThemeColors } from '../theme';

export const TrackListScreen = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation(['library', 'common']);
  const route = useRoute<any>();
  const folder: string | undefined = route.params?.folder;
  const folderTitle: string | undefined = route.params?.title;
  const kind: TrackListKind = route.params?.kind ?? (folder ? 'folder' : 'liked');
  const userId = useAuthStore((state) => state.user?.id);

  const state = useTrackList({ kind, folder });
  const title =
    kind === 'mostPlayed'
      ? t('common:nav.mostPlayed')
      : kind === 'folder' || folder
        ? (folderTitle ?? folder ?? t('folder.colFolder'))
        : t('common:nav.likedSongs');
  const colors = useThemeColors();

  return (
    <Screen scrollable={false} className="bg-bg">
      {state.selectionMode ? (
        <Header
          left={
            <Text className="text-h1 font-semibold text-t1" numberOfLines={1}>
              {t('selection.count', { count: state.selectedCount })}
            </Text>
          }
          right={
            <View className="flex-row items-center gap-2">
              <Button variant="ghost" size="sm" onPress={state.onSelectAll} accessibilityLabel={t('action.selectAll')}>
                {t('action.selectAll')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onPress={state.onCancelSelection}
                accessibilityLabel={t('selection.cancelAria')}
              >
                {t('common:actions.cancel')}
              </Button>
            </View>
          }
        />
      ) : (
        <Header
          titleAlign="start"
          title={title}
          left={
            <IconButton
              icon={<Icon name="back" size={20} color={colors.t1} />}
              onPress={() => navigation.goBack()}
              accessibilityLabel={t('common:actions.goBack')}
            />
          }
        />
      )}

      {state.online && !userId && kind !== 'folder' && !folder ? (
        <GuestPrompt
          icon={kind === 'mostPlayed' ? 'trending' : 'heart'}
          title={kind === 'mostPlayed' ? t('guest.mostPlayedTitle') : t('guest.likedTitle')}
          body={kind === 'mostPlayed' ? t('guest.mostPlayedBody') : t('guest.libraryBody')}
        />
      ) : (
        <TrackListView state={state} />
      )}
    </Screen>
  );
};
