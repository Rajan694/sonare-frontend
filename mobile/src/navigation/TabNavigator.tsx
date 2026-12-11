import React from 'react';
import {
  BottomTabBar,
  createBottomTabNavigator,
  type BottomTabBarButtonProps,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/Home';
import { MiniPlayer } from '../components/music/MiniPlayer';
import { NowPlayingStandIn } from '../components/music/NowPlayingStandIn';
import { useModeStore } from '../store/mode';
import Icon from '../components/ui/Icon';
import { CONTENT_MAX_WIDTH, RAIL_WIDTH, useWideLayout } from '../lib/wideLayout';
import { useTheme, useThemeColors } from '../theme';
import { cn } from '../lib/cn';
import { GlassBlur, GLASS_BAR_TINT } from '../theme/GlassBlur';

/** The library's tab bar, for every layout but Glass on a phone. */
const renderPlainTabBar = (props: BottomTabBarProps) => <BottomTabBar {...props} />;

/**
 * Glass's phone tab bar: the native blur sits under the bar, not in it (tabBarBackground). Inside
 * the library's animated bar the blur only tinted what was behind it; the list showed through sharp.
 */
const GlassTabBar = (props: BottomTabBarProps) => {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.glassBar, { height: 64 + insets.bottom }]}>
      <GlassBlur tint={GLASS_BAR_TINT} testID="tab-bar-glass" />
      <BottomTabBar {...props} />
    </View>
  );
};
const styles = StyleSheet.create({ glassBar: { position: 'absolute', left: 0, right: 0, bottom: 0 } });
// `tabBar` is called as a function, so the hook above needs a component of its own.
const renderGlassTabBar = (props: BottomTabBarProps) => <GlassTabBar {...props} />;

const Tab = createBottomTabNavigator<Record<string, undefined>, undefined>();
const Stack = createNativeStackNavigator<Record<string, object | undefined>, undefined>();

/**
 * Each tab is a stack, so album, artist, playlist, settings, account, folders, downloads and audio
 * open inside the tab you're in, with the mini player and tab bar still there (M06-M08,
 * M13, M15, M16). Now Playing, Lyrics, Queue, sign-in and the mode switch cover
 * everything from the root stack instead (M09-M12, M14).
 */
/*
 * Screens other than Home load the first time they open (getComponent), so a cold start only
 * has to evaluate Home and what it uses.
 */
const tabStack = (rootName: string, getRoot: () => React.ComponentType<any>) => {
  return function TabStack() {
    // Glass leaves the ground clear so its wallpaper (GlassWallpaper, under the navigators) shows.
    const glass = useTheme().id === 'glass';
    return (
      // On a tablet the screen keeps a readable width in the middle (no effect on phones).
      <View className={cn('flex-1 items-center', !glass && 'bg-bg')}>
        <View className="flex-1 w-full" style={{ maxWidth: CONTENT_MAX_WIDTH }}>
          <Stack.Navigator id={undefined} screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
            <Stack.Screen name={rootName} getComponent={getRoot} />
            <Stack.Screen name="Album" getComponent={() => require('../screens/Album').AlbumScreen} />
            <Stack.Screen name="Artist" getComponent={() => require('../screens/Artist').ArtistScreen} />
            <Stack.Screen
              name="Playlist"
              getComponent={() => require('../screens/PlaylistDetail').PlaylistDetailScreen}
            />
            <Stack.Screen name="Settings" getComponent={() => require('../screens/Settings').SettingsScreen} />
            <Stack.Screen name="Folders" getComponent={() => require('../screens/Folders').FoldersScreen} />
            <Stack.Screen name="Downloads" getComponent={() => require('../screens/Downloads').DownloadsScreen} />
            <Stack.Screen name="TrackList" getComponent={() => require('../screens/TrackList').TrackListScreen} />
            <Stack.Screen name="Equalizer" getComponent={() => require('../screens/Equalizer').EqualizerScreen} />
            <Stack.Screen name="Account" getComponent={() => require('../screens/Account').AccountScreen} />
          </Stack.Navigator>
        </View>
      </View>
    );
  };
};

/*
 * The library's tab button draws a borderless ripple with no radius, which spreads across the
 * tab cell and past the bar. This one is the app's accent wash in a circle about the icon's size.
 */
const TAB_RIPPLE = { borderless: true, radius: 50 } as const;

const TabButton = ({
  href: _href,
  pressColor: _pressColor,
  pressOpacity: _pressOpacity,
  hoverEffect: _hoverEffect,
  android_ripple: _ripple,
  ...props
}: BottomTabBarButtonProps) => {
  const colors = useThemeColors();
  return <Pressable {...props} android_ripple={{ ...TAB_RIPPLE, color: colors.accbg }} />;
};

