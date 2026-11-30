import React from 'react';
import { Pressable } from 'react-native';
import { cn } from '../../lib/cn';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { springs } from '../../lib/motion';

interface IconButtonProps {
  icon: React.ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  size?: 28 | 32 | 40 | 44;
  variant?: 'default' | 'active' | 'bordered';
  disabled?: boolean;
  className?: string;
  /** Extra touch area on each side; by default enough to reach 48 dp, the Android minimum. */
  hitSlop?: number;
}

/** Android's minimum touch target; smaller buttons keep their look and get a bigger touch area. */
const MIN_TARGET = 48;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable) as any;

export const IconButton = ({
  icon,
  onPress,
  accessibilityLabel,
  size = 40,
  variant = 'default',
  disabled = false,
  className,
  hitSlop = Math.max(0, (MIN_TARGET - size) / 2),
}: IconButtonProps) => {
  const scale = useSharedValue(1);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => (scale.value = withSpring(0.94, springs.press))}
      onPressOut={() => (scale.value = withSpring(1, springs.press))}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      className={cn(
        'items-center justify-center rounded-full',
        variant === 'active' && 'bg-s3',
        variant === 'bordered' && 'border border-ln2',
        disabled && 'opacity-40',
        className,
      )}
      style={[{ width: size, height: size }, style]}
    >
      {icon}
    </AnimatedPressable>
  );
};
