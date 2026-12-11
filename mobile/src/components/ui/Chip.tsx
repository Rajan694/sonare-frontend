import React from 'react';
import { View, Pressable } from 'react-native';
import { Text } from './Text';
import { cn } from '../../lib/cn';
import { useTheme, useTokenRings } from '../../theme';

interface ChipProps {
  label: string;
  icon?: React.ReactNode;
  onPress?: () => void;
  active?: boolean;
  size?: 'md' | 'sm';
  variant?: 'default' | 'gold';
  className?: string;
}

export const Chip = ({
  label,
  icon,
  onPress,
  active = false,
  size = 'md',
  variant = 'default',
  className,
}: ChipProps) => {
  const Component = onPress ? Pressable : View;
  // Neo-brutalist: the chosen chip keeps the black line on a pale fill (no dark-theme green ring);
  // the other non-Dark themes ring their own pale fill in their own accent tone.
  const brutal = useTheme().id === 'brutal';
  const tokenRings = useTokenRings();

  return (
    <Component
      {...(onPress && {
        onPress,
        accessibilityRole: 'button',
        accessibilityLabel: label,
        accessibilityState: { selected: active },
      })}
      className={cn(
        'flex-row items-center rounded-full border flex-none',
        size === 'sm' ? 'min-h-[26px] px-2.5 gap-1.5' : 'min-h-[32px] px-3.5 gap-1.5',
        // One background and border at a time: cn() only joins, so two bg-* classes fight.
        !active
          ? 'bg-s2 border-ln2'
          : brutal
            ? variant === 'gold'
              ? 'bg-goldbg border-ln'
              : 'bg-accbg border-ln'
            : tokenRings
              ? variant === 'gold'
                ? 'bg-goldbg border-goldbg2'
                : 'bg-accbg border-accbg2'
              : variant === 'gold'
                ? 'bg-goldbg2 border-[rgba(255,194,77,0.45)]'
                : 'bg-accbg2 border-[rgba(0,226,138,0.45)]',
        className,
      )}
    >
      {icon}
      <Text
        className={cn(
          'font-medium',
          size === 'sm' ? 'text-[12px]' : 'text-[13px]',
          active ? (variant === 'gold' ? 'text-goldtx' : 'text-acc') : 'text-t2',
        )}
      >
        {label}
      </Text>
    </Component>
  );
};
