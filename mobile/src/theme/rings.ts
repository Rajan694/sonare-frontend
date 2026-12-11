import { useTheme } from './ThemeProvider';

/**
 * Whether the theme rings its selected and status chips with its own tokens. Sonare Dark (and
 * Adaptive, which keeps Dark's accents) draws a brighter green/amber ring than its accbg2 token;
 * every other theme takes the canvas's on-10 fill and on-20 ring, which are its accbg / accbg2
 * (goldbg / goldbg2) tokens, so Retro Vinyl's teal never gets Dark's neon green around it.
 */
export const useTokenRings = (): boolean => {
  const id = useTheme().id;
  return id !== 'dark' && id !== 'adaptive';
};
