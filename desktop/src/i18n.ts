import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18N_OPTIONS, resources } from '../../shared/i18n/resources';
import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from '../../shared/i18n/languages';
import { getSettings, subscribeSettings } from './storage/settings';

const lng = getSettings().language ?? DEFAULT_LANGUAGE;

void i18n.use(initReactI18next).init({
  ...I18N_OPTIONS,
  resources,
  lng,
  initAsync: false,
});

subscribeSettings(() => {
  const newLng = getSettings().language ?? DEFAULT_LANGUAGE;
  if (i18n.language !== newLng) {
    void i18n.changeLanguage(newLng);
  }
});

export const currentLanguage = (): LanguageCode => {
  const l = i18n.language;
  return isLanguageCode(l) ? l : DEFAULT_LANGUAGE;
};

/**
 * Locale for dates and numbers: the app language, in the device's own variant when it is the same
 * language, so English on an en-IN machine keeps "8 Dec 2026".
 */
export const formatLocale = (): string => {
  const lang = currentLanguage();
  const device = typeof navigator === 'undefined' ? undefined : navigator.language;
  return device?.split('-')[0].toLowerCase() === lang ? device : lang;
};

let syncingDocument = false;
/** <html lang> follows the app language. Only the app calls this: the landing and admin pages stay English. */
export const syncDocumentLanguage = () => {
  document.documentElement.lang = i18n.language;
  if (syncingDocument) return;
  syncingDocument = true;
  i18n.on('languageChanged', (l) => {
    document.documentElement.lang = l;
  });
};

export { i18n };
export default i18n;
