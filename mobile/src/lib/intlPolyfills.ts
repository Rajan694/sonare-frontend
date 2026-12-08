/**
 * Hermes on Android has Intl.NumberFormat and Intl.DateTimeFormat but no Intl.Locale,
 * Intl.PluralRules or Intl.RelativeTimeFormat. i18next needs PluralRules to pick "1 song" vs
 * "2 songs", and the date helpers in lib/format.ts use RelativeTimeFormat. Each polyfill only
 * installs itself when the engine lacks the API (jest on Node keeps the built-in ones).
 *
 * Import this before src/i18n. Every language in shared/i18n/languages.ts needs its two
 * locale-data lines below.
 */
import '@formatjs/intl-locale/polyfill.js';
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-relativetimeformat/polyfill.js';

import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/hi.js';
import '@formatjs/intl-relativetimeformat/locale-data/en.js';
import '@formatjs/intl-relativetimeformat/locale-data/hi.js';
