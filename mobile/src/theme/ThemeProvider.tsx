import React, { useMemo } from 'react';
import { View } from 'react-native';
import { vars } from 'nativewind';
import { themeTokens, type ThemeTokens } from '../../../shared/theme/tokens';
import { useActiveThemeId } from './store';

export interface ThemeProviderProps {
  children: React.ReactNode;
}

/** The active theme's tokens; re-renders when the theme changes. */
export const useTheme = (): ThemeTokens => themeTokens(useActiveThemeId());

/** The active theme's colour map, for Icon/SVG/StatusBar props that can't take a class. */
export const useThemeColors = () => useTheme().colors;

const rootVars = (t: ThemeTokens) =>
  vars({
    ...Object.fromEntries(Object.entries(t.colors).map(([k, v]) => [`--color-${k}`, v])),
    ...Object.fromEntries(Object.entries(t.radius).map(([k, v]) => [`--radius-${k}`, `${v}px`])),
  });

/** Sets the theme's CSS variables on a root View, so every NativeWind colour class follows it. */
export const ThemeProvider = ({ children }: ThemeProviderProps) => {
  const theme = useTheme();
  const style = useMemo(() => [{ flex: 1, backgroundColor: theme.colors.bg }, rootVars(theme)], [theme]);
  // Keyed by theme so css-interop re-resolves every var() under it on a switch.
  return (
    <View key={theme.id} style={style}>
      {children}
    </View>
  );
};
