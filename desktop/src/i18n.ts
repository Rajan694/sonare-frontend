import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18N_OPTIONS, resources } from '../../shared/i18n/resources';
import { errorText as translateError, type Translator } from '../../shared/i18n/errorText';
import {
  playingQueueName as resolvePlayingQueueName,
  queueName as resolveQueueName,
  type DeviceQueue,
  type PlayingQueue,
} from '../../shared/player/recentQueues';
import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from '../../shared/i18n/languages';
import { playingFromName as resolvePlayingFrom, type PlayingFrom } from '../../shared/player/queue';
import { PSEUDO_LANGUAGE, pseudoResources } from '../../shared/i18n/pseudo';
import { addLatinNumberFormat, withLatinDigits } from '../../shared/i18n/latinDigits';

// Starts in English; storage/settings.ts switches to the saved language as it loads and on every
// change. This module imports nothing of the app's, so any module can import it without a cycle
// (settings → api → … → neutralino → i18n).
void i18n.use(initReactI18next).init({
  ...I18N_OPTIONS,
  // Dev builds also carry the pseudo-locale (see setPseudoLocale).
  supportedLngs: import.meta.env.DEV ? [...I18N_OPTIONS.supportedLngs, PSEUDO_LANGUAGE] : I18N_OPTIONS.supportedLngs,
  resources: import.meta.env.DEV ? { ...resources, [PSEUDO_LANGUAGE]: pseudoResources() } : resources,
  lng: DEFAULT_LANGUAGE,
  initAsync: false,
});
addLatinNumberFormat(i18n.services.formatter);

let chosen: LanguageCode | null = null;
let pseudo = false;

/** Shows the app in this language (null: never picked, so English). */
export const applyLanguage = (language: LanguageCode | null) => {
  chosen = language;
  const lng = pseudo ? PSEUDO_LANGUAGE : (language ?? DEFAULT_LANGUAGE);
  if (i18n.language !== lng) void i18n.changeLanguage(lng);
};

/**
 * Dev builds only: shows the pseudo-locale (shared/i18n/pseudo.ts) in place of the chosen language,
 * or goes back to it. Open the app with ?pseudo=1 to turn it on, ?pseudo=0 to turn it off; the
 * choice stays across reloads.
 */
export const setPseudoLocale = (on: boolean) => {
  if (!import.meta.env.DEV) return;
  pseudo = on;
  applyLanguage(chosen);
};

const PSEUDO_KEY = 'sonare.pseudoLocale';
if (import.meta.env.DEV && typeof window !== 'undefined') {
  const asked = new URLSearchParams(window.location.search).get('pseudo');
  if (asked !== null) localStorage.setItem(PSEUDO_KEY, asked);
  setPseudoLocale(localStorage.getItem(PSEUDO_KEY) === '1');
}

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
  return withLatinDigits(device?.split('-')[0].toLowerCase() === lang ? device : lang);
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

/**
 * What to show for a failed request or action, in the app language: the error code's text, the
 * server's English message for a code the app doesn't know, else `fallback` (see shared/i18n/errorText).
 */
export const errorText = (err: unknown, fallback?: string): string =>
  translateError(i18n as unknown as Translator, err, fallback);

/** Now Playing's "Playing from" name: in the app language when the app wrote it (shared/player/queue). */
export const playingFromName = (from: PlayingFrom): string => resolvePlayingFrom(i18n as unknown as Translator, from);

/** A recent queue's name, in the app language when the app wrote it ("Liked Songs"). */
export const queueName = (queue: DeviceQueue): string => resolveQueueName(i18n as unknown as Translator, queue);

/** The same for the queue playing now, which may have no entry in `items` yet. */
export const playingQueueName = (playing: PlayingQueue, items: readonly DeviceQueue[]): string =>
  resolvePlayingQueueName(i18n as unknown as Translator, playing, items);

export { i18n };
export default i18n;
