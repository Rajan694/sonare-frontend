/**
 * A pseudo-locale for dev builds only: the English text with every letter accented, about 30%
 * longer and wrapped in [ ]. Walking through the app in it shows text that skipped i18n (plain
 * English) and rows too tight for longer languages. It is never offered to users or saved with the
 * account; each app turns it on its own dev-only way (see its i18n.ts).
 */
import { EN_RESOURCES, NAMESPACES, type Namespace } from './resources';

/** Android's tag for accented English, so Intl formats numbers and dates as English. */
export const PSEUDO_LANGUAGE = 'en-XA';

const PLAIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ACCENTED = [...'ÅƁÇĐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽåƀçðéƒĝĥîĵķļṁñöþǫŕšţûṽŵẋýž'];
const ACCENT = new Map([...PLAIN].map((c, i) => [c, ACCENTED[i]]));

// What i18next reads inside a value stays as it is: {{name}}, $t(key) and <Trans>'s <1>…</1> or
// <accent>…</accent>.
const MARKUP = /(\{\{[^}]*\}\}|\$t\([^)]*\)|<\/?[\w-]+\s*\/?>)/;

export const pseudoLocalize = (text: string): string => {
  let letters = 0;
  const body = text
    .split(MARKUP)
    .map((part, i) => {
      if (i % 2 === 1) return part; // split puts the markup it matched at odd indexes
      return [...part]
        .map((c) => {
          const accented = ACCENT.get(c);
          if (accented) letters += 1;
          return accented ?? c;
        })
        .join('');
    })
    .join('');
  return `[${body}${'~'.repeat(Math.ceil(letters * 0.3))}]`;
};

type Bundle = { [key: string]: string | Bundle };

const pseudoBundle = (b: Bundle): Bundle =>
  Object.fromEntries(
    Object.entries(b).map(([k, v]) => [k, typeof v === 'string' ? pseudoLocalize(v) : pseudoBundle(v)]),
  );

/** Every English namespace, pseudo-localized, to add to the resources under PSEUDO_LANGUAGE. */
export const pseudoResources = (): Record<Namespace, Bundle> =>
  Object.fromEntries(NAMESPACES.map((ns) => [ns, pseudoBundle(EN_RESOURCES[ns] as Bundle)])) as Record<
    Namespace,
    Bundle
  >;
