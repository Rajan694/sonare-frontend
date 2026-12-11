import React from 'react';
import { View, Pressable, StyleSheet, Modal, KeyboardAvoidingView, useWindowDimensions } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming, runOnJS } from 'react-native-reanimated';
import { springs } from '../../lib/motion';
import { useTranslation } from 'react-i18next';
import { GestureHandlerRootView, PanGestureHandler, PanGestureHandlerGestureEvent } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { GlassBlur, GLASS_SHEET_TINT } from '../../theme/GlassBlur';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

const SPRING_CONFIG = springs.sheet;

export const Sheet = ({ visible, onClose, children }: SheetProps) => {
  const { t } = useTranslation('common');
  // The window's height now, not at start-up: the phone may have turned sideways since.
  const { height: SCREEN_HEIGHT } = useWindowDimensions();
  // Clear the home indicator / gesture bar below the sheet.
  const { bottom: insetBottom } = useSafeAreaInsets();
  // Glass frosts the sheet over the screen behind it: its s1 alone is a 7% white wash the
  // list behind read straight through.
  const theme = useTheme();
  const glass = theme.id === 'glass';
  const translateY = useSharedValue(SCREEN_HEIGHT);
  const opacity = useSharedValue(0);

  // Stays mounted until the close animation settles. Tracked in state because reading
  // translateY.value during render is not reactive (and Reanimated warns about it).
  const [mounted, setMounted] = React.useState(visible);
  // The latest `visible`, for callbacks that outlive the render that made them.
  const visibleRef = React.useRef(visible);
  visibleRef.current = visible;

  // Unmounts once a close ends, whether its spring finished or was interrupted (a drag
  // still in progress cancels it). Skipped if the sheet was reopened in the meantime.
  // Waiting for `finished` alone left an invisible Modal that swallowed every touch.
  const finishClose = React.useCallback(() => {
    if (!visibleRef.current) setMounted(false);
  }, []);

  React.useEffect(() => {
    if (visible) {
      setMounted(true);
      translateY.value = withSpring(0, SPRING_CONFIG);
      opacity.value = withTiming(1, { duration: 250 });
    } else {
      translateY.value = withSpring(SCREEN_HEIGHT, SPRING_CONFIG, () => {
        runOnJS(finishClose)();
      });
      opacity.value = withTiming(0, { duration: 250 });
    }
  }, [visible, translateY, opacity, SCREEN_HEIGHT, finishClose]);

  const onGestureEvent = (event: PanGestureHandlerGestureEvent) => {
    // Once closing, the close spring owns translateY.
    if (!visibleRef.current) return;
    if (event.nativeEvent.translationY > 0) {
      translateY.value = event.nativeEvent.translationY;
    }
  };

  const onGestureEnd = (event: PanGestureHandlerGestureEvent) => {
    if (!visibleRef.current) return;
    if (event.nativeEvent.translationY > 100 || event.nativeEvent.velocityY > 500) {
      // The parent flips `visible`, and the effect above animates out and unmounts.
      onClose();
    } else {
      translateY.value = withSpring(0, SPRING_CONFIG);
    }
  };

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const BackdropComponent = Animated.View as any;
  const SheetComponent = Animated.View as any;

  if (!visible && !mounted) return null;

  // A Modal, so the sheet covers the whole screen wherever it's declared (e.g. inside a
  // list row) instead of being clipped by, and drawn under, its siblings. Gesture handlers
  // need their own root view inside a Modal on Android.
  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
        <View style={StyleSheet.absoluteFill} className="justify-end" pointerEvents={visible ? 'auto' : 'none'}>
          <BackdropComponent style={[StyleSheet.absoluteFill, backdropStyle]}>
            <Pressable className="flex-1 bg-scrim" onPress={onClose} accessibilityLabel={t('actions.close')} />
          </BackdropComponent>

          {/* Rises above the keyboard when one of its fields is focused (the Modal draws
              edge-to-edge, so the window doesn't resize for it). */}
          <KeyboardAvoidingView behavior="padding">
            <PanGestureHandler enabled={visible} onGestureEvent={onGestureEvent as any} onEnded={onGestureEnd as any}>
              <SheetComponent
                style={[sheetStyle, { maxHeight: SCREEN_HEIGHT * 0.9, paddingBottom: insetBottom + 32 }]}
                className={`${glass ? 'overflow-hidden' : 'bg-s1'} rounded-t-3xl pt-2 border-t border-ln mt-24`}
              >
                {glass && (
                  <GlassBlur
                    tint={GLASS_SHEET_TINT}
                    testID="sheet-glass"
                    style={{ borderTopLeftRadius: theme.radius['3xl'], borderTopRightRadius: theme.radius['3xl'] }}
                  />
                )}
                <View className="w-12 h-1 bg-ln3 rounded-full self-center mb-6" />
                {children}
              </SheetComponent>
            </PanGestureHandler>
          </KeyboardAvoidingView>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
};
