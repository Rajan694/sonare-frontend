import { afterEach, beforeEach } from 'vitest';
import i18n from '../../src/i18n';
import { NAMESPACES } from '../../../shared/i18n/resources';

type Bundle = { [key: string]: string | Bundle };

/** Every English value wrapped in «», so a test can see which text went through i18n. */
const wrap = (b: Bundle): Bundle =>
  Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'string' ? `«${v}»` : wrap(v)]));

const bundle = (lng: string, ns: string): Bundle => structuredClone(i18n.getResourceBundle(lng, ns) as Bundle);

const replaceHindi = (ns: string, b: Bundle) => {
  i18n.removeResourceBundle('hi', ns);
  i18n.addResourceBundle('hi', ns, b);
};

/**
 * Runs each test of the file in a stand-in Hindi: these namespaces read as their English
 * text in «», the rest read as plain English. The real Hindi comes back after each test.
 */
export const useFakeHindi = (namespaces: string[]) => {
  let real: [string, Bundle][] = [];
  beforeEach(async () => {
    real = NAMESPACES.map((ns) => [ns, bundle('hi', ns)]);
    for (const ns of NAMESPACES) replaceHindi(ns, namespaces.includes(ns) ? wrap(bundle('en', ns)) : bundle('en', ns));
    await i18n.changeLanguage('hi');
  });
  afterEach(async () => {
    await i18n.changeLanguage('en');
    for (const [ns, b] of real) replaceHindi(ns, b);
  });
};
