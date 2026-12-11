import React from 'react';
import { Pressable } from 'react-native';
import { Text } from './Text';
import { cn } from '../../lib/cn';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { springs } from '../../lib/motion';
import { useHardShadows } from '../../theme';

interface ButtonProps {
  onPress: () => void;
  children: React.ReactNode;
  icon?: React.ReactNode;
  accessibilityLabel?: string;
  variant?: 'accent' | 'gold' | 'outline' | 'solid' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  className?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable) as any;

export const Button = ({
  onPress,
  children,
  icon,
  accessibilityLabel,
  variant = 'accent',
  size = 'md',
  disabled = false,
  className,
}: ButtonProps) => {
  const scale = useSharedValue(1);
  const hard = useHardShadows();

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => (scale.value = withSpring(0.98, springs.press))}
      onPressOut={() => (scale.value = withSpring(1, springs.press))}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={disabled ? { disabled: true } : undefined}
      hitSlop={size === 'sm' ? { top: 8, bottom: 8, left: 8, right: 8 } : undefined}
      className={cn(
        // cn() only joins classes, so a caller's justify-* can't override a default one.
        'flex-row items-center rounded-full',
        !/\bjustify-/.test(className ?? '') && 'justify-center',
        size === 'sm' && 'min-h-[32px] px-3.5 gap-1.5',
        size === 'md' && 'min-h-[40px] px-[18px] gap-2',
        size === 'lg' && 'h-[48px] px-6 gap-2.5',
        variant === 'accent' && 'bg-acc shadow-glow-acc border-btn border-ln',
        variant === 'gold' && 'bg-gold shadow-glow-gold border-btn border-ln',
        variant === 'outline' && 'border border-ln2 bg-transparent',
        variant === 'solid' && 'bg-s3 border border-ln2',
        variant === 'ghost' && 'bg-transparent',
        disabled && 'opacity-40',
        className,
      )}
      // Neo-brutalist frames the filled buttons with a hard shadow, as the canvas's .btn-on.
      style={[style, (variant === 'accent' || variant === 'gold') && !disabled && hard.play]}
    >
      {icon}
      {typeof children === 'string' ? (
        <Text
          className={cn(
            'font-semibold tracking-tight',
            size === 'sm' ? 'text-bs' : size === 'md' ? 'text-bm' : 'text-tm',
            variant === 'accent' && 'text-accink',
            variant === 'gold' && 'text-goldink',
            (variant === 'outline' || variant === 'solid' || variant === 'ghost') && 'text-t1',
          )}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </AnimatedPressable>
  );
};
