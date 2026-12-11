import { isThemeId, type ThemeId } from '../../../shared/theme/ids';
import { useAuthStore } from '../data/auth';
import { useSettingsStore } from '../data/settings';

/**
 * Active theme rule: signed in && settings.theme is a known theme id → that theme.
 * Otherwise (guest, signed out, unknown id) the app stays on dark — today's look,
 * unchanged for anyone who hasn't picked a theme.
 */
const pickTheme = (status: string, theme: unknown): ThemeId =>
  status === 'signedIn' && isThemeId(theme) ? theme : 'dark';

/** The active theme id right now (outside React). */
export const activeThemeId = (): ThemeId =>
  pickTheme(useAuthStore.getState().status, useSettingsStore.getState().theme);

/** The active theme id; re-renders on sign-in/out and on a theme change. */
export const useActiveThemeId = (): ThemeId => {
  const status = useAuthStore((s) => s.status);
  const theme = useSettingsStore((s) => s.theme);
  return pickTheme(status, theme);
};
