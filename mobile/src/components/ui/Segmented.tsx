import React from 'react';
import { View, Pressable } from 'react-native';
import { Text } from './Text';
import Animated, { ReduceMotion, useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { cn } from '../../lib/cn';
import Icon from './Icon';
import { useThemeColors, useTokenRings } from '../../theme';

interface SegmentedControlProps {
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
  variant?: 'default' | 'cloud-device';
  className?: string;
}

export const SegmentedControl = ({
  options,
  value,
  onChange,
  variant = 'default',
  className,
}: SegmentedControlProps) => {
  const colors = useThemeColors();
  // Light and Glass themes ring the chosen side in their own pale tone, not the dark theme's green/amber.
  const tokenRings = useTokenRings();
  // 0 until the row is measured; the pill stays hidden till then so it never paints at a guessed width.
  const [containerWidth, setContainerWidth] = React.useState(0);
  const activeIndex = options.findIndex((opt) => opt.value === value);
  const slidePosition = useSharedValue(activeIndex);

  React.useEffect(() => {
    // A short, plain slide: no spring, so the pill just moves to its option.
    slidePosition.value = withTiming(activeIndex, {
      duration: 140,
      reduceMotion: ReduceMotion.System,
    });
  }, [activeIndex, slidePosition]);

  const animatedStyle = useAnimatedStyle(() => {
    const itemWidth = Math.max(0, (containerWidth - 6) / options.length);
    return {
      opacity: containerWidth > 0 ? 1 : 0,
      width: itemWidth,
      transform: [
        {
          translateX: slidePosition.value * itemWidth,
        },
      ],
    };
    // No dependency list: Reanimated reads the closure itself on native and warns about one.
  });

  const Component = Animated.View as any;

  return (
    <View
      className={cn('flex-row bg-s1 rounded-full p-[3px] relative border border-ln2', className)}
      style={{ gap: 2 }}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
    >
      <View style={{ position: 'absolute', top: 3, bottom: 3, left: 3, right: 3 }} collapsable={false}>
        <Component
          style={animatedStyle}
          className={cn(
            'rounded-full absolute top-0 bottom-0',
            variant === 'default' && 'bg-s3',
            variant === 'cloud-device' &&
              value === 'online' &&
              (tokenRings ? 'bg-accbg border-[1px] border-accbg2' : 'bg-accbg2 border border-[rgba(0,226,138,0.35)]'),
            variant === 'cloud-device' &&
              value === 'offline' &&
              (tokenRings
                ? 'bg-goldbg border-[1px] border-goldbg2'
                : 'bg-goldbg2 border border-[rgba(255,194,77,0.35)]'),
          )}
        />
      </View>
      {options.map((option) => {
        const isActive = value === option.value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: isActive }}
            className="flex-1 h-[30px] px-3 flex-row items-center justify-center gap-1.5 z-10 rounded-full"
          >
            {variant === 'cloud-device' &&
              (option.value === 'online' ? (
                <Icon name="cloud" size={14} color={isActive ? colors.acc : colors.t3} />
              ) : (
                <Icon name="smartphone" size={14} color={isActive ? colors.goldtx : colors.t3} />
              ))}
            <Text
              numberOfLines={1}
              className={cn(
                'text-[12px] font-semibold tracking-[0.2px] text-center',
                isActive && variant === 'default' && 'text-t1',
                isActive && variant === 'cloud-device' && option.value === 'online' && 'text-acc',
                isActive && variant === 'cloud-device' && option.value === 'offline' && 'text-goldtx',
                !isActive && 'text-t3',
              )}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};
