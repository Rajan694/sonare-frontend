import type { ViewStyle } from 'react-native';
import { useTheme } from './ThemeProvider';

/*
 * Neo-brutalist's hard offset shadows. NativeWind can't carry a CSS box-shadow to Android (it keeps
 * only an iOS shadow colour), so these go in as React Native `boxShadow` styles instead.
 */
const HARD = {
  /** Cards and grouped lists. */
  card: { boxShadow: '4px 4px 0 #111111' },
  /** Accent / offline play buttons (with `border-btn border-ln`); no coloured glow under them. */
  play: { boxShadow: '3px 3px 0 #111111', shadowColor: 'transparent' },
  /** The big Now Playing cover. */
  cover: { boxShadow: '10px 10px 0 #111111' },
} satisfies Record<string, ViewStyle>;

const NONE: { [K in keyof typeof HARD]?: ViewStyle } = {};

/** The hard shadows under Neo-brutalist; every entry is undefined in the other themes. */
export const useHardShadows = (): { [K in keyof typeof HARD]?: ViewStyle } =>
  useTheme().id === 'brutal' ? HARD : NONE;
