import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, isThemeId, THEME_IDS } from '../../../shared/theme/ids';
import { THEMES, themeCssVars, themeTokens } from '../../../shared/theme/tokens';
import { sanitizeSettings } from '../../../shared/settings';

describe('theme tokens', () => {
  it('WEB-THEME-001 every theme id has tokens with the same set of names', () => {
    const names = (id: keyof typeof THEMES) => Object.keys(themeCssVars(THEMES[id])).sort();
    for (const id of THEME_IDS) {
      expect(THEMES[id].id).toBe(id);
      expect(names(id)).toEqual(names(DEFAULT_THEME));
    }
  });

  it('WEB-THEME-002 an unknown id falls back to the default theme', () => {
    expect(isThemeId('vinyl')).toBe(true);
    expect(isThemeId('neon')).toBe(false);
    expect(themeTokens('neon').id).toBe('dark');
    expect(themeTokens(undefined).id).toBe('dark');
  });

  it('WEB-THEME-003 css variables use the names Tailwind gives the utilities', () => {
    const vars = themeCssVars(THEMES.vinyl);
    expect(vars['--color-bg']).toBe('#f1e6d2');
    expect(vars['--color-acc']).toBe('#1d6b66');
    expect(vars['--radius-art']).toBe('4px');
    expect(vars['--font-display']).toContain('Fraunces');
    expect(themeCssVars(THEMES.dark)['--font-display']).toBe('var(--font-sans)');
  });

  it('WEB-THEME-004 saved settings keep a known theme and drop an unknown one', () => {
    expect(sanitizeSettings({ theme: 'vinyl' }).theme).toBe('vinyl');
    expect(sanitizeSettings({ theme: 'neon' }).theme).toBeUndefined();
  });
});
