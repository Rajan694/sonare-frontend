/**
 * Hermes on Android has Intl.NumberFormat and Intl.DateTimeFormat but no Intl.Locale,
 * Intl.PluralRules, Intl.RelativeTimeFormat or Intl.ListFormat. i18next needs PluralRules to pick
 * "1 song" vs "2 songs", the date helpers in lib/format.ts use RelativeTimeFormat, and
 * shared/i18n/joinNames uses ListFormat for "A, B and C". Each polyfill only installs itself when
 * the engine lacks the API (jest on Node keeps the built-in ones).
 *
 * Import this before src/i18n. Every language in shared/i18n/languages.ts needs a locale-data line
 * below for each of the three.
 */
import '@formatjs/intl-locale/polyfill.js';
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-relativetimeformat/polyfill.js';
import '@formatjs/intl-listformat/polyfill.js';

import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/hi.js';
import '@formatjs/intl-pluralrules/locale-data/es.js';
import '@formatjs/intl-pluralrules/locale-data/pt.js';
import '@formatjs/intl-pluralrules/locale-data/bn.js';
import '@formatjs/intl-pluralrules/locale-data/pa.js';
import '@formatjs/intl-relativetimeformat/locale-data/en.js';
import '@formatjs/intl-relativetimeformat/locale-data/hi.js';
import '@formatjs/intl-relativetimeformat/locale-data/es.js';
import '@formatjs/intl-relativetimeformat/locale-data/pt.js';
import '@formatjs/intl-relativetimeformat/locale-data/bn.js';
import '@formatjs/intl-relativetimeformat/locale-data/pa.js';
import '@formatjs/intl-listformat/locale-data/en.js';
import '@formatjs/intl-listformat/locale-data/hi.js';
import '@formatjs/intl-listformat/locale-data/es.js';
import '@formatjs/intl-listformat/locale-data/pt.js';
import '@formatjs/intl-listformat/locale-data/bn.js';
import '@formatjs/intl-listformat/locale-data/pa.js';
