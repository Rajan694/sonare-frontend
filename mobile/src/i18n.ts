import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from '../../shared/i18n/languages';
import { I18N_OPTIONS, resources } from '../../shared/i18n/resources';
import { useSettingsStore } from './data/settings';

const initialLanguage = useSettingsStore.getState().language ?? DEFAULT_LANGUAGE;

i18n.use(initReactI18next).init({
  ...I18N_OPTIONS,
  resources,
  lng: initialLanguage,
  initAsync: false,
});

useSettingsStore.subscribe((state, prev) => {
  if (state.language !== prev.language) {
    i18n.changeLanguage(state.language ?? DEFAULT_LANGUAGE);
  }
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
