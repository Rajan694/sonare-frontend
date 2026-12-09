/// <reference lib="es2021.intl" />
/**
 * "A, B and C" in the given locale: "A, B y C" in Spanish, "A, B और C" in Hindi. One name is that
 * name, none is ''. Each app passes its own formatLocale(); Hermes needs the Intl.ListFormat
 * polyfill (mobile/src/lib/intlPolyfills.ts).
 */
export const joinNames = (names: readonly string[], locale: string): string =>
  new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names);
