import { DEFAULT_THEME, isThemeId, type ThemeId } from '../../../shared/theme/ids';
import { themeCssVars, themeTokens, type ThemeColors } from '../../../shared/theme/tokens';

export const DEFAULT_THEME_ID: ThemeId = DEFAULT_THEME;

/**
 * The Adaptive theme's colours for the playing cover (null: none, so its resting colours). Kept
 * here rather than in the tint hook so applyTheme re-applies it: the theme effect in AppRoot runs
 * after the tint's (parents' effects run last) and would otherwise wipe the tint on every change.
 */
let adaptiveTint: ThemeColors | null = null;

const writeColors = (colors: ThemeColors): void => {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(colors)) root.style.setProperty(`--color-${k}`, v);
};

const setThemeColorMeta = (color: string): void => {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head?.appendChild(meta);
  }
  meta.content = color;
};

/** Applies a theme id to the document: CSS variables, data-theme, color-scheme and theme-color meta. */
export const applyTheme = (id: unknown): void => {
  const t = themeTokens(id);
  const root = document.documentElement;

  for (const [name, value] of Object.entries(themeCssVars(t))) {
    root.style.setProperty(name, value);
  }
  const tint = t.id === 'adaptive' ? adaptiveTint : null;
  if (tint) writeColors(tint);

  root.setAttribute('data-theme', t.id);
  root.style.colorScheme = t.scheme;
  setThemeColorMeta((tint ?? t.colors).bg);
};

/**
 * Sets the Adaptive theme's colours from the playing cover (null for its resting colours). They
 * show only while the Adaptive theme is applied; any other theme keeps its own.
 */
export const setAdaptiveTint = (colors: ThemeColors | null): void => {
  adaptiveTint = colors;
  if (document.documentElement.getAttribute('data-theme') === 'adaptive') applyTheme('adaptive');
};

/**
 * Which theme actually applies: signed-in users get their chosen theme (when it is a known id);
 * guests, signed-out devices, unknown ids and the landing/admin pages always get the default.
 */
export const effectiveTheme = (signedIn: boolean, theme: unknown): ThemeId =>
  signedIn && isThemeId(theme) ? theme : DEFAULT_THEME;
