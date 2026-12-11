import React from 'react';
import { View, Pressable } from 'react-native';
import { Text } from '../../components/ui/Text';
import { IconButton } from '../../components/ui/IconButton';
import { Artwork } from '../../components/music/Artwork';
import Icon from '../../components/ui/Icon';
import { useTranslation } from 'react-i18next';
import { useThemeColors } from '../../theme';

/** One album or playlist result row: artwork, title, and how to read it. */
export const ResultRow = ({
  uri,
  title,
  subtitle,
  accessibilityLabel,
  round,
  onPress,
  trailing,
}: {
  uri?: string;
  title: string;
  subtitle: string;
  accessibilityLabel: string;
  round?: boolean;
  onPress: () => void;
  trailing?: React.ReactNode;
}) => (
  <Pressable
    onPress={onPress}
    className="flex-row items-center gap-3 px-2.5 py-2 rounded-md active:bg-s2"
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
  >
    <Artwork uri={uri} size={44} rings={round} className={round ? 'rounded-full' : 'rounded-sm'} />
    <View className="flex-1 min-w-0 gap-0.5">
      <Text numberOfLines={1} className="text-tm font-medium text-t1">
        {title}
      </Text>
      <Text numberOfLines={1} className="text-t2 text-bs">
        {subtitle}
      </Text>
    </View>
    {trailing}
  </Pressable>
);

export const RecentSearches = ({
  searches,
  onPick,
  onRemove,
  onClear,
}: {
  searches: string[];
  onPick: (query: string) => void;
  onRemove: (query: string) => void;
  onClear: () => void;
}) => {
  const { t } = useTranslation(['search', 'common']);
  const colors = useThemeColors();
  return (
    <View className="gap-0.5">
      <View className="flex-row items-baseline justify-between mb-1">
        <Text className="text-h2 font-semibold text-t1">{t('recentSearches')}</Text>
        <Pressable onPress={onClear} accessibilityRole="button" accessibilityLabel={t('clearRecent')}>
          <Text className="text-t2 text-ll">{t('common:actions.clear')}</Text>
        </Pressable>
      </View>
      {searches.map((entry) => (
        <View key={entry} className="flex-row items-center gap-1">
          <Pressable
            onPress={() => onPick(entry)}
            className="flex-1 flex-row items-center gap-3 h-11 rounded-md active:bg-s2"
            accessibilityRole="button"
            accessibilityLabel={t('searchForEntry', { entry })}
          >
            <Icon name="history" size={16} color={colors.t3} />
            <Text className="flex-1 text-bm text-t2" numberOfLines={1}>
              {entry}
            </Text>
          </Pressable>
          <IconButton
            icon={<Icon name="close" size={14} color={colors.t2} />}
            size={32}
            onPress={() => onRemove(entry)}
            accessibilityLabel={t('removeEntry', { entry })}
          />
        </View>
      ))}
    </View>
  );
};
