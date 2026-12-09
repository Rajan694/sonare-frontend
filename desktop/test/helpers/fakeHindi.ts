import { afterEach, beforeEach } from 'vitest';
import i18n from '../../src/i18n';

type Bundle = { [key: string]: string | Bundle };

/** Every English value wrapped in «», so a test can see which text went through i18n. */
const wrap = (b: Bundle): Bundle =>
  Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'string' ? `«${v}»` : wrap(v)]));

/**
 * Runs each test of the file in a stand-in Hindi: these namespaces read as their English text in «»,
 * the rest fall back to plain English.
 */
export const useFakeHindi = (namespaces: string[]) => {
  beforeEach(async () => {
    for (const ns of namespaces) {
      i18n.addResourceBundle('hi', ns, wrap(i18n.getResourceBundle('en', ns) as Bundle), true, true);
    }
    await i18n.changeLanguage('hi');
  });
  afterEach(async () => {
    await i18n.changeLanguage('en');
    for (const ns of namespaces) i18n.removeResourceBundle('hi', ns);
  });
};
