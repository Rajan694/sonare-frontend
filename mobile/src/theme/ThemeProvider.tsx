import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { vars } from 'nativewind';
import { adaptiveColors, themeTokens, type ThemeTokens } from '../../../shared/theme/tokens';
import { useActiveThemeId } from './store';
import { useAdaptiveHueStore, useAdaptiveHueSync } from './adaptive';
import { SonarePlayer } from '../native/SonarePlayer';

export interface ThemeProviderProps {
  children: React.ReactNode;
}

/** The active theme's tokens; re-renders when the theme id or (adaptive) hue changes. */
export const useTheme = (): ThemeTokens => {
  const theme = themeTokens(useActiveThemeId());
  const hue = useAdaptiveHueStore((s) => s.hue);
  return useMemo(
    () => (theme.id === 'adaptive' && hue != null ? { ...theme, colors: adaptiveColors(hue) } : theme),
    [theme, hue],
  );
};

/** The active theme's colour map, for Icon/SVG/StatusBar props that can't take a class. */
export const useThemeColors = () => useTheme().colors;

const rootVars = (t: ThemeTokens) =>
  vars({
    ...Object.fromEntries(Object.entries(t.colors).map(([k, v]) => [`--color-${k}`, v])),
    ...Object.fromEntries(Object.entries(t.radius).map(([k, v]) => [`--radius-${k}`, `${v}px`])),
    // Neo-brutalist changes shape, not just colour: every rounded-full squares up, lines go 2px and
    // accent play buttons get a black frame (`border-btn`). Its hard shadows are in ./brutal.ts.
    '--radius-full': t.id === 'brutal' ? '0px' : '9999px',
    '--bw': t.id === 'brutal' ? '2px' : '1px',
    '--bw-btn': t.id === 'brutal' ? '2px' : '0px',
    // One family name: React Native takes no fallback list. Geist = the body face.
    '--font-display': t.fontDisplay ?? 'Geist',
  });

/** Sets the theme's CSS variables on a root View, so every NativeWind colour class follows it. */
export const ThemeProvider = ({ children }: ThemeProviderProps) => {
  useAdaptiveHueSync();
  const theme = useTheme();
  // The notifications take the accent: their icon circle, header and download progress bar.
  const accent = theme.colors.acc;
  useEffect(() => SonarePlayer.setNotificationAccent(accent), [accent]);
  const style = useMemo(() => [{ flex: 1, backgroundColor: theme.colors.bg }, rootVars(theme)], [theme]);
  // No key on purpose: css-interop re-resolves var() in place, and a key would remount the
  // navigator (a switch from Settings would land on Home and refetch every screen).
  return <View style={style}>{children}</View>;
};
