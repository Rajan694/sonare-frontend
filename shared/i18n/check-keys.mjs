#!/usr/bin/env node
/**
 * Checks the translation catalogs in shared/i18n/locales. Both apps run it in `npm run lint`
 * (`node ../shared/i18n/check-keys.mjs`), so CI fails when:
 *
 * - a language lacks a key English has, or has a key English doesn't. A plural key needs the
 *   forms the language's own plural rules use: Hindi `_one` and `_other`, Spanish also `_many`.
 *   Any language may add `_zero`, which i18next uses for a count of 0.
 * - a value is empty. i18next shows the key itself for "", so the screen would read "nav.home".
 * - a translation's {{placeholders}} or <tags> differ from the English ones.
 * - an English key isn't used by either app.
 * - shared/i18n/languages.ts, resources.ts and the locale folders disagree.
 *
 * `node check-keys.mjs es` (or `es/library`) shows only that language's (or file's) problems.
 *
 * The functions are exported for the tests (desktop/test/unit/i18n-check-keys.test.ts). The file
 * has no dependencies, so it runs from either app with plain Node.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/** { a: { b: 'x' } } → { 'a.b': 'x' }. Anything that isn't a plain object is a leaf. */
export const flatten = (obj, prefix = '', out = {}) => {
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, full, out);
    else out[full] = value;
  }
  return out;
};

/** 'songs_one' → 'songs' when the keys also hold 'songs_other'; null for a key that isn't a plural form. */
export const pluralBase = (key, keys) => {
  const match = PLURAL_SUFFIX.exec(key);
  if (!match) return null;
  const base = key.slice(0, -match[0].length);
  return keys.has(`${base}_other`) ? base : null;
};

