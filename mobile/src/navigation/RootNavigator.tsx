import React, { useEffect, useRef, useState } from 'react';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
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
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { PlayerSheetsHost } from '../components/music/PlayerSheets';
import { useDevicePrefsStore } from '../store/devicePrefs';
import { useRecentSearchesStore } from '../store/recentSearches';
import { loadRecentQueues } from '../store/recentQueues';
import { useOfflinePlaylistsStore } from '../store/offlinePlaylists';
import { cn } from '../lib/cn';
import { ServerWakeNotice } from '../components/ui/ServerWakeNotice';
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { BrandMark } from '../components/ui/BrandMark';
import { useTheme, useThemeColors, useTokenRings } from '../theme';
import { GlassBlur, GLASS_SHEET_TINT } from '../theme/GlassBlur';

const Stack = createNativeStackNavigator<Record<string, object | undefined>, undefined>();

/**
 * The navigator's own colours, in the app's: screens are drawn over this while they
 * mount and during transitions, so a new screen never flashes the default theme's
 * white (background s0 to match the splash/window, card s1, border ln, text t1).
 */
const navTheme = (theme: ReturnType<typeof useTheme>) => ({
  ...DarkTheme,
  dark: theme.scheme === 'dark',
  colors: {
    ...DarkTheme.colors,
    // Glass: see-through scenes over the wallpaper (App.tsx), not one more white wash per stack.
    background: theme.id === 'glass' ? 'transparent' : theme.colors.s0,
    card: theme.colors.s1,
    primary: theme.colors.t1,
    text: theme.colors.t1,
    border: theme.colors.ln,
    notification: theme.colors.acc,
  },
});

// Rounds the Glass frost to the notice's rounded-[14px].
const NOTICE_BLUR_STYLE = { borderRadius: 14 };

const ModeToast = () => {
  const insets = useSafeAreaInsets();
  const mode = useModeStore((state) => state.mode);
  const colors = useThemeColors();
  const tokenRings = useTokenRings();
  // Glass frosts the toast: its s1 alone let the screen underneath read through it.
  const glass = useTheme().id === 'glass';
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
      // A plain short fade: the mode toggle stays calm (no drop-in or bounce).
      entering={FadeIn.duration(150).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(150).reduceMotion(ReduceMotion.System)}
      className={cn(
        'absolute left-5 right-5 z-50 flex-row items-start gap-3 px-3.5 py-3 rounded-[14px] border shadow-e3',
        glass ? 'overflow-hidden' : 'bg-s1',
        tokenRings
          ? gold
            ? 'border-goldbg2'
            : 'border-accbg2'
          : gold
            ? 'border-[rgba(255,194,77,0.32)]'
            : 'border-[rgba(0,226,138,0.32)]',
      )}
      style={{ top: insets.top + 8 }}
    >
      {glass && <GlassBlur tint={GLASS_SHEET_TINT} style={NOTICE_BLUR_STYLE} />}
      <View className={cn('w-1.5 h-1.5 rounded-full mt-1.5', gold ? 'bg-gold' : 'bg-acc')} />
      <View className="flex-1 gap-0.5">
        <Text className={cn('text-ll', gold ? 'text-goldtx' : 'text-acc')}>{toast.title ?? defaultTitle}</Text>
        <Text className="text-t2 text-bs">{toast.description ?? defaultDesc}</Text>
      </View>
      <Pressable
        onPress={() => setToast((prev) => (prev ? { ...prev, visible: false } : null))}
        accessibilityRole="button"
        accessibilityLabel={t('actions.dismiss')}
        hitSlop={10}
      >
        <Icon name="close" size={14} color={colors.t3} />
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
  const theme = useTheme();
  const navigationTheme = React.useMemo(() => navTheme(theme), [theme]);

  useEffect(() => {
    useDevicePrefsStore.getState().hydrate();
    useRecentSearchesStore.getState().hydrate();
    useOfflinePlaylistsStore.getState().hydrate();
    void loadRecentQueues();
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
    // The boot view: the logo where the bare spinner was, over the splash colour, so
    // the splash hands over to this without a visible change. The spinner stays under
    // it for the long wait (a slow server waking up).
    return (
      <View className="flex-1 bg-s0 items-center justify-center gap-6">
        <BrandMark size={72} />
        <ActivityIndicator color={theme.colors.acc} />
        <ServerWakeNotice />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <NavigationContainer ref={navigationRef} theme={navigationTheme}>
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
          {/* Over the screen it opened from, which shows above it while it's dragged; it animates
              itself (components/music/NowPlayingSheet). */}
          <Stack.Screen
            name="NowPlaying"
            getComponent={() => require('../screens/NowPlaying').NowPlayingScreen}
            options={{ presentation: 'transparentModal', animation: 'none' }}
          />
          <Stack.Screen name="Lyrics" getComponent={() => require('../screens/Lyrics').LyricsScreen} />
          <Stack.Screen name="Queue" getComponent={() => require('../screens/Queue').QueueScreen} />
          <Stack.Screen
            name="RecentQueues"
            getComponent={() => require('../screens/RecentQueues').RecentQueuesScreen}
          />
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
    </ErrorBoundary>
  );
};
