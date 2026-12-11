import React from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Text } from '../../components/ui/Text';
import { Pressable } from '../../components/ui/Pressable';
import { useSettingsStore } from '../../data/settings';
import { useAuthStore } from '../../data/auth';
import { DEFAULT_THEME, THEME_IDS, type ThemeId } from '../../../../shared/theme/ids';
import { THEMES } from '../../../../shared/theme/tokens';
import { cn } from '../../lib/cn';
import { useTranslation } from 'react-i18next';
import type { SettingsSectionId } from './sections';

/** A tiny picture of a theme, drawn in that theme's own colours (not the active one's). */
const ThemeSwatch = ({ id }: { id: ThemeId }) => {
  const c = THEMES[id].colors;
  return (
    <View
      className="w-11 h-11 rounded-sm overflow-hidden border p-1.5 gap-1 justify-end"
      style={{ backgroundColor: c.bg, borderColor: c.ln2 }}
    >
      <View className="h-1.5 w-6 rounded-full" style={{ backgroundColor: c.t1 }} />
      <View className="flex-row items-center gap-1 rounded-[3px] px-1 py-1" style={{ backgroundColor: c.s2 }}>
        <View className="w-2 h-2 rounded-full" style={{ backgroundColor: c.acc }} />
        <View className="w-2 h-2 rounded-full" style={{ backgroundColor: c.gold }} />
      </View>
    </View>
  );
};

export const AppearanceSection = ({
  layout,
}: {
  layout: (id: SettingsSectionId) => (event: LayoutChangeEvent) => void;
}) => {
  const { t } = useTranslation(['settings', 'common', 'auth']);
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const theme = useSettingsStore((s) => s.theme);
  // Guests always get the default look, so that is the one shown as chosen.
  const current = signedIn ? theme : DEFAULT_THEME;

  return (
    <View testID="settings-section-appearance" onLayout={layout('appearance')} className="gap-2">
      <Text className="text-ov font-semibold text-t3 uppercase pl-1">{t('appearance.section')}</Text>
      <View
        className="bg-s1 border border-ln rounded-lg py-1 overflow-hidden"
        accessibilityRole="radiogroup"
        accessibilityLabel={t('appearance.label')}
      >
        {THEME_IDS.map((id) => {
          const selected = current === id;
          return (
            <Pressable
              key={id}
              testID={`theme-option-${id}`}
              onPress={() => {
                if (signedIn) useSettingsStore.getState().update({ theme: id });
              }}
              disabled={!signedIn}
              className={cn('flex-row items-center gap-3.5 px-4 py-3', !signedIn && 'opacity-50')}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: !signedIn }}
              accessibilityLabel={t(`appearance.themes.${id}`)}
            >
              <ThemeSwatch id={id} />
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t(`appearance.themes.${id}`)}</Text>
                <Text className="text-bs text-t3" numberOfLines={2}>
                  {t(`appearance.descriptions.${id}`)}
                </Text>
              </View>
              <View
                className={cn(
                  'w-5 h-5 rounded-full border-2 items-center justify-center',
                  selected ? 'border-acc' : 'border-ln3',
                )}
              >
                {selected ? <View className="w-2.5 h-2.5 rounded-full bg-acc" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text className="text-bs text-t3 px-1">
        {signedIn ? t('appearance.sectionDescription') : t('appearance.guestHint')}
      </Text>
    </View>
  );
};
