import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const rootDir = join(__dirname, '..', '..', 'src');

const css = readFileSync(join(rootDir, 'styles.css'), 'utf-8');

// Size utilities defined in src/styles.css.
const DEFINED = new Set([...css.matchAll(/@utility\s+(text-[A-Za-z0-9-]+)/g)].map((m) => m[1]));

// Colour classes derived from --color-* variables plus standard CSS colour
// keywords (black, white, transparent, currentColor) which have no --color var.
const COLOUR_KEYWORDS = new Set(['black', 'white', 'transparent', 'currentColor']);
const COLOURS = new Set([...css.matchAll(/--color-([A-Za-z0-9-]+)/g)].map((m) => m[1]));

// Tailwind text built-ins (not custom utilities).
const BUILT_INS = new Set([
  'text-left',
  'text-center',
  'text-right',
  'text-justify',
  'text-start',
  'text-end',
  'text-inherit',
  'text-initial',
  'text-revert',
  'text-unset',
]);

const allTsx = (dir: string): string[] => {
  let out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(allTsx(full));
    else if (entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
};

// Extract text-* class names from source, keeping base name before optional /NN opacity.
const extractTextClasses = (code: string): string[] => {
  const found: string[] = [];
  for (const match of code.matchAll(/\btext-[^\s"'`{}]+/g)) {
    let cls = match[0].replace(/^text-/, '');
    if (cls.startsWith('[')) continue; // arbitrary value like text-[14px]
    cls = cls.replace(/\/\d+$/, ''); // strip /NN opacity suffix
    found.push(cls);
  }
  return found;
};

// The checker: returns offending `text-<name>` occurrences.
const checkTextClasses = (file: string, code: string): string[] => {
  const bad: string[] = [];
  for (const cls of extractTextClasses(code)) {
    if (DEFINED.has(`text-${cls}`)) continue;
    if (COLOURS.has(cls) || COLOUR_KEYWORDS.has(cls)) continue;
    if (BUILT_INS.has(`text-${cls}`)) continue;
    bad.push(`${file}: text-${cls}`);
  }
  return bad;
};

describe('text utility guard', () => {
  it('WEB-PL-001 every text-<name> class in src is a defined @utility, colour class or built-in', () => {
    const bad: string[] = [];
    for (const file of allTsx(rootDir)) {
      bad.push(...checkTextClasses(file, readFileSync(file, 'utf-8')));
    }
    expect(bad).toEqual([]);
  });

  it('WEB-PL-002 guard catches a fake text-<name> utility', () => {
    const sample = `<span className="text-heading-q text-t1">oops</span>`;
    const bad = checkTextClasses('src/screens/Fake.tsx', sample);
    expect(bad).toEqual(['src/screens/Fake.tsx: text-heading-q']);
  });
});

describe('hover-only controls', () => {
  it('WEB-PL-003 hover-reveal shows on touch screens and under keyboard focus, outside any layer', () => {
    // Unlayered rules beat Tailwind's layered opacity utilities, including the @[480px] ones.
    expect(css).toMatch(/@media \(hover: none\) \{\s*\.hover-reveal \{\s*opacity: 1;/);
    expect(css).toMatch(/\.group:focus-within \.hover-reveal \{\s*opacity: 1;/);
    const reveal = css.indexOf('.group:focus-within .hover-reveal');
    expect(css.lastIndexOf('@layer', reveal)).toBe(-1);
    const uses = (file: string) => readFileSync(join(rootDir, file), 'utf-8').split('hover-reveal').length - 1;
    expect(uses('components/music/SongRow.tsx')).toBe(3); // heart, more, remove from playlist
    expect(uses('components/ui/Card.tsx')).toBe(2); // play, more
  });
});
