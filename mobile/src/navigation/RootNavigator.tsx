import React, { useEffect, useRef, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { TabNavigator } from './TabNavigator';
import { useDownloadsStore } from '../store/downloads';
import { useLocalMusicStore } from '../store/localMusic';
import { useSettingsStore } from '../data/settings';
import { useAuthStore } from '../data/auth';
import { useLibraryStore } from '../store/library';
import { navigationRef, takePendingAction } from '../data/accountGate';
import { TrackMenuHost } from '../components/music/TrackMenuHost';
import { CollectionMenuHost } from '../components/music/CollectionMenuHost';
import { SnackbarHost } from '../components/ui/SnackbarHost';
import { useModeStore } from '../store/mode';
import { View, ActivityIndicator, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../components/ui/Icon';
import { Text } from '../components/ui/Text';
import Animated, { FadeInUp, FadeOutUp, ReduceMotion } from 'react-native-reanimated';
import { PlayerSheetsHost } from '../components/music/PlayerSheets';
import { useDevicePrefsStore } from '../store/devicePrefs';
import { useRecentSearchesStore } from '../store/recentSearches';
import { useOfflinePlaylistsStore } from '../store/offlinePlaylists';
import { cn } from '../lib/cn';
import { ServerWakeNotice } from '../components/ui/ServerWakeNotice';
import { useTranslation } from 'react-i18next';

const Stack = createNativeStackNavigator<Record<string, object | undefined>, undefined>();

const ModeToast = () => {
  const insets = useSafeAreaInsets();
  const mode = useModeStore((state) => state.mode);
  const { t } = useTranslation('common');
  const prevMode = useRef(mode);
  const [toast, setToast] = useState<{
    mode: 'online' | 'offline';
    title?: string;
    description?: string;
    visible: boolean;
  } | null>(null);

  useEffect(() => {
    if (mode !== prevMode.current) {
      prevMode.current = mode;
      const toastInfo = useModeStore.getState().toastInfo;
      if (toastInfo?.silent) return;
      setToast({
        mode,
        title: toastInfo?.title,
        description: toastInfo?.description,
        visible: true,
      });
      const timer = setTimeout(() => {
        setToast((prev) => (prev ? { ...prev, visible: false } : null));
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [mode]);

  if (!toast?.visible) return null;

  const defaultTitle = toast.mode === 'offline' ? t('toast.switchedToOffline') : t('toast.switchedToOnline');
  const defaultDesc = toast.mode === 'offline' ? t('toast.serverContentHidden') : t('toast.serverContentRestored');

  const gold = toast.mode === 'offline';
  return (
    <Animated.View
      entering={FadeInUp.springify().damping(20).reduceMotion(ReduceMotion.System)}
      exiting={FadeOutUp.reduceMotion(ReduceMotion.System)}
      className={cn(
        'absolute left-5 right-5 z-50 flex-row items-start gap-3 px-3.5 py-3 rounded-[14px] bg-s1 border shadow-e3',
        gold ? 'border-[rgba(255,194,77,0.32)]' : 'border-[rgba(0,226,138,0.32)]',
      )}
      style={{ top: insets.top + 8 }}
    >
      <View className={cn('w-1.5 h-1.5 rounded-full mt-1.5', gold ? 'bg-gold' : 'bg-acc')} />
      <View className="flex-1 gap-0.5">
        <Text className={cn('text-ll', gold ? 'text-gold' : 'text-acc')}>{toast.title ?? defaultTitle}</Text>
        <Text className="text-t2 text-bs">{toast.description ?? defaultDesc}</Text>
      </View>
      <Pressable
        onPress={() => setToast((prev) => (prev ? { ...prev, visible: false } : null))}
        accessibilityRole="button"
        accessibilityLabel={t('actions.dismiss')}
        hitSlop={10}
      >
        <Icon name="close" size={14} color="#7E7E8C" />
      </Pressable>
    </Animated.View>
  );
};

/**
 * Signed in: load the user's library, then finish whatever they were doing as a guest when
 * asked to sign in (e.g. the like they tapped). Back to guest: drop the library. Playback
 * carries on either way — guests can listen.
 */
const useSessionEffects = (status: string) => {
  useEffect(() => {
    if (status === 'loading') return;
    // Account settings (download quality / format) follow whoever is signed in.
    useSettingsStore.getState().hydrate();
    if (status === 'signedIn') {
      useLibraryStore
        .getState()
        .load()
        .finally(() => takePendingAction()?.());
    } else if (status === 'guest') {
      useLibraryStore.getState().reset();
    }
  }, [status]);
};

export const RootNavigator = () => {
  const status = useAuthStore((s) => s.status);
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    useDevicePrefsStore.getState().hydrate();
    useRecentSearchesStore.getState().hydrate();
    useOfflinePlaylistsStore.getState().hydrate();
    hydrate();
    // Picks up downloads that were running when the app last closed; then the phone's music,
    // whose scan also finds downloads the list lost (a reinstall).
    useDownloadsStore
      .getState()
      .hydrate()
      .then(() => useLocalMusicStore.getState().hydrate());
  }, [hydrate]);
  useSessionEffects(status);

  if (status === 'loading') {
    return (
      <View className="flex-1 bg-bg items-center justify-center">
        <ActivityIndicator color="#00E28A" />
        <ServerWakeNotice />
      </View>
    );
  }

  return (
    <NavigationContainer ref={navigationRef}>
      <ModeToast />
      <ServerWakeNotice />
      <Stack.Navigator
        id={undefined}
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_bottom',
        }}
      >
        <Stack.Screen name="Tabs" component={TabNavigator} />
        {/* These load the first time they open, not at launch. */}
        <Stack.Screen name="NowPlaying" getComponent={() => require('../screens/NowPlaying').NowPlayingScreen} />
        <Stack.Screen name="Lyrics" getComponent={() => require('../screens/Lyrics').LyricsScreen} />
        <Stack.Screen name="Queue" getComponent={() => require('../screens/Queue').QueueScreen} />
        {/* Opened from Now Playing, over it; from Settings it opens inside the tab. */}
        <Stack.Screen name="Equalizer" getComponent={() => require('../screens/Equalizer').EqualizerScreen} />
        {/* A sheet over the screen it was opened from, which stays visible (dimmed) behind it. */}
        <Stack.Screen
          name="ModeSwitch"
          getComponent={() => require('../screens/ModeSwitch').ModeSwitchScreen}
          options={{ presentation: 'transparentModal', animation: 'fade' }}
        />
        <Stack.Screen name="SignIn" getComponent={() => require('../screens/SignIn').SignInScreen} />
      </Stack.Navigator>
      <TrackMenuHost />
      <CollectionMenuHost />
      <SnackbarHost />
      <PlayerSheetsHost />
    </NavigationContainer>
  );
};