/** The {{placeholder}} names and <tag> names in a value, e.g. ['count', '<accent>']. */
export const placeholders = (value) => {
  const found = new Set();
  for (const m of String(value).matchAll(/\{\{\s*([^,}\s]+)/g)) found.add(m[1]);
  for (const m of String(value).matchAll(/<\/?([A-Za-z0-9]+)\s*\/?>/g)) found.add(`<${m[1]}>`);
  return [...found].sort();
};

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Problems with one value: it must be text with something in it.
 * @returns {string | null}
 */
const valueProblem = (value) => {
  if (typeof value !== 'string') return `is ${JSON.stringify(value)}, not text`;
  if (!value.trim()) return 'is empty (i18next would show the key itself)';
  return null;
};

/**
 * Compares one language's catalogs with English.
 * @param {string} lang e.g. 'hi'
 * @param {Record<string, object>} en English catalogs by namespace
 * @param {Record<string, object>} other the language's catalogs by namespace
 * @param {string[]} pluralCategories the language's plural forms, e.g. ['one', 'other']
 * @returns {{ lang: string, ns: string, key: string, problem: string }[]}
 */
export const checkLanguage = (lang, en, other, pluralCategories) => {
  const problems = [];
  const add = (ns, key, problem) => problems.push({ lang, ns, key, problem });

  for (const ns of Object.keys(en)) {
    if (!other[ns]) {
      add(ns, '', 'the file is missing');
      continue;
    }
    const enFlat = flatten(en[ns]);
    const flat = flatten(other[ns]);
    const enKeys = new Set(Object.keys(enFlat));

    // What the language should have, each with the English text its placeholders must match.
    const expected = new Map();
    const bases = new Set();
    for (const key of enKeys) {
      const base = pluralBase(key, enKeys);
      if (base === null) expected.set(key, { english: enFlat[key], plural: false });
      else bases.add(base);
    }
    for (const base of bases) {
      for (const category of pluralCategories) {
        expected.set(`${base}_${category}`, { english: enFlat[`${base}_other`], plural: true });
      }
      // i18next's own "0" form, used in every language when English has one.
      if (enKeys.has(`${base}_zero`)) expected.set(`${base}_zero`, { english: enFlat[`${base}_zero`], plural: true });
      // Optional anywhere else: i18next tries `_zero` first for a count of 0, so a language whose
      // "one" form covers 0 (Hindi, Punjabi, Portuguese) can say "0 गाने" rather than "0 गाना".
      else if (`${base}_zero` in flat) expected.set(`${base}_zero`, { english: enFlat[`${base}_other`], plural: true });
    }

    for (const [key, { english, plural }] of expected) {
      if (!(key in flat)) {
        add(ns, key, `is missing (English: ${JSON.stringify(english)})`);
        continue;
      }
      const bad = valueProblem(flat[key]);
      if (bad) {
        add(ns, key, bad);
        continue;
      }
      // A plural form may leave out {{count}} ("एक गाना"), but nothing else.
      const ignore = plural ? ['count'] : [];
      const want = placeholders(english).filter((p) => !ignore.includes(p));
      const got = placeholders(flat[key]).filter((p) => !ignore.includes(p));
      if (!sameList(want, got)) {
        add(ns, key, `has placeholders [${got.join(', ')}] but English has [${want.join(', ')}]`);
      }
    }
    for (const key of Object.keys(flat)) {
      if (expected.has(key)) continue;
      const base = PLURAL_SUFFIX.exec(key) && bases.has(key.replace(PLURAL_SUFFIX, ''));
      add(ns, key, base ? `is a plural form ${lang} doesn't use` : "isn't in English");
    }
  }
  return problems;
};

/** Empty or non-text values in the English catalogs. */
export const checkEnglish = (en) => {
  const problems = [];
  for (const [ns, catalog] of Object.entries(en)) {
    for (const [key, value] of Object.entries(flatten(catalog))) {
      const bad = valueProblem(value);
      if (bad) problems.push({ lang: 'en', ns, key, problem: bad });
    }
  }
  return problems;
};

/**
 * The string literals in a source file, and the heads of template literals that have
 * expressions in them (`errors:code.${code}` → 'errors:code.'). Comments are skipped.
 * @returns {{ literals: Set<string>, heads: Set<string> }}
 */
export const collectStrings = (source, into = { literals: new Set(), heads: new Set() }) => {
  const { literals, heads } = into;
  let i = 0;
  let lastSignificant = '';
  // Inside `${…}` of a template: how many braces deep, per open template.
  const templates = [];

  const readQuoted = (quote) => {
    let text = '';
    i++;
    while (i < source.length && source[i] !== quote && source[i] !== '\n') {
      if (source[i] === '\\') {
        text += source[i + 1] ?? '';
        i += 2;
      } else text += source[i++];
    }
    i++;
    return text;
  };

  // Reads template text from just after ` or } up to the closing ` or the next ${.
  const readTemplate = (head) => {
    let text = '';
    while (i < source.length) {
      const c = source[i];
      if (c === '\\') {
        text += source[i + 1] ?? '';
        i += 2;
      } else if (c === '`') {
        i++;
        if (head && templates.at(-1)?.hasExpr === false) literals.add(text);
        templates.pop();
        return;
      } else if (c === '$' && source[i + 1] === '{') {
        i += 2;
        const t = templates.at(-1);
        if (head && !t.hasExpr) heads.add(text);
        t.hasExpr = true;
        t.depth = 1;
        return;
      } else text += source[i++];
    }
  };

  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
    } else if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 2;
    } else if (c === '/' && (lastSignificant === '' || '(,=:[!&|?{};+-*%<>~^'.includes(lastSignificant))) {
      // A regular expression literal.
      i++;
      let inClass = false;
      while (i < source.length && source[i] !== '\n') {
        if (source[i] === '\\') i += 2;
        else if (source[i] === '[') ((inClass = true), i++);
        else if (source[i] === ']') ((inClass = false), i++);
        else if (source[i] === '/' && !inClass) break;
        else i++;
      }
      i++;
      lastSignificant = 'r';
    } else if (c === "'" || c === '"') {
      literals.add(readQuoted(c));
      lastSignificant = 's';
    } else if (c === '`') {
      i++;
      templates.push({ hasExpr: false, depth: 0 });
      readTemplate(true);
      lastSignificant = 's';
    } else if (templates.length && templates.at(-1).depth > 0 && (c === '{' || c === '}')) {
      const t = templates.at(-1);
      i++;
      if (c === '{') t.depth++;
      else if (--t.depth === 0) readTemplate(false);
      lastSignificant = c === '{' ? '{' : 's';
    } else {
      if (!/\s/.test(c)) lastSignificant = c;
      i++;
    }
  }
  return into;
};

// A key path ending in '.', with or without its namespace: 'chips.', 'errors:code.'. A bare 'search:'
// is left out: it heads cache keys such as `search:${type}:${q}`, and would mark every search key used.
const KEY_HEAD = /^(?:[A-Za-z]+:)?[A-Za-z][\w-]*(?:\.[\w-]+)*\.$/;

/**
 * English keys that no source mentions. A key counts as used when a string literal is the key
 * ('nav.home' or 'common:nav.home'), when a template head or literal ending in '.' starts
 * it (`chips.${id}` uses every chips.* key), or when another value nests it with $t(…).
 * Plural forms count through their base ('songs' uses songs_one and songs_other).
 * @returns {{ ns: string, key: string }[]}
 */
