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

describe('Step 2m tokens', () => {
  it('WEB-P2-036 hard-coded colours and tiny text sizes use defined tokens, applied at their sites', () => {
    const files = new Map<string, string>();
    const read = (rel: string) => {
      if (!files.has(rel)) files.set(rel, readFileSync(join(rootDir, rel), 'utf-8'));
      return files.get(rel)!;
    };
    // s0 token: #060607 lives only in its @theme definition (the legacy --s0 points at it); the
    // bars/dot use bg-s0 / ring-s0 (with opacity kept).
    expect(css.match(/#060607/gi)).toHaveLength(1);
    expect(read('components/layout/MobileTabBar.tsx')).toContain('bg-s0/95');
    expect(read('components/layout/TabletTopbar.tsx')).toContain('bg-s0/90');
    expect(read('components/layout/UpdateNotice.tsx')).toContain('ring-s0');
    // Blob + liked-tile colours: same values, defined once beside the other colour tokens.
    for (const [token, hex] of [
      ['--color-blob-blue', '#2a5aa8'],
      ['--color-blob-green', '#0f7a5e'],
      ['--color-blob-amber', '#a86b25'],
      ['--color-blob-purple', '#6b3fa0'],
      ['--color-liked-a', '#4a3b89'],
      ['--color-liked-b', '#1e123f'],
    ] as const) {
      expect(css).toContain(`${token}: ${hex}`);
    }
    expect(read('screens/NowPlaying.tsx')).toContain('bg-blob-blue');
    expect(read('screens/NowPlaying.tsx')).toContain('bg-blob-amber');
    expect(read('screens/NowPlaying.tsx')).toContain('bg-blob-green');
    expect(read('screens/NowPlaying.tsx')).toContain('bg-blob-purple');
    expect(read('screens/Lyrics.tsx')).toContain('bg-blob-blue');
    expect(read('screens/Lyrics.tsx')).toContain('bg-blob-purple');
    expect(read('screens/Playlists.tsx')).toContain('from-liked-a to-liked-b');
    // Tiny text: one defined utility each, at every former arbitrary site.
    expect(css).toMatch(/@utility text-micro \{\s*font-size: 10px;/);
    expect(css).toMatch(/@utility text-nano \{\s*font-size: 9px;/);
    expect(read('components/layout/MobileTabBar.tsx')).toContain('text-micro');
    expect(read('components/spatial/Soundstage.tsx').match(/text-nano/g)).toHaveLength(4);
    for (const file of allTsx(rootDir)) {
      const code = readFileSync(file, 'utf-8');
      expect(code, file).not.toMatch(/text-\[(?:10|9)px\]/);
      expect(code, file).not.toMatch(/#060607/i);
    }
  });
});

describe('press and hover feel', () => {
  it('WEB-P2-025 every tappable class has a short transition, a token press and a hover state', () => {
    const sonareCss = readFileSync(join(rootDir, 'sonare.css'), 'utf-8');
    const feel = sonareCss.indexOf('press + hover feel');
    expect(feel).toBeGreaterThan(-1);
    // Outside any layer, like WEB-PL-003's rules, so they beat Tailwind's layered utilities.
    expect(sonareCss.lastIndexOf('@layer', feel)).toBe(-1);
    for (const cls of ['.tile', '.acard', '.sitem', '.ib', '.chip', '.btn']) {
      expect(sonareCss).toContain(`${cls},`);
      expect(sonareCss).toContain(`${cls}:active`);
    }
    expect(sonareCss).toContain('.mi:active');
    expect(sonareCss).toMatch(/transform 120ms ease-out/);
    expect(sonareCss).toMatch(/\.tile:active[\s\S]*?transform: scale\(0\.97\)/);
    expect(sonareCss).toMatch(/\.tile:hover \{\s*background-color: var\(--color-s3\)/);
    expect(sonareCss).toMatch(/\.acard:hover \{\s*background-color: var\(--color-s2\)/);
    // Reduced motion: styles.css already zeroes every transition duration (WEB-P2-012).
    const stylesCss = readFileSync(join(rootDir, 'styles.css'), 'utf-8');
    expect(stylesCss).toContain('@media (prefers-reduced-motion: reduce)');
  });
});
