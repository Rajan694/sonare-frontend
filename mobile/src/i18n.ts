import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from '../../shared/i18n/languages';
import { I18N_OPTIONS, resources } from '../../shared/i18n/resources';

// Starts in English; data/settings.ts switches to the saved language as it loads and on every
// change. This module imports nothing of the app's, so any module can import it without a cycle.
i18n.use(initReactI18next).init({
  ...I18N_OPTIONS,
  resources,
  lng: DEFAULT_LANGUAGE,
  initAsync: false,
});

export const currentLanguage = (): LanguageCode => {
  const l = i18n.language;
  return isLanguageCode(l) ? l : DEFAULT_LANGUAGE;
};

/**
 * Locale for dates and numbers: the app language, in the phone's own variant when it is the same
 * language, so English on an en-IN phone keeps "8 Dec 2026".
 */
export const formatLocale = (): string => {
  const lang = currentLanguage();
  const device = Intl.DateTimeFormat().resolvedOptions().locale;
  return device.split('-')[0].toLowerCase() === lang ? device : lang;
};

export { i18n };
export default i18n;
