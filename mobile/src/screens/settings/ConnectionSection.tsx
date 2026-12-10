import React from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Text } from '../../components/ui/Text';
import { SegmentedControl } from '../../components/ui/Segmented';
import { useModeStore } from '../../store/mode';
import { useSyncStatus } from '../../data/sync';
import { SECTION_LABELS } from './sections';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { SettingsSectionId } from './sections';

export const ConnectionSection = ({
  layout,
}: {
  layout: (id: SettingsSectionId) => (event: LayoutChangeEvent) => void;
}) => {
  const { t } = useTranslation(['settings', 'common']);
  const mode = useModeStore((s) => s.mode);
  const setMode = useModeStore((s) => s.setMode);
  const sync = useSyncStatus();
  const navigation = useNavigation<any>();
  const isGold = mode === 'offline';

  return (
    <View
      testID="settings-section-connection"
      className="bg-s1 border border-ln rounded-lg p-3.5 gap-3"
      onLayout={layout('connection')}
    >
      <View className="gap-0.5">
        <Text className="text-tm font-semibold text-t1">{SECTION_LABELS.connection}</Text>
        <Text className="text-bs text-t3">{t('connection.descriptionShort')}</Text>
      </View>
      <SegmentedControl
        options={[
          { value: 'online', label: t('common:mode.online') },
          { value: 'offline', label: t('common:mode.offline') },
        ]}
        value={mode}
        onChange={(value) => {
          if (value === 'offline' && mode === 'online') {
            navigation.navigate('ModeSwitch', { targetMode: 'offline' });
          } else {
            setMode(value as 'online' | 'offline');
          }
        }}
        variant="cloud-device"
      />
      {isGold ? (
        <View className="flex-row items-center gap-2 p-2.5 px-3 bg-goldbg border border-[rgba(255,194,77,0.22)] rounded-md">
          <View className="w-1.5 h-1.5 rounded-full bg-gold" />
          <Text className="text-bs text-t2 flex-1">
            {sync.pending ? t('connection.offlinePending', { count: sync.pending }) : t('connection.offlinePhone')}
          </Text>
        </View>
      ) : (
        <View className="flex-row items-center gap-2 p-2.5 px-3 bg-accbg border border-[rgba(0,226,138,0.22)] rounded-md">
          <View className="w-1.5 h-1.5 rounded-full bg-acc" />
          <Text className="text-bs text-t2 flex-1">
            {sync.syncing
              ? t('connection.onlineSyncing', { count: sync.pending })
              : sync.pending
                ? t('connection.onlineWaiting', { count: sync.pending })
                : t('connection.onlineActive')}
          </Text>
        </View>
      )}
    </View>
  );
};
