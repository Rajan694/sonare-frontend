import React from 'react';
import { Pressable as RNPressable, type PressableProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useThemeColors } from '../../theme';

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable) as any;

const PRESSED_OPACITY = 0.85;

interface SonarePressableProps extends Omit<PressableProps, 'style' | 'children'> {
  children: React.ReactNode;
  className?: string;
  style?: PressableProps['style'];
}

/**
 * The shared pressable: an Android ripple plus a pressed opacity dip, so every tappable surface
 * answers the same way. No call sites yet — screens adopt it in the later polish pass.
 */
export const Pressable = React.forwardRef<React.ComponentRef<typeof RNPressable>, SonarePressableProps>(
  function SonarePressable({ children, className, style, disabled, ...props }, ref) {
    // The accent wash the theme already uses for pressed states (accbg).
    const colors = useThemeColors();
    const opacity = useSharedValue(1);
    const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
    return (
      <AnimatedPressable
        {...props}
        ref={ref}
        disabled={disabled}
        accessibilityState={disabled ? { disabled: true } : props.accessibilityState}
        android_ripple={{ color: colors.accbg, borderless: false }}
        onPressIn={(e: never) => {
          opacity.value = PRESSED_OPACITY;
          props.onPressIn?.(e);
        }}
        onPressOut={(e: never) => {
          opacity.value = 1;
          props.onPressOut?.(e);
        }}
        className={className}
        style={[style, fadeStyle]}
      >
        {children}
      </AnimatedPressable>
    );
  },
);
