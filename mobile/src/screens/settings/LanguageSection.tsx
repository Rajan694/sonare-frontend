import React from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Text } from '../../components/ui/Text';
import { Pressable } from '../../components/ui/Pressable';
import { usePlayerSheets } from '../../components/music/PlayerSheets';
import { useSettingsStore } from '../../data/settings';
import { SUPPORTED_LANGUAGES } from '../../../../shared/i18n/languages';
import Icon from '../../components/ui/Icon';
import { useThemeColors, useHardShadows } from '../../theme';
import { useTranslation } from 'react-i18next';
import type { SettingsSectionId } from './sections';

export const LanguageSection = ({
  layout,
}: {
  layout: (id: SettingsSectionId) => (event: LayoutChangeEvent) => void;
}) => {
  const hard = useHardShadows();
  const { t } = useTranslation(['settings', 'common', 'auth']);
  const colors = useThemeColors();
  const showSheet = usePlayerSheets((st) => st.show);
  const language = useSettingsStore((s) => s.language);
  const languageName = SUPPORTED_LANGUAGES.find((l) => l.code === (language ?? 'en'))?.name ?? 'English';

  return (
    <View testID="settings-section-language" onLayout={layout('language')} className="gap-2">
      <Text className="text-ov font-semibold text-t3 uppercase pl-1">{t('language.section')}</Text>
      <View className="bg-s1 border border-ln rounded-lg py-1 overflow-hidden" style={hard.card}>
        <Pressable
          onPress={() => showSheet('language')}
          className="flex-row items-center gap-3.5 px-4 py-3.5"
          accessibilityRole="button"
          accessibilityLabel={t('language.label')}
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="globe" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('language.label')}</Text>
            <Text className="text-bs text-t3 truncate" numberOfLines={1}>
              {languageName}
            </Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.t3} />
        </Pressable>
      </View>
    </View>
  );
};
