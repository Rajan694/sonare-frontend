import { useEffect } from 'react';
import { useSettings } from '../storage/settings';
import { useAuth } from '../api/hooks';
import { applyTheme, DEFAULT_THEME_ID, effectiveTheme } from '../lib/theme';

/** Applies the right theme on mount and whenever sign-in / theme choice changes. */
export const useAppliedTheme = (): void => {
  const settings = useSettings();
  const { user, ready } = useAuth();
  const signedIn = !!user;

  useEffect(() => {
    if (!ready) return;
    applyTheme(effectiveTheme(signedIn, settings.theme));
  }, [ready, signedIn, settings.theme]);

  // Leaving the app (to the landing or admin pages, which stay dark) drops the theme.
  useEffect(() => () => applyTheme(DEFAULT_THEME_ID), []);
};
