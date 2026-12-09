import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/ui/Button';
import { Switch } from '../components/ui/Switch';
import { SegmentedControl } from '../components/ui/Segmented';
import { useModeStore } from '../store/mode';
import { useSettingsStore } from '../data/settings';
import { usePhoneTracks } from '../store/localMusic';
import { offerMusicAccess } from '../lib/musicAccess';
import Animated, { FadeIn, FadeOut, Layout, ReduceMotion, SlideInDown } from 'react-native-reanimated';
import Icon, { type IconName } from '../components/ui/Icon';
import { useTranslation } from 'react-i18next';

/** A line of the "stays / hidden" list (design M14): tinted icon box, text, ✓ or ×. */
const Item = ({ icon, label, kept }: { icon: IconName; label: string; kept: boolean }) => {
  return (
    <View className="flex-row items-center gap-3 py-1.5">
      <View className={`w-[26px] h-[26px] rounded-[6px] items-center justify-center ${kept ? 'bg-goldbg' : 'bg-s3'}`}>
        <Icon name={icon} size={14} color={kept ? '#FFC24D' : '#7E7E8C'} />
      </View>
      <Text className={`text-bs flex-1 ${kept ? 'text-t1' : 'text-t3'}`}>{label}</Text>
      <Icon name={kept ? 'check' : 'close'} size={14} color={kept ? '#FFC24D' : '#5A5A66'} />
    </View>
  );
};

export const ModeSwitchScreen = () => {
  const { t } = useTranslation(['settings', 'common']);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { setMode } = useModeStore();
  const onPhone = usePhoneTracks().length;
  // Starts from the saved choice; saved again when the switch to Offline is confirmed.
  const [stayOffline, setStayOffline] = React.useState(() => useSettingsStore.getState().stayOffline);
  // This screen only exists for the Online -> Offline confirmation (AGENTS.md
  // section 2 — Offline -> Online is immediate and never routes here), so the
  // target mode is the mode being switched TO, not whatever is current.
  const [localMode, setLocalMode] = React.useState<'online' | 'offline'>(route.params?.targetMode ?? 'offline');
  const offline = localMode === 'offline';

  const confirm = () => {
    if (offline) useSettingsStore.getState().update({ stayOffline });
    setMode(localMode);
    navigation.goBack();
    // The offline player can also play the music folders, with the permission.
    if (offline) offerMusicAccess();
  };

  return (
    <View className="flex-1 justify-end">
      {/* The screen underneath stays in view, dimmed; tapping it cancels. */}
      <Pressable
        className="absolute inset-0 bg-[rgba(0,0,0,0.62)]"
        onPress={() => navigation.goBack()}
        accessibilityRole="button"
        accessibilityLabel={t('common:actions.cancel')}
      />
      <Animated.View
        entering={SlideInDown.springify().damping(22).reduceMotion(ReduceMotion.System)}
        layout={Layout.springify().damping(20).reduceMotion(ReduceMotion.System)}
        className="bg-s1 rounded-t-2xl border-t border-ln2 px-[22px] pt-2.5"
        style={{ paddingBottom: insets.bottom + 22 }}
      >
        <View className="w-10 h-1 bg-ln3 rounded-full self-center mb-5" />

        <View className="items-center gap-2.5 mb-5">
          <SegmentedControl
            value={localMode}
            onChange={(val) => setLocalMode(val as 'online' | 'offline')}
            options={[
              { value: 'online', label: t('common:mode.online') },
              { value: 'offline', label: t('common:mode.offline') },
            ]}
            variant="cloud-device"
            className="w-[200px] mb-2"
          />
          <Text className="text-h2 font-semibold text-t1 text-center">
            {offline ? t('modeSwitch.title') : t('modeSwitch.titleOnline')}
          </Text>
          <Text className="text-t2 text-bm text-center max-w-[300px]">
            {offline ? t('modeSwitch.descriptionMobile') : t('modeSwitch.descriptionOnline')}
          </Text>
        </View>

        <Animated.View
          layout={Layout.springify().damping(20).reduceMotion(ReduceMotion.System)}
          className="bg-s0 border border-ln2 rounded-lg px-3.5 py-3 mb-5"
        >
          <Text className="text-t3 text-ov uppercase mb-1.5">
            {offline ? t('connection.staysAvailable') : t('modeSwitch.comesBack')}
          </Text>
          {offline ? (
            <>
              <Item icon="smartphone" label={t('modeSwitch.downloadedOnPhone', { count: onPhone })} kept />
              <Item icon="heart-filled" label={t('modeSwitch.favouritesPlayCounts')} kept />
            </>
          ) : (
            <>
              <Item icon="cloud" label={t('modeSwitch.fullLibrary')} kept />
              <Item icon="search" label={t('modeSwitch.onlineSearchResults')} kept />
            </>
          )}

          {offline && (
            <Animated.View
              entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)}
              exiting={FadeOut.duration(200).reduceMotion(ReduceMotion.System)}
            >
              <View className="h-px bg-ln my-2.5" />
              <Text className="text-t3 text-ov uppercase mb-1.5">{t('connection.hiddenWhileOffline')}</Text>
              <Item icon="cloud" label={t('modeSwitch.serverLibraryTrending')} kept={false} />
              <Item icon="search" label={t('modeSwitch.onlineSearchResults')} kept={false} />
              <Item icon="refresh" label={t('modeSwitch.playlistSync')} kept={false} />
            </Animated.View>
          )}
        </Animated.View>

        {offline && (
          <Animated.View
            entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)}
            exiting={FadeOut.duration(200).reduceMotion(ReduceMotion.System)}
            className="flex-row items-center gap-3 mb-5"
          >
            <Switch
              value={stayOffline}
              onValueChange={setStayOffline}
              accessibilityLabel={t('modeSwitch.stayOfflineAutoAria')}
              variant="gold"
            />
            <View className="flex-1">
              <Text className="text-t1 text-tm font-medium">{t('connection.stayOffline')}</Text>
              <Text className="text-t3 text-bs">{t('modeSwitch.reconnectsOnWifi')}</Text>
            </View>
          </Animated.View>
        )}

        <View className="flex-row gap-3">
          <Button onPress={() => navigation.goBack()} variant="outline" size="lg" className="flex-1">
            {t('common:actions.cancel')}
          </Button>
          <Button
            onPress={confirm}
            variant={offline ? 'gold' : 'accent'}
            size="lg"
            className="flex-1"
            icon={<Icon name={offline ? 'smartphone' : 'cloud'} size={18} color="#000000" />}
          >
            {offline ? t('modeSwitch.goOffline') : t('modeSwitch.goOnline')}
          </Button>
        </View>
      </Animated.View>
    </View>
  );
};
