import React from 'react';
import { View, ScrollView } from 'react-native';
import { Text } from '../components/ui/Text';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { IconButton } from '../components/ui/IconButton';
import { Chip } from '../components/ui/Chip';
import { useSectionJump } from '../hooks/useSectionJump';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { useAuthStore } from '../data/auth';
import { useModeStore } from '../store/mode';
import Icon from '../components/ui/Icon';
import { useThemeColors } from '../theme';
import { SETTINGS_SECTIONS, SECTION_LABELS } from './settings/sections';
import { ConnectionSection } from './settings/ConnectionSection';
import { PlaybackSection } from './settings/PlaybackSection';
import { LibrarySection } from './settings/LibrarySection';
import { AccountProfileCard, AccountSection } from './settings/AccountSection';
import { LanguageSection } from './settings/LanguageSection';
import { AppearanceSection } from './settings/AppearanceSection';
import { AboutSection } from './settings/AboutSection';

export { SETTINGS_SECTIONS, SECTION_LABELS } from './settings/sections';
export type { SettingsSectionId } from './settings/sections';

export const SettingsScreen = () => {
  const { t } = useTranslation(['settings', 'common', 'auth']);
  const bottom = useBottomOverlayHeight();
  const navigation = useNavigation<any>();
  const user = useAuthStore((s) => s.user);
  const mode = useModeStore((s) => s.mode);
  const colors = useThemeColors();

  // The Account section exists only when signed in; its chip with it.
  const signedIn = !!user;
  const visibleIds = React.useMemo(
    () => SETTINGS_SECTIONS.filter((s) => s.id !== 'account' || signedIn).map((s) => s.id),
    [signedIn],
  );
  const sections = useSectionJump(visibleIds);

  return (
    <Screen scrollable={false} className="bg-bg">
      <Header
        titleAlign="start"
        title={<Text className="text-tl font-semibold text-t1">{t('title')}</Text>}
        left={
          <IconButton
            icon={<Icon name="back" size={20} color={colors.t1} />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('common:actions.goBack')}
          />
        }
      />

      {/* Sticky Quick-jump Chips */}
      <View className="border-b border-ln bg-bg">
        <ScrollView
          ref={sections.chipRowRef}
          testID="settings-chips-scroll"
          horizontal
          showsHorizontalScrollIndicator={false}
          className="py-2.5"
          contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
          accessibilityRole="tablist"
        >
          {visibleIds.map((id) => (
            <View key={id} testID={`settings-chip-container-${id}`} onLayout={sections.chipLayout(id)}>
              <Chip label={SECTION_LABELS[id]} active={sections.active === id} onPress={() => sections.jumpTo(id)} />
            </View>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        ref={sections.listRef}
        testID="settings-main-scroll"
        onScroll={sections.onScroll}
        onScrollBeginDrag={sections.onScrollBeginDrag}
        scrollEventThrottle={16}
        className="flex-1 px-5 pt-2"
        contentContainerStyle={{ paddingBottom: bottom, gap: 18 }}
      >
        {/* Account Profile Card */}
        <AccountProfileCard />

        {/* Connection Mode Section */}
        <ConnectionSection layout={sections.sectionLayout} />

        {/* Playback Settings Group */}
        <PlaybackSection layout={sections.sectionLayout} />

        {/* Downloads */}
        <LibrarySection layout={sections.sectionLayout} />

        <AccountSection layout={sections.sectionLayout} />

        {/* Language */}
        <LanguageSection layout={sections.sectionLayout} />

        {/* Appearance */}
        <AppearanceSection layout={sections.sectionLayout} />

        <View testID="settings-section-about" onLayout={sections.sectionLayout('about')}>
          <AboutSection online={mode !== 'offline'} />
        </View>
      </ScrollView>
    </Screen>
  );
};
