import React from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { cn } from '../../lib/cn';
import { useTheme } from '../../theme';

interface BadgeProps {
  label: string;
  icon?: React.ReactNode;
  variant: 'local' | 'cloud' | 'download' | 'neutral';
  className?: string;
}

export const Badge = ({ label, icon, variant, className }: BadgeProps) => {
  // Neo-brutalist's light ground: a pale fill with a slightly deeper ring, as the canvas draws it.
  const brutal = useTheme().id === 'brutal';
  return (
    <View
      className={cn(
        'flex-row items-center gap-1 h-[20px] px-[7px] rounded-xs flex-none',
        variant === 'local' && (brutal ? 'bg-goldbg border-[1px] border-goldbg2' : 'bg-goldbg2'),
        variant === 'cloud' && (brutal ? 'bg-accbg border-[1px] border-accbg2' : 'bg-accbg2'),
        variant === 'download' && 'bg-[rgba(77,163,255,0.18)]',
        variant === 'neutral' && 'bg-s3',
        className,
      )}
    >
      {icon}
      <Text
        className={cn(
          'text-[10px] font-semibold tracking-[0.4px] uppercase',
          variant === 'local' && 'text-goldtx',
          variant === 'cloud' && 'text-acc',
          variant === 'download' && 'text-blue',
          variant === 'neutral' && 'text-t2',
        )}
      >
        {label}
      </Text>
    </View>
  );
};
