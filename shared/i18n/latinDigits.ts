/**
 * Adds "-u-nu-latn" to a locale tag that has no Unicode extension, so numbers and dates use 0-9 in
 * every app language. Bengali's default is its own digits (০১২), which clashed with the Latin digits
 * in durations, sizes and the catalog text ("6-সংখ্যার কোড"); the other languages already use 0-9.
 */
export const withLatinDigits = (tag: string): string => (tag.includes('-u-') ? tag : `${tag}-u-nu-latn`);

type Formatter = {
  add(name: string, fn: (value: number, lng: string | undefined, options: Intl.NumberFormatOptions) => string): void;
};

/** Makes i18next's `{{count, number}}` use 0-9 too (its own formatter takes the bare language code). */
export const addLatinNumberFormat = (formatter: Formatter | undefined) =>
  formatter?.add('number', (value, lng, options) =>
    new Intl.NumberFormat(withLatinDigits(lng ?? 'en'), options).format(value),
  );
