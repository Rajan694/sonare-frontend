/**
 * The translations both apps load. English is the source of truth: every other language falls
 * back to it key by key, so a key missing from hi/*.json shows in English.
 *
 * Each app installs i18next itself and passes these to `init` with I18N_OPTIONS; this folder
 * stays dependency-free (JSON and plain TypeScript only).
 */
import bnAuth from './locales/bn/auth.json';
import bnCommon from './locales/bn/common.json';
import bnErrors from './locales/bn/errors.json';
import bnHome from './locales/bn/home.json';
import bnLibrary from './locales/bn/library.json';
import bnPlayer from './locales/bn/player.json';
import bnSearch from './locales/bn/search.json';
import bnSettings from './locales/bn/settings.json';
import enAuth from './locales/en/auth.json';
import enCommon from './locales/en/common.json';
import enErrors from './locales/en/errors.json';
import enHome from './locales/en/home.json';
import enLibrary from './locales/en/library.json';
import enPlayer from './locales/en/player.json';
import enSearch from './locales/en/search.json';
import enSettings from './locales/en/settings.json';
import esAuth from './locales/es/auth.json';
import esCommon from './locales/es/common.json';
import esErrors from './locales/es/errors.json';
import esHome from './locales/es/home.json';
import esLibrary from './locales/es/library.json';
import esPlayer from './locales/es/player.json';
import esSearch from './locales/es/search.json';
import esSettings from './locales/es/settings.json';
import hiAuth from './locales/hi/auth.json';
import hiCommon from './locales/hi/common.json';
import hiErrors from './locales/hi/errors.json';
import hiHome from './locales/hi/home.json';
import hiLibrary from './locales/hi/library.json';
import hiPlayer from './locales/hi/player.json';
import hiSearch from './locales/hi/search.json';
import hiSettings from './locales/hi/settings.json';
import paAuth from './locales/pa/auth.json';
import paCommon from './locales/pa/common.json';
import paErrors from './locales/pa/errors.json';
import paHome from './locales/pa/home.json';
import paLibrary from './locales/pa/library.json';
import paPlayer from './locales/pa/player.json';
import paSearch from './locales/pa/search.json';
import paSettings from './locales/pa/settings.json';
import ptAuth from './locales/pt/auth.json';
import ptCommon from './locales/pt/common.json';
import ptErrors from './locales/pt/errors.json';
import ptHome from './locales/pt/home.json';
import ptLibrary from './locales/pt/library.json';
import ptPlayer from './locales/pt/player.json';
import ptSearch from './locales/pt/search.json';
import ptSettings from './locales/pt/settings.json';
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
  es: {
    common: esCommon,
    player: esPlayer,
    library: esLibrary,
    home: esHome,
    search: esSearch,
    settings: esSettings,
    auth: esAuth,
    errors: esErrors,
  },
  pt: {
    common: ptCommon,
    player: ptPlayer,
    library: ptLibrary,
    home: ptHome,
    search: ptSearch,
    settings: ptSettings,
    auth: ptAuth,
    errors: ptErrors,
  },
  bn: {
    common: bnCommon,
    player: bnPlayer,
    library: bnLibrary,
    home: bnHome,
    search: bnSearch,
    settings: bnSettings,
    auth: bnAuth,
    errors: bnErrors,
  },
  pa: {
    common: paCommon,
    player: paPlayer,
    library: paLibrary,
    home: paHome,
    search: paSearch,
    settings: paSettings,
    auth: paAuth,
    errors: paErrors,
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
