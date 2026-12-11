import React from 'react';
import { KeyboardAvoidingView, ScrollView, StatusBar, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cn } from '../../lib/cn';
import { useTheme } from '../../theme';

// RN 0.87 dropped the Android-only StatusBar props (backgroundColor,
// translucent) from its types (and css-interop's StatusBarProps augmentation
// shadows the real one), but the StatusBar runtime still merges them into
// its stack. Type the extra fields on top of the component's own props and
// pass them via a spread, which is checked against this type instead.
type ScreenStatusBarProps = React.ComponentProps<typeof StatusBar> & {
  backgroundColor?: string;
  translucent?: boolean;
};

interface ScreenProps {
  children: React.ReactNode;
  scrollable?: boolean;
  className?: string;
  contentContainerClassName?: string;
  /**
   * `'default'` (the default) paints an opaque black status bar.
   * `'transparent'` lets content show through behind it, for screens that
   * draw over the status bar (e.g. Now Playing art later); the caller owns
   * the top inset then. `'none'` leaves the status bar alone, for a copy of a screen drawn
   * ahead of time (Now Playing's stand-in) that must not restyle the bar of the one showing.
   */
  statusBar?: 'default' | 'transparent' | 'none';
}

// Edge-to-edge (Android 15+) ignores adjustResize, so the window no longer shrinks for the
// keyboard: pad the screen instead. A ScrollView that shrinks keeps its focused field in view;
// the offset leaves a gap so the field's rounded border clears the keyboard too.
export const KEYBOARD_GAP = 12;

const KeyboardSafe = ({ children }: { children: React.ReactNode }) => (
  <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={KEYBOARD_GAP} style={{ flex: 1 }}>
    {children}
  </KeyboardAvoidingView>
);

export const Screen = ({
  children,
  scrollable = true,
  className,
  contentContainerClassName,
  statusBar = 'default',
}: ScreenProps) => {
  // Sideways, the camera cutout is on the left or the right: keep content clear of it.
  const { left, right } = useSafeAreaInsets();
  const sides = { paddingLeft: left, paddingRight: right };
  const { scheme, colors, id } = useTheme();
  // Glass screens are see-through, so the wallpaper behind the navigator shows.
  const bg = id === 'glass' ? undefined : 'bg-bg';
  const transparent = statusBar === 'transparent';
  const statusBarProps: ScreenStatusBarProps = {
    barStyle: scheme === 'dark' ? 'light-content' : 'dark-content',
    backgroundColor: transparent ? 'transparent' : colors.bg,
    translucent: transparent,
  };
  if (scrollable) {
    return (
      <View className={cn('flex-1', bg)} style={sides}>
        <StatusBar {...statusBarProps} />
        <KeyboardSafe>
          <ScrollView
            className={cn('flex-1', className)}
            contentContainerClassName={cn('flex-grow', contentContainerClassName)}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </KeyboardSafe>
      </View>
    );
  }

  return (
    <View className={cn('flex-1', bg)} style={sides}>
      {statusBar !== 'none' && <StatusBar {...statusBarProps} />}
      <KeyboardSafe>
        <View className={cn('flex-1', className)}>{children}</View>
      </KeyboardSafe>
    </View>
  );
};
