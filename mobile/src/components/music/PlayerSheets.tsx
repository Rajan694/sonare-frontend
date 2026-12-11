import React from 'react';
import { View, Pressable } from 'react-native';
import { create } from 'zustand';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { Text } from '../ui/Text';
import { Sheet } from '../ui/Sheet';
import Icon from '../ui/Icon';
import { OptionSheet } from '../ui/OptionSheet';
import { useModeStore } from '../../store/mode';
import { HEADSET_ACTIONS, headsetActionLabel, LYRICS_SCRIPTS, useDevicePrefsStore } from '../../store/devicePrefs';
import { useSettingsStore } from '../../data/settings';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../../../../shared/i18n/languages';
import type { HeadsetActions } from '../../native/SonarePlayer';
import { useThemeColors } from '../../theme';

/**
 * Sheets opened from the player and Settings: lyrics language and headset button configuration.
 * One host near the root (RootNavigator) renders them. Sonare plays on the phone's audio output.
 */
type SheetName = 'lyrics' | 'headset' | 'language';

export const usePlayerSheets = create<{
  open: SheetName | null;
  show: (name: SheetName) => void;
  close: () => void;
}>((set) => ({
  open: null,
  show: (open) => set({ open }),
  close: () => set({ open: null }),
}));

const LyricsSheet = ({ visible, onClose, gold }: { visible: boolean; onClose: () => void; gold: boolean }) => {
  const script = useDevicePrefsStore((s) => s.lyricsScript);
  const { t } = useTranslation('settings');
  return (
    <OptionSheet
      visible={visible}
      onClose={onClose}
      gold={gold}
      title={t('audio.lyricsLanguage')}
      description={t('audio.lyricsLanguageMobile')}
      value={script}
      onSelect={(v) => useDevicePrefsStore.getState().setLyricsScript(v)}
      options={LYRICS_SCRIPTS.map((s) => ({ value: s.value, label: s.label }))}
    />
  );
};

const HEADSET_PRESSES: { slot: keyof HeadsetActions; readonly label: string }[] = [
  {
    slot: 'single',
    get label() {
      return i18n.t('settings:headset.pressOnce');
    },
  },
  {
    slot: 'double',
    get label() {
      return i18n.t('settings:headset.pressTwice');
    },
  },
  {
    slot: 'triple',
    get label() {
      return i18n.t('settings:headset.pressThree');
    },
  },
];

/** The three press counts; picking one opens the actions for it, and picking an action comes back here. */
const HeadsetSheet = ({ visible, onClose, gold }: { visible: boolean; onClose: () => void; gold: boolean }) => {
  const actions = useDevicePrefsStore((s) => s.headsetActions);
  const colors = useThemeColors();
  const { t } = useTranslation('settings');
  const [slot, setSlot] = React.useState<keyof HeadsetActions | null>(null);
  const picking = HEADSET_PRESSES.find((p) => p.slot === slot);

  React.useEffect(() => {
    if (!visible) setSlot(null);
  }, [visible]);

  return (
    <>
      <Sheet visible={visible && !picking} onClose={onClose}>
        <View className="px-5 pb-4 gap-3">
          <View className="gap-1 px-1">
            <Text className="text-h2 font-semibold text-t1">{t('headset.title')}</Text>
            <Text className="text-bs text-t3">{t('headset.description')}</Text>
          </View>
          {HEADSET_PRESSES.map(({ slot: s, label }) => (
            <Pressable
              key={s}
              onPress={() => setSlot(s)}
              className="flex-row items-center justify-between px-3 py-3 rounded-lg active:bg-s2"
              accessibilityRole="button"
              accessibilityLabel={t('headset.slotAria', { press: label, action: headsetActionLabel(actions[s]) })}
            >
              <View className="gap-0.5">
                <Text className="text-bm text-t1">{label}</Text>
                <Text className="text-bs text-t3">{headsetActionLabel(actions[s])}</Text>
              </View>
              <Icon name="chevron-right" size={18} color={colors.t2} />
            </Pressable>
          ))}
        </View>
      </Sheet>
      <OptionSheet
        visible={visible && !!picking}
        onClose={() => setSlot(null)}
        gold={gold}
        title={picking?.label ?? ''}
        value={picking ? actions[picking.slot] : null}
        onSelect={(action) => picking && useDevicePrefsStore.getState().setHeadsetAction(picking.slot, action)}
        options={HEADSET_ACTIONS}
      />
    </>
  );
};

const LanguageSheet = ({ visible, onClose, gold }: { visible: boolean; onClose: () => void; gold: boolean }) => {
  const language = useSettingsStore((s) => s.language);
  const updateSettings = useSettingsStore((s) => s.update);
  const { t } = useTranslation('settings');
  return (
    <OptionSheet
      visible={visible}
      onClose={onClose}
      gold={gold}
      title={t('language.label')}
      description={t('language.hint')}
      value={language ?? 'en'}
      onSelect={(v) => updateSettings({ language: v as LanguageCode })}
      options={SUPPORTED_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
    />
  );
};

export const PlayerSheetsHost = () => {
  const open = usePlayerSheets((s) => s.open);
  const close = usePlayerSheets((s) => s.close);
  const gold = useModeStore((s) => s.mode) === 'offline';
  return (
    <>
      <LyricsSheet visible={open === 'lyrics'} onClose={close} gold={gold} />
      <HeadsetSheet visible={open === 'headset'} onClose={close} gold={gold} />
      <LanguageSheet visible={open === 'language'} onClose={close} gold={gold} />
    </>
  );
};
