import React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from './Text';
import { MotiView, MotiTransitionProp } from 'moti';
import { springs } from '../../lib/motion';
import { cn } from '../../lib/cn';
import { useTheme } from '../../theme';
import { GlassBlur, GLASS_SHEET_TINT } from '../../theme/GlassBlur';

export interface ToastProps {
  visible: boolean;
  message: string;
  subtext?: string;
  icon?: React.ReactNode;
  mode?: 'online' | 'offline';
  bottom?: number;
  accessibilityLiveRegion?: 'none' | 'polite' | 'assertive';
  /** A button on the right ("Undo", "Start over"). */
  action?: { label: string; onPress: () => void };
}

export const Toast = ({
  visible,
  message,
  subtext,
  icon,
  mode = 'online',
  bottom,
  accessibilityLiveRegion,
  action,
}: ToastProps) => {
  // A button takes room from the text: such a toast uses more of the screen width.
  const { width: screenWidth } = useWindowDimensions();
  const actionWidth = action ? { width: Math.min(368, screenWidth - 32) } : undefined;
  // Glass frosts the toast: its s2 alone let the row underneath read through the message.
  const theme = useTheme();
  const glass = theme.id === 'glass';
  return (
    <View
      pointerEvents="box-none"
      className="absolute left-0 right-0 items-center z-50"
      style={{ bottom: bottom ?? 80 }}
      accessibilityLiveRegion={accessibilityLiveRegion}
    >
      <MotiView
        // The faded-out toast stays mounted: its box must not catch taps either, or the row
        // above the mini player can't be tapped after any snackbar.
        pointerEvents="box-none"
        animate={{
          opacity: visible ? 1 : 0,
          translateY: visible ? 0 : 20,
        }}
        transition={
          {
            type: 'spring',
            ...springs.sheet,
          } as MotiTransitionProp
        }
      >
        <View
          // Faded out, it must not catch taps meant for what's underneath.
          pointerEvents={visible ? 'auto' : 'none'}
          className={cn(
            'border border-ln rounded-lg p-3 flex-row items-center gap-3 shadow-e3',
            glass ? 'overflow-hidden' : 'bg-s2',
            !action && 'w-80',
          )}
          style={actionWidth}
        >
          {glass && <GlassBlur tint={GLASS_SHEET_TINT} style={{ borderRadius: theme.radius.lg }} />}
          {icon && (
            <View
              className={cn(
                'w-8 h-8 rounded-full items-center justify-center',
                mode === 'online' ? 'bg-accbg2 text-acc' : 'bg-goldbg2 text-goldtx',
              )}
            >
              {icon}
            </View>
          )}
          <View className="flex-1 gap-0.5">
            <Text className="text-t1 text-tm font-medium">{message}</Text>
            {subtext && <Text className="text-t2 text-bs">{subtext}</Text>}
          </View>
          {action && (
            <Pressable
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              hitSlop={12}
              className="pl-1"
            >
              <Text className={cn('text-ll font-semibold', mode === 'online' ? 'text-acc' : 'text-goldtx')}>
                {action.label}
              </Text>
            </Pressable>
          )}
        </View>
      </MotiView>
    </View>
  );
};
