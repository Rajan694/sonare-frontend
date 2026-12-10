import React from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { durations } from '../../lib/motion';
import { cn } from '../../lib/cn';

const AnimatedView = Animated.View as any;

const SHIMMER_FROM = 0.55;
const SHIMMER_TO = 1;

interface SkeletonBlockProps {
  className?: string;
  width?: number | string;
  height?: number;
}

/** One shimmering placeholder block; opacity pulses between the two token-ish levels. */
const Block = ({ className, width, height }: SkeletonBlockProps) => {
  const opacity = useSharedValue(SHIMMER_FROM);
  // null until the system setting is known: nothing pulses before that, so a
  // reduce-motion user never sees even one shimmer cycle.
  const [reduceMotion, setReduceMotion] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (alive) setReduceMotion(enabled ?? false);
    });
    return () => {
      alive = false;
    };
  }, []);
  React.useEffect(() => {
    if (reduceMotion === null) return;
    if (reduceMotion) {
      cancelAnimation(opacity);
      opacity.value = 1;
      return;
    }
    opacity.value = withRepeat(withTiming(SHIMMER_TO, { duration: durations.slow }), -1, true);
    return () => cancelAnimation(opacity);
  }, [reduceMotion, opacity]);
  const shimmer = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <AnimatedView
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('bg-s3', className)}
      style={[{ width, height }, shimmer]}
    />
  );
};

interface SkeletonProps {
  className?: string;
}

/** A text line placeholder. */
export const SkeletonLine = ({
  className,
  width = '100%',
  height = 14,
}: SkeletonBlockProps & { width?: number | string }) => (
  <Block className={cn('rounded-md', className)} width={width} height={height} />
);

/** A block placeholder (cover art, cards). */
export const SkeletonBlock = ({
  className,
  width = 64,
  height = 64,
}: Required<Pick<SkeletonBlockProps, 'width' | 'height'>> & SkeletonProps) => (
  <Block className={cn('rounded-md', className)} width={width} height={height} />
);

/** A round placeholder (avatars, disc covers). */
export const SkeletonCircle = ({ className, size = 48 }: { className?: string; size?: number }) => (
  <Block className={cn('rounded-full', className)} width={size} height={size} />
);

/** A song-row-shaped placeholder: cover, two lines, trailing action. No call sites yet. */
export const SkeletonRow = ({ className }: SkeletonProps) => (
  <View className={cn('flex-row items-center px-2.5 py-2 gap-3', className)}>
    <SkeletonBlock width={48} height={48} />
    <View className="flex-1 gap-2">
      <SkeletonLine width="70%" />
      <SkeletonLine width="45%" height={11} />
    </View>
    <SkeletonCircle size={32} />
  </View>
);

/** A list of row placeholders. No call sites yet. */
export const SkeletonRows = ({ count = 6, className }: { count?: number; className?: string }) => (
  <View className={className}>
    {Array.from({ length: count }, (_, i) => (
      <SkeletonRow key={i} />
    ))}
  </View>
);
