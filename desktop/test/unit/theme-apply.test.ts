import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../../../shared/theme/tokens';
import { applyTheme, effectiveTheme } from '../../src/lib/theme';

const meta = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
const root = () => document.documentElement;

describe('theme apply', () => {
  it('WEB-THEME-010 applyTheme("vinyl") sets vinyl tokens, data-theme, light scheme and theme-color', () => {
    applyTheme('vinyl');
    expect(root().style.getPropertyValue('--color-bg')).toBe('#f1e6d2');
    expect(root().getAttribute('data-theme')).toBe('vinyl');
    expect(root().style.colorScheme).toBe('light');
    expect(meta()?.content).toBe('#f1e6d2');
  });

  it('WEB-THEME-011 applyTheme("dark") restores the dark defaults', () => {
    applyTheme('vinyl');
    applyTheme('dark');
    expect(root().style.getPropertyValue('--color-bg')).toBe('#000000');
    expect(root().getAttribute('data-theme')).toBe('dark');
    expect(root().style.colorScheme).toBe('dark');
    expect(meta()?.content).toBe('#000000');
  });

  it('WEB-THEME-012 effectiveTheme guest → dark', () => {
    expect(effectiveTheme(false, 'vinyl')).toBe('dark');
    expect(effectiveTheme(false, undefined)).toBe('dark');
  });

  it('WEB-THEME-013 effectiveTheme unknown id → dark', () => {
    expect(effectiveTheme(true, 'neon')).toBe('dark');
    expect(effectiveTheme(true, null)).toBe('dark');
    expect(effectiveTheme(true, 123)).toBe('dark');
  });

  it('WEB-THEME-014 effectiveTheme signed in with a known id keeps it', () => {
    expect(effectiveTheme(true, 'vinyl')).toBe('vinyl');
    expect(effectiveTheme(true, 'dark')).toBe('dark');
  });

  it('WEB-THEME-015 styles.css @theme declares every theme token, so each has a utility and a dark default', () => {
    const css = readFileSync(join(__dirname, '..', '..', 'src', 'styles.css'), 'utf8');
    const theme = css.slice(css.indexOf('@theme {'), css.indexOf('\n}\n', css.indexOf('@theme {')));
    const names = Object.values(THEMES).flatMap((t) => [
      ...Object.keys(t.colors).map((k) => `--color-${k}:`),
      ...Object.keys(t.radius).map((k) => `--radius-${k}:`),
      ...Object.keys(t.shadow).map((k) => `--shadow-${k}:`),
    ]);
    expect(names.filter((n) => !theme.includes(n))).toEqual([]);
  });
});
