import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle } from 'react-native-reanimated';
import { usePlayerStore } from '../../store/player';
import { Screen } from '../layout/Screen';
import { SHEET_CLOSED, nowPlayingState, sheetOffset, sheetReady } from '../../lib/nowPlayingSheet';
import { backdropOpacity, sheetFrame, sheetStyles } from './NowPlayingSheet';
import { useThemeColors } from '../../theme';

// Drawn (and Now Playing's code loaded) this long after a song first shows, so it doesn't compete
// with the song starting.
const DRAW_AFTER_MS = 1500;
// Brought up for a screen that never came: put away rather than left covering the app.
const GIVE_UP_MS = 4000;

type Body = React.ComponentType<{ standIn?: boolean }>;

/**
 * Now Playing drawn ahead of time, under the tabs and out of sight. The real screen takes a
 * moment to load each time it opens, so a swipe up on the mini player showed nothing until it
 * had. This copy follows `sheetOffset` from the first frame. The screen opens at the same place
 * above it and covers it as soon as it's drawn; once that screen has settled open it takes over
 * the backdrop (`sheetReady`) and this one rests. It is hidden from accessibility, and only takes
 * touches (to keep them off the screen behind) while it is up on its own.
 */
export const NowPlayingStandIn = () => {
  const { height } = useWindowDimensions();
  const colors = useThemeColors();
  const hasTrack = usePlayerStore((state) => !!state.currentTrack);
  const [Body, setBody] = useState<Body | null>(null);

  useEffect(() => {
    if (!hasTrack || Body) return;
    const timer = setTimeout(
      () => setBody(() => require('../../screens/NowPlaying').NowPlayingBody as Body),
      DRAW_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [hasTrack, Body]);

  const drawn = hasTrack && !!Body;
  useEffect(() => {
    nowPlayingState.standInDrawn = drawn;
    return () => {
      nowPlayingState.standInDrawn = false;
    };
  }, [drawn]);

  // The sheet is open but Now Playing never mounted (the navigation went nowhere): put it away.
  // Not while it's on its way up or held mid-swipe: Now Playing only loads once it's open.
  const giveUp = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onOpen = useCallback((open: boolean) => {
    clearTimeout(giveUp.current);
    if (!open) return;
    giveUp.current = setTimeout(() => {
      if (nowPlayingState.screenMounted) return;
      cancelAnimation(sheetOffset);
      sheetOffset.value = SHEET_CLOSED;
    }, GIVE_UP_MS);
  }, []);
  useEffect(() => () => clearTimeout(giveUp.current), []);
  useAnimatedReaction(
    () => sheetOffset.value === 0,
    (open, was) => {
      if (open !== was) runOnJS(onOpen)(open);
    },
  );

  const bodyStyle = useAnimatedStyle(() => {
    // Resting: below the window, and not drawn at all.
    const offset = sheetReady.value ? height : sheetOffset.value;
    return { ...sheetFrame(offset, height), opacity: offset >= height ? 0 : 1 };
  });

  return (
    <View
      pointerEvents="box-none"
      style={styles.layer}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="now-playing-stand-in"
    >
      <Backdrop height={height} />
      {drawn && Body && (
        <Animated.View
          pointerEvents="none"
          style={[sheetStyles.sheet, { backgroundColor: colors.bg }, bodyStyle]}
          testID="now-playing-stand-in-sheet"
        >
          <Screen scrollable={false} className="bg-bg" statusBar="none">
            <Body standIn />
          </Screen>
        </Animated.View>
      )}
    </View>
  );
};

/**
 * The dimmed screen behind the sheet. While the sheet is up on the stand-in alone it also takes
 * the touches, so a tap meant for Now Playing doesn't land on the screen behind before Now Playing
 * is there to answer it. Its own component: that switch shouldn't redraw the stand-in's body.
 */
const Backdrop = ({ height }: { height: number }) => {
  const colors = useThemeColors();
  const [blocking, setBlocking] = useState(false);
  useAnimatedReaction(
    () => sheetOffset.value < height - 1 && !sheetReady.value,
    (now, was) => {
      if (now !== was) runOnJS(setBlocking)(now);
    },
  );
  const style = useAnimatedStyle(() => ({
    opacity: sheetReady.value ? 0 : backdropOpacity(sheetOffset.value, height),
  }));
  return (
    <Animated.View
      pointerEvents={blocking ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, style]}
      testID="now-playing-stand-in-backdrop"
    />
  );
};

const styles = StyleSheet.create({
  // Above the mini player (z-50), which the sheet rises out of.
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 60 },
});
