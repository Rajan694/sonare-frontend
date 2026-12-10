import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import {
  checkEnglish,
  checkLanguage,
  checkRepo,
  collectStrings,
  findUnusedKeys,
} from '../../../shared/i18n/check-keys.mjs';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const frontendDir = path.resolve(desktopDir, '..');

const EN = {
  common: {
    play: 'Play',
    greeting: 'Hi {{name}}',
    join: 'New? <accent>Join</accent>',
    count: { songs_one: '{{count, number}} song', songs_other: '{{count, number}} songs' },
  },
};
const HI = {
  common: {
    play: 'चलाएँ',
    greeting: 'नमस्ते {{name}}',
    join: 'नए हैं? <accent>जुड़ें</accent>',
    count: { songs_one: '{{count, number}} गाना', songs_other: '{{count, number}} गाने' },
  },
};
const clone = <T>(value: T): T => structuredClone(value);
const problemsOf = (list: { ns: string; key: string; problem: string }[]) =>
  list.map((p) => `${p.ns} ${p.key}: ${p.problem}`);

describe('the i18n key check (shared/i18n/check-keys.mjs)', () => {
  it('WEB-I18N-KEYS-001 the real catalogs pass every check', () => {
    const { lines, keys } = checkRepo(frontendDir);
    expect(lines).toEqual([]);
    expect(keys).toBeGreaterThan(1000);
  });

  it('WEB-I18N-KEYS-002 a key a language lacks, and one English does not have, are reported', () => {
    expect(checkLanguage('hi', EN, HI, ['one', 'other'])).toEqual([]);

    const hi = clone(HI);
    delete (hi.common as Partial<typeof hi.common>).play;
    (hi.common as Record<string, unknown>).stale = 'पुराना';
    expect(problemsOf(checkLanguage('hi', EN, hi, ['one', 'other']))).toEqual([
      'common play: is missing (English: "Play")',
      "common stale: isn't in English",
    ]);
    expect(problemsOf(checkLanguage('hi', EN, {}, ['one', 'other']))).toEqual(['common : the file is missing']);
  });

  it("WEB-I18N-KEYS-003 plural keys need each form the language's rules use, and no others", () => {
    const es = {
      common: {
        play: 'Reproducir',
        greeting: 'Hola {{name}}',
        join: '¿Nuevo? <accent>Únete</accent>',
        count: { songs_one: '{{count, number}} canción', songs_other: '{{count, number}} canciones' },
      },
    };
    const spanishForms = new Intl.PluralRules('es').resolvedOptions().pluralCategories;
    expect(spanishForms).toContain('many');
    expect(problemsOf(checkLanguage('es', EN, es, spanishForms))).toEqual([
      'common count.songs_many: is missing (English: "{{count, number}} songs")',
    ]);

    const hi = clone(HI);
    (hi.common.count as Record<string, string>).songs_few = '{{count, number}} गाने';
    // A form may leave out {{count}}, as in "एक गाना" (one song).
    hi.common.count.songs_one = 'एक गाना';
    expect(problemsOf(checkLanguage('hi', EN, hi, ['one', 'other']))).toEqual([
      "common count.songs_few: is a plural form hi doesn't use",
    ]);
  });

  it('WEB-I18N-KEYS-004 an empty or blank value is reported, in English too, since i18next would show the key', () => {
    const hi = clone(HI);
    hi.common.play = '';
    hi.common.greeting = '   ';
    expect(problemsOf(checkLanguage('hi', EN, hi, ['one', 'other']))).toEqual([
      'common play: is empty (i18next would show the key itself)',
      'common greeting: is empty (i18next would show the key itself)',
    ]);
    expect(problemsOf(checkEnglish({ common: { play: '', pause: 3 } }))).toEqual([
      'common play: is empty (i18next would show the key itself)',
      'common pause: is 3, not text',
    ]);
  });

  it('WEB-I18N-KEYS-005 placeholders and tags must match English', () => {
    const hi = clone(HI);
    hi.common.greeting = 'नमस्ते {{naam}}';
    hi.common.join = 'नए हैं? जुड़ें';
    hi.common.count.songs_other = '{{n}} गाने';
    expect(problemsOf(checkLanguage('hi', EN, hi, ['one', 'other']))).toEqual([
      'common greeting: has placeholders [naam] but English has [name]',
      'common join: has placeholders [] but English has [<accent>]',
      'common count.songs_other: has placeholders [n] but English has []',
    ]);
  });

  it('WEB-I18N-KEYS-006 an English key no source uses is reported; literals, template heads, plural bases and $t count as use', () => {
    const en = {
      common: {
        play: 'Play',
        unused: 'Nobody shows me',
        inComment: 'Only a comment names me',
        nested: 'Also $t(common:linked)',
        linked: 'Linked',
        chips: { pop: 'Pop', rock: 'Rock' },
        count: { songs_one: '{{count}} song', songs_other: '{{count}} songs' },
      },
      errors: { code: { RATE_LIMITED: 'Slow down' } },
    };
    const strings = collectStrings(`
      // t('inComment') is only in a comment
      /* and t('inComment') here too */
      const a = t('play');
      const b = t(\`chips.\${id}\`);
      const c = t('common:count.songs', { count });
      const d = t(\`errors:code.\${code}\`);
      const e = t('nested');
      const re = /'unused'/g;
    `);
    expect(findUnusedKeys(en, strings)).toEqual([
      { ns: 'common', key: 'unused' },
      { ns: 'common', key: 'inComment' },
    ]);
  });

  it('WEB-I18N-KEYS-007 the source scan reads strings inside template expressions and skips regular expressions', () => {
    const { literals, heads } = collectStrings(
      "const x = `a ${cond ? t('inner.key') : `b ${y}`} c`; const r = s.replace(/\"/g, ''); const z = \"it's\";",
    );
    expect(literals).toContain('inner.key');
    expect(literals).toContain("it's");
    expect(heads).toContain('a ');
    expect(heads).toContain('b ');
    expect(literals).not.toContain('/g, ');
  });

  it('WEB-I18N-KEYS-008 any language may add a _zero form, checked like the others', () => {
    // Hindi "one" covers 0, so without it a count of 0 reads "0 गाना" (one song).
    const hi = clone(HI);
    (hi.common.count as Record<string, string>).songs_zero = '{{count, number}} गाने';
    expect(problemsOf(checkLanguage('hi', EN, hi, ['one', 'other']))).toEqual([]);
    (hi.common.count as Record<string, string>).songs_zero = '{{n}} गाने';
    expect(problemsOf(checkLanguage('hi', EN, hi, ['one', 'other']))).toEqual([
      'common count.songs_zero: has placeholders [n] but English has []',
    ]);
  });
});