const HomeStack = tabStack('HomeRoot', () => HomeScreen);
const LibraryStack = tabStack('LibraryRoot', () => require('../screens/Library').LibraryScreen);
const PlaylistsStack = tabStack('PlaylistsRoot', () => require('../screens/Playlists').PlaylistsScreen);
const SearchStack = tabStack('SearchRoot', () => require('../screens/Search').SearchScreen);

export const TabNavigator = () => {
  const { t } = useTranslation('common');
  const theme = useTheme();
  const colors = useThemeColors();
  // Glass's phone bar is clear over a native blur (GlassTabBar). Nothing scrolls under the tablet
  // rail, so it only takes the tint.
  const glass = theme.id === 'glass';
  const wide = useWideLayout();
  const barBackground = glass ? (wide ? GLASS_BAR_TINT : 'transparent') : colors.s0;
  const barLine = glass ? 'rgba(255,255,255,0.10)' : colors.ln;
  // Brutal: a hard 2px black line on top of the tab bar (and mini player).
  const brutalLine = theme.id === 'brutal' ? { borderTopWidth: 2, borderTopColor: '#111111' } : {};
  const toastVisible = useModeStore((state) => state.toastVisible);
  const hideToast = useModeStore((state) => state.hideToast);
  // Clear the Android gesture bar / iOS home indicator; a fixed height alone puts labels under it.
  const insets = useSafeAreaInsets();

  // The mode toast itself is ModeToast in RootNavigator (one toast per switch).
  React.useEffect(() => {
    if (toastVisible) {
      const t = setTimeout(hideToast, 3000);
      return () => clearTimeout(t);
    }
  }, [toastVisible, hideToast]);

  return (
    <View className="flex-1">
      <Tab.Navigator
        id={undefined}
        tabBar={glass && !wide ? renderGlassTabBar : renderPlainTabBar}
        screenOptions={{
          headerShown: false,
          tabBarButton: TabButton,
          tabBarPosition: wide ? 'left' : 'bottom',
          tabBarVariant: wide ? 'material' : 'uikit',
          // Labels under the icons keep the rail narrow (beside them, the sidebar takes a third of the screen).
          ...(wide && { tabBarLabelPosition: 'below-icon' as const }),
          tabBarStyle: wide
            ? {
                width: RAIL_WIDTH + insets.left,
                paddingTop: insets.top + 16,
                paddingBottom: insets.bottom,
                paddingLeft: insets.left,
                backgroundColor: barBackground,
                borderRightColor: barLine,
                borderRightWidth: 1,
                elevation: 0,
              }
            : {
                height: 64 + insets.bottom,
                paddingBottom: insets.bottom,
                paddingLeft: insets.left,
                paddingRight: insets.right,
                backgroundColor: barBackground,
                borderTopColor: barLine,
                borderTopWidth: 1,
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                elevation: 0,
                ...brutalLine,
              },
          // On the rail each item spans it, so "Playlists" fits under its icon.
          tabBarItemStyle: wide ? { height: 72, width: RAIL_WIDTH - 8, alignSelf: 'center' } : { paddingTop: 8 },
          tabBarLabelStyle: {
            fontFamily: 'Geist',
            fontSize: 10,
            fontWeight: '600',
            letterSpacing: 0.3,
            marginTop: 4,
          },
          // Green in both modes (M01 / M02): the tab is navigation, not a source.
          tabBarActiveTintColor: colors.acc,
          tabBarInactiveTintColor: colors.t3,
        }}
      >
        <Tab.Screen
          name="Home"
          component={HomeStack}
          options={{
            // Route names stay English (navigation uses them); the label reads in the app language.
            tabBarLabel: t('nav.home'),
            tabBarIcon: ({ color }) => <Icon name="home" size={21} color={color} />,
          }}
        />
        {/* Every layout and app orders its sections the same: Home, Search, Library, Playlists. */}
        <Tab.Screen
          name="Search"
          component={SearchStack}
          options={{
            tabBarLabel: t('nav.search'),
            tabBarIcon: ({ color }) => <Icon name="search" size={21} color={color} />,
          }}
        />
        <Tab.Screen
          name="Library"
          component={LibraryStack}
          options={{
            tabBarLabel: t('nav.library'),
            tabBarIcon: ({ color }) => <Icon name="library" size={21} color={color} />,
          }}
        />
        <Tab.Screen
          name="Playlists"
          component={PlaylistsStack}
          options={{
            tabBarLabel: t('nav.playlists'),
            tabBarIcon: ({ color }) => <Icon name="playlist" size={21} color={color} />,
          }}
        />
      </Tab.Navigator>
      <MiniPlayer />
      <NowPlayingStandIn />
    </View>
  );
};
