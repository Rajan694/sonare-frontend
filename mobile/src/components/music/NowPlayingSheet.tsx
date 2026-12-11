import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useNavigation, type NavigationAction } from '@react-navigation/native';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import {
  SHEET_CLOSED,
  SHEET_FLING_VELOCITY,
  SHEET_SPRING,
  nowPlayingState,
  sheetOffset,
  sheetReady,
} from '../../lib/nowPlayingSheet';
import { useThemeColors } from '../../theme';

// A drag down starts once the finger has moved this far down; up or sideways never starts it.
const DRAG_START = 10;

/**
 * Now Playing as a sheet over the screen it opened from (the route is a transparent modal with
 * no animation of its own). It slides up when it opens from a tap, follows the finger when the
 * mini player is swiped up, closes when dragged down, and slides down for any other close
 * (the chevron, Back) before the route goes.
 *
 * A drag down closes it when it starts on the header, or anywhere once the details are
 * scrolled to the top: pass `scrollProps` to the screen's scroll view and `onHeaderLayout`
 * to a view around its header.
 */
export const useNowPlayingSheet = () => {
  const navigation = useNavigation<any>();
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const scrollY = useSharedValue(0);
  const headerBottom = useSharedValue(0);
  const armed = useSharedValue(false);
  const dragFrom = useSharedValue(0);

  // Whether the sheet has come to rest open. What's below the fold waits for it, so the frames
  // that bring the sheet up have less to draw.
  const [settled, setSettled] = useState(false);
  const settle = useCallback(() => setSettled(true), []);
  useAnimatedReaction(
    () => sheetOffset.value === 0,
    (open, wasOpen) => {
      if (open && !wasOpen) runOnJS(settle)();
    },
  );

  // Opening: the stand-in (or a swipe) has usually started the sheet on its way up already;
  // otherwise it is still down, so slide it up.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    nowPlayingState.screenMounted = true;
    const at = sheetOffset.value;
    if (at === 0) settle();
    if (at < height - 1) return;
    sheetOffset.value = height;
    sheetOffset.value = withSpring(0, SHEET_SPRING, (finished) => {
      if (finished) runOnJS(settle)();
    });
  }, [height, settle]);
  // A moment after it settles, this screen takes over the backdrop and the stand-in rests.
  useEffect(() => {
    if (!settled) return;
    const timer = setTimeout(() => {
      sheetReady.value = true;
    }, 250);
    return () => clearTimeout(timer);
  }, [settled]);
  useEffect(
    () => () => {
      nowPlayingState.screenMounted = false;
      cancelAnimation(sheetOffset);
      sheetOffset.value = SHEET_CLOSED;
      sheetReady.value = false;
    },
    [],
  );

  // Any other close (the chevron, Back, a link elsewhere) slides the sheet down first, then
  // lets the navigation go ahead. The latest one wins if another arrives on the way down.
  const closing = useRef(false);
  const pending = useRef<NavigationAction | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const finishClose = useCallback(
    (finished: boolean) => {
      closing.current = false;
      const action = pending.current;
      pending.current = null;
      // Not finished: grabbed again on the way down, so the drag decides.
      if (finished && action && mounted.current) navigation.dispatch(action);
    },
    [navigation],
  );
  useEffect(
    () =>
      navigation.addListener(
        'beforeRemove',
        (e: { preventDefault: () => void; data: { action: NavigationAction } }) => {
          // Already down (a drag closed it), under another screen, or reduced motion: just go.
          if (sheetOffset.value >= height - 1 || !navigation.isFocused() || reduceMotion) return;
          e.preventDefault();
          pending.current = e.data.action;
          if (closing.current) return;
          closing.current = true;
          sheetOffset.value = withSpring(height, SHEET_SPRING, (finished) => {
            runOnJS(finishClose)(!!finished);
          });
        },
      ),
    [navigation, height, reduceMotion, finishClose],
  );

  const close = useCallback(() => navigation.goBack(), [navigation]);
  const closePan = usePanGesture({
    activeOffsetY: DRAG_START,
    failOffsetY: -DRAG_START,
    failOffsetX: [-20, 20],
    onBegin: (e) => {
      armed.value = e.y <= headerBottom.value || scrollY.value <= 1;
    },
    onActivate: (e) => {
      if (!armed.value) return;
      cancelAnimation(sheetOffset);
      dragFrom.value = Math.min(sheetOffset.value, height) - e.translationY;
    },
    onUpdate: (e) => {
      if (!armed.value) return;
      sheetOffset.value = Math.min(height, Math.max(0, dragFrom.value + e.translationY));
    },
    onDeactivate: (e) => {
      if (!armed.value) return;
      const flungDown = e.velocityY > SHEET_FLING_VELOCITY;
      const flungUp = e.velocityY < -SHEET_FLING_VELOCITY;
      const farEnough = sheetOffset.value > height * 0.25;
      if (!e.canceled && (flungDown || (farEnough && !flungUp))) {
        sheetOffset.value = withSpring(height, { ...SHEET_SPRING, velocity: e.velocityY }, (finished) => {
          if (finished) runOnJS(close)();
        });
      } else {
        sheetOffset.value = withSpring(0, { ...SHEET_SPRING, velocity: e.velocityY });
      }
    },
  });

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.value = e.nativeEvent.contentOffset.y;
    },
    [scrollY],
  );
  const onHeaderLayout = useCallback(
    (e: LayoutChangeEvent) => {
      headerBottom.value = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
    },
    [headerBottom],
  );

  return {
    closePan,
    onHeaderLayout,
    settled,
    // The scroll view moves with the drag down rather than handing it over, and never
    // stretches at the top (that would look like the sheet tearing).
    scrollProps: {
      onScroll,
      scrollEventThrottle: 16,
      simultaneousWith: closePan,
      overScrollMode: 'never' as const,
    },
  };
};

export const NowPlayingSheet = ({
  sheet,
  children,
}: {
  sheet: ReturnType<typeof useNowPlayingSheet>;
  children: React.ReactNode;
}) => {
  const { height } = useWindowDimensions();
  const colors = useThemeColors();
  const sheetStyle = useAnimatedStyle(() => sheetFrame(sheetOffset.value, height));
  // The screen behind dims as the sheet comes up (the stand-in dims it until this one is ready).
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: sheetReady.value ? backdropOpacity(sheetOffset.value, height) : 0,
  }));
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, backdropStyle]}
      />
      <GestureDetector gesture={sheet.closePan}>
        <Animated.View
          style={[sheetStyles.sheet, { backgroundColor: colors.bg }, sheetStyle]}
          testID="now-playing-sheet"
        >
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

/**
 * How much of the theme's scrim (the dimming the other sheets use) covers the screen behind, with
 * the sheet's top edge `offset` down a window `height` tall: all of it once the sheet is open.
 */
export const backdropOpacity = (offset: number, height: number) => {
  'worklet';
  return 1 - Math.min(offset, height) / height;
};

/** The sheet's place and rounded top edge with its top `offset` down a window `height` tall. */
export const sheetFrame = (offset: number, height: number) => {
  'worklet';
  const y = Math.min(offset, height);
  const radius = y > 0 ? 20 : 0;
  return { transform: [{ translateY: y }], borderTopLeftRadius: radius, borderTopRightRadius: radius };
};

export const sheetStyles = StyleSheet.create({
  sheet: { flex: 1, overflow: 'hidden' },
});