export const findUnusedKeys = (en, { literals, heads }) => {
  const nested = new Set();
  for (const catalog of Object.values(en)) {
    for (const value of Object.values(flatten(catalog))) {
      for (const m of String(value).matchAll(/\$t\(\s*([^,)\s]+)/g)) nested.add(m[1]);
    }
  }
  const prefixes = [...literals, ...heads].filter((s) => KEY_HEAD.test(s));
  const unused = [];
  for (const [ns, catalog] of Object.entries(en)) {
    const keys = new Set(Object.keys(flatten(catalog)));
    for (const key of keys) {
      const name = pluralBase(key, keys) ?? key;
      const full = `${ns}:${name}`;
      const used =
        [name, full, key, `${ns}:${key}`].some((k) => literals.has(k) || nested.has(k)) ||
        prefixes.some((p) => (p.includes(':') ? full : name).startsWith(p));
      if (!used) unused.push({ ns, key });
    }
  }
  return unused;
};

// ─── The command ──────────────────────────────────────────────────────────────

const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

const listSources = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  const stat = fs.statSync(dir);
  if (stat.isFile()) return SOURCE_EXT.test(dir) ? [...out, dir] : out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'locales') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listSources(full, out);
    else if (SOURCE_EXT.test(entry.name)) out.push(full);
  }
  return out;
};

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** Runs every check on the repo whose shared/ folder holds this file; returns the problem lines. */
export const checkRepo = (frontendDir) => {
  const i18nDir = path.join(frontendDir, 'shared/i18n');
  const localesDir = path.join(i18nDir, 'locales');
  const lines = [];

  const languagesSource = fs.readFileSync(path.join(i18nDir, 'languages.ts'), 'utf8');
  const listed = [
    ...languagesSource.slice(0, languagesSource.indexOf('] as const')).matchAll(/code:\s*'([\w-]+)'/g),
  ].map((m) => m[1]);
  const resourcesSource = fs.readFileSync(path.join(i18nDir, 'resources.ts'), 'utf8');
  const namespaces = [...(/NAMESPACES = \[([^\]]*)\]/.exec(resourcesSource)?.[1] ?? '').matchAll(/'(\w+)'/g)].map(
    (m) => m[1],
  );
  const folders = fs.readdirSync(localesDir).filter((f) => fs.statSync(path.join(localesDir, f)).isDirectory());

  for (const lang of listed) {
    if (!folders.includes(lang)) lines.push(`${lang}: in languages.ts but has no locales/${lang} folder`);
    if (!new RegExp(`^\\s*${lang}:`, 'm').test(resourcesSource)) lines.push(`${lang}: not in resources.ts`);
  }
  for (const lang of folders) {
    if (!listed.includes(lang)) lines.push(`locales/${lang}: not in languages.ts`);
    for (const file of fs.readdirSync(path.join(localesDir, lang))) {
      if (!namespaces.includes(file.replace(/\.json$/, ''))) {
        lines.push(`${lang}/${file}: not a namespace in resources.ts`);
      }
    }
  }

  const load = (lang) =>
    Object.fromEntries(
      namespaces
        .filter((ns) => fs.existsSync(path.join(localesDir, lang, `${ns}.json`)))
        .map((ns) => [ns, readJson(path.join(localesDir, lang, `${ns}.json`))]),
    );
  const en = load('en');
  const problems = checkEnglish(en);
  for (const lang of folders.filter((f) => f !== 'en')) {
    const categories = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
    problems.push(...checkLanguage(lang, en, load(lang), categories));
  }
  for (const p of problems) lines.push(`${p.lang}/${p.ns}.json ${p.key}: ${p.problem}`);

  const strings = { literals: new Set(), heads: new Set() };
  const sources = [
    path.join(frontendDir, 'desktop/src'),
    path.join(frontendDir, 'mobile/src'),
    path.join(frontendDir, 'mobile/App.tsx'),
    path.join(frontendDir, 'mobile/index.js'),
    path.join(frontendDir, 'shared'),
  ].flatMap((dir) => listSources(dir));
  for (const file of sources) collectStrings(fs.readFileSync(file, 'utf8'), strings);
  for (const { ns, key } of findUnusedKeys(en, strings)) {
    lines.push(`en/${ns}.json ${key}: not used by either app (remove it from every language)`);
  }

  return { lines, languages: folders.length, namespaces: namespaces.length, keys: Object.keys(flatten(en)).length };
};

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const result = checkRepo(frontendDir);
  const { languages, namespaces, keys } = result;
  // `node check-keys.mjs es` or `node check-keys.mjs es/library` shows only that language's
  // (or that file's) problems, for whoever is translating it.
  const only = process.argv.slice(2);
  const lines = only.length
    ? result.lines.filter((line) =>
        only.some((o) =>
          o.includes('/') ? line.startsWith(`${o}.json `) : new RegExp(`^(locales/)?${o}[/:]`).test(line),
        ),
      )
    : result.lines;
  if (lines.length) {
    console.error(`i18n catalogs: ${lines.length} problem${lines.length === 1 ? '' : 's'}`);
    for (const line of lines) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log(
    only.length
      ? `i18n catalogs OK for ${only.join(', ')}.`
      : `i18n catalogs OK: ${languages} languages, ${namespaces} namespaces, ${keys} English keys.`,
  );
}