describe('the no-literal-string lint rule (desktop/eslint.config.js)', () => {
  const lint = async (code: string, file = 'src/components/zzProbe.tsx') => {
    const [result] = await new ESLint({ cwd: desktopDir }).lintText(code, { filePath: path.join(desktopDir, file) });
    return result.messages.filter((m) => m.ruleId === 'i18next/no-literal-string').map((m) => m.line);
  };
  const PROBE = [
    'export const Probe = ({ on }: { on: boolean }) => (',
    '  <div title="Hover me" className="flex gap-2" aria-hidden="true" onClick={() => go("home")}>',
    '    Hello there',
    "    {on ? 'Playing' : 'Paused'}",
    '    <img alt="Cover art" src="x.png" />',
    '    <Thing label="Save" variant="ghost" confirmLabel="Delete it" />',
    "    {'♪'} <b>Sonare</b> · <b>YouTube</b> {3}",
    "    <i style={{ background: 'var(--gold)' }}>{t('common:actions.play')}</i>",
    '  </div>',
    ');',
    'declare const Thing: (p: Record<string, unknown>) => null;',
    'declare const go: (s: string) => void;',
    'declare const t: (s: string) => string;',
  ].join('\n');

  it('WEB-I18N-LINT-001 reports JSX text, text in JSX expressions and shown props; passes handlers, classes, symbols and brand names', async () => {
    // Line 2 twice: the title, and the text "Hello there", which is reported where the text node
    // starts (right after the <div …>). The ternary on line 4 counts once per branch.
    expect(await lint(PROBE)).toEqual([2, 2, 4, 4, 5, 6, 6]);
  }, 30_000);

  it('WEB-I18N-LINT-002 the landing site and the admin panel, which stay English, are not checked', async () => {
    expect(await lint(PROBE, 'src/components/landing/zzProbe.tsx')).toEqual([]);
    expect(await lint(PROBE, 'src/admin/zzProbe.tsx')).toEqual([]);
  }, 30_000);
});
