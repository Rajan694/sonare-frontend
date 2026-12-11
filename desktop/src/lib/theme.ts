import { DEFAULT_THEME, isThemeId, type ThemeId } from '../../../shared/theme/ids';
import { themeCssVars, themeTokens } from '../../../shared/theme/tokens';

export const DEFAULT_THEME_ID: ThemeId = DEFAULT_THEME;

/** Applies a theme id to the document: CSS variables, data-theme, color-scheme and theme-color meta. */
export const applyTheme = (id: unknown): void => {
  const t = themeTokens(id);
  const root = document.documentElement;

  for (const [name, value] of Object.entries(themeCssVars(t))) {
    root.style.setProperty(name, value);
  }

  root.setAttribute('data-theme', t.id);
  root.style.colorScheme = t.scheme;

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head?.appendChild(meta);
  }
  meta.content = t.colors.bg;
};

/**
 * Which theme actually applies: signed-in users get their chosen theme (when it is a known id);
 * guests, signed-out devices, unknown ids and the landing/admin pages always get the default.
 */
export const effectiveTheme = (signedIn: boolean, theme: unknown): ThemeId =>
  signedIn && isThemeId(theme) ? theme : DEFAULT_THEME;
