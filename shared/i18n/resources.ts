/**
 * The translations both apps load. English is the source of truth: every other language falls
 * back to it key by key, so a key missing from hi/*.json shows in English.
 *
 * Each app installs i18next itself and passes these to `init` with I18N_OPTIONS; this folder
 * stays dependency-free (JSON and plain TypeScript only).
 */
import enAuth from './locales/en/auth.json';
import enCommon from './locales/en/common.json';
import enErrors from './locales/en/errors.json';
import enHome from './locales/en/home.json';
import enLibrary from './locales/en/library.json';
import enPlayer from './locales/en/player.json';
import enSearch from './locales/en/search.json';
import enSettings from './locales/en/settings.json';
import hiAuth from './locales/hi/auth.json';
import hiCommon from './locales/hi/common.json';
import hiErrors from './locales/hi/errors.json';
import hiHome from './locales/hi/home.json';
import hiLibrary from './locales/hi/library.json';
import hiPlayer from './locales/hi/player.json';
import hiSearch from './locales/hi/search.json';
import hiSettings from './locales/hi/settings.json';
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, type LanguageCode } from './languages';

export const NAMESPACES = ['common', 'player', 'library', 'home', 'search', 'settings', 'auth', 'errors'] as const;
export type Namespace = (typeof NAMESPACES)[number];

/** English, whose keys type `t()` in both apps (see each app's i18next.d.ts). */
export const EN_RESOURCES = {
  common: enCommon,
  player: enPlayer,
  library: enLibrary,
  home: enHome,
  search: enSearch,
  settings: enSettings,
  auth: enAuth,
  errors: enErrors,
};

export const resources: Record<LanguageCode, Record<Namespace, Record<string, unknown>>> = {
  en: EN_RESOURCES,
  hi: {
    common: hiCommon,
    player: hiPlayer,
    library: hiLibrary,
    home: hiHome,
    search: hiSearch,
    settings: hiSettings,
    auth: hiAuth,
    errors: hiErrors,
  },
};

/**
 * The init options both apps share; each app adds `resources`, `lng` and its React binding.
 * Plain values, so this file needs no i18next import.
 */
export const I18N_OPTIONS = {
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...LANGUAGE_CODES],
  // A copy: i18next adds to and removes from its ns list (removeResourceBundle splices it).
  ns: [...NAMESPACES],
  defaultNS: 'common' as const,
  // React escapes text itself.
  interpolation: { escapeValue: false },
  returnNull: false,
};
