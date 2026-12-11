/**
 * Every value a theme can change, per theme. The single source of truth for both apps:
 * desktop writes them as CSS variables (--color-<name>, --radius-<name>, --shadow-<name>),
 * mobile hands them to NativeWind's vars() and to useThemeColors() for icon/SVG props.
 *
 * Colour names match the Tailwind utilities both apps already use (bg-s2, text-t1, bg-acc…),
 * so a theme re-skins those classes without renaming them.
 *
 * Accent rule: `acc*` is the ONLINE family (streaming), `gold*` the OFFLINE family (songs on
 * this device). Only player and source UI switch between them; tabs, links and chips stay on
 * `acc`. `accink` / `goldink` are the text/icon colour drawn ON a filled accent.
 */

import { DEFAULT_THEME, isThemeId, type ThemeId } from './ids';

export interface ThemeColors {
  bg: string;
  s0: string;
  s1: string;
  s2: string;
  s3: string;
  s4: string;
  ln: string;
  ln2: string;
  ln3: string;
  t1: string;
  t2: string;
  t3: string;
  t4: string;
  /** Text on a t1-coloured fill (e.g. a white pill on dark). */
  tinv: string;
  acc: string;
  acc2: string;
  acc3: string;
  accbg: string;
  accbg2: string;
  accink: string;
  gold: string;
  gold2: string;
  goldbg: string;
  goldbg2: string;
  goldink: string;
  red: string;
  blue: string;
  /** Dims content behind sheets and dialogs. */
  scrim: string;
  'blob-blue': string;
  'blob-green': string;
  'blob-amber': string;
  'blob-purple': string;
  'liked-a': string;
  'liked-b': string;
}

export interface ThemeRadii {
  xs: number;
  sm: number;
  md: number;
  lg: number;
  xl: number;
  '2xl': number;
  '3xl': number;
  /** Album art corners. */
  art: number;
}

export interface ThemeShadows {
  e1: string;
  e2: string;
  e3: string;
  e4: string;
  eplayer: string;
  glow: string;
  'glow-s': string;
  'glow-g': string;
}

export interface ThemeTokens {
  id: ThemeId;
  /** Light or dark surfaces: drives color-scheme, the status bar and the theme-color meta. */
  scheme: 'dark' | 'light';
  colors: ThemeColors;
  radius: ThemeRadii;
  shadow: ThemeShadows;
  /** Heading face; null = the body face (Geist). */
  fontDisplay: string | null;
  /** Opacity of the ambient cover glow on Now Playing / Lyrics (0-1). */
  ambient: number;
}

const dark: ThemeTokens = {
  id: 'dark',
  scheme: 'dark',
  colors: {
    bg: '#000000',
    s0: '#060607',
    s1: '#0b0b0d',
    s2: '#111114',
    s3: '#17171b',
    s4: '#1e1e23',
    ln: '#1a1a1f',
    ln2: '#26262c',
    ln3: '#33333b',
    t1: '#ffffff',
    t2: '#9a9aa8',
    t3: '#7e7e8c',
    t4: '#5a5a66',
    tinv: '#000000',
    acc: '#00e28a',
    acc2: '#1fe795',
    acc3: '#00c074',
    accbg: 'rgba(0, 226, 138, 0.12)',
    accbg2: 'rgba(0, 226, 138, 0.2)',
    accink: '#000000',
    gold: '#ffc24d',
    gold2: '#ffcf70',
    goldbg: 'rgba(255, 194, 77, 0.12)',
    goldbg2: 'rgba(255, 194, 77, 0.22)',
    goldink: '#000000',
    red: '#ff4d5e',
    blue: '#4da3ff',
    scrim: 'rgba(0, 0, 0, 0.6)',
    'blob-blue': '#2a5aa8',
    'blob-green': '#0f7a5e',
    'blob-amber': '#a86b25',
    'blob-purple': '#6b3fa0',
    'liked-a': '#4a3b89',
    'liked-b': '#1e123f',
  },
  radius: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, '2xl': 28, '3xl': 40, art: 12 },
  shadow: {
    e1: '0 1px 2px rgba(0, 0, 0, 0.4), 0 0 1px rgba(0, 0, 0, 0.24)',
    e2: '0 4px 12px -2px rgba(0, 0, 0, 0.5), 0 1px 2px rgba(0, 0, 0, 0.3)',
    e3: '0 12px 32px -6px rgba(0, 0, 0, 0.6), 0 2px 6px rgba(0, 0, 0, 0.35)',
    e4: '0 24px 64px -12px rgba(0, 0, 0, 0.7), 0 4px 12px rgba(0, 0, 0, 0.4)',
    eplayer: '0 -8px 32px -8px rgba(0, 0, 0, 0.75)',
    glow: '0 4px 20px -4px rgba(0, 226, 138, 0.35)',
    'glow-s': '0 6px 28px -2px rgba(0, 226, 138, 0.55)',
    'glow-g': '0 4px 20px -4px rgba(255, 194, 77, 0.32)',
  },
  fontDisplay: null,
  ambient: 1,
};

/** Retro Vinyl: cream paper, espresso ink, Fraunces headings. The first light theme. */
const vinyl: ThemeTokens = {
  id: 'vinyl',
  scheme: 'light',
  colors: {
    bg: '#f1e6d2',
    s0: '#e8dac0',
    s1: '#f7efe0',
    s2: '#fbf6ec',
    s3: '#e9dcc3',
    s4: '#dfcdae',
    ln: '#dccab0',
    ln2: '#cdb795',
    ln3: '#b99f78',
    t1: '#2a1c12',
    t2: '#584231',
    t3: '#6b5240',
    t4: '#9c8268',
    tinv: '#fbf6ec',
    acc: '#1d6b66',
    acc2: '#237c76',
    acc3: '#17544f',
    accbg: 'rgba(29, 107, 102, 0.10)',
    accbg2: 'rgba(29, 107, 102, 0.24)',
    accink: '#fff8ec',
    gold: '#a8441a',
    gold2: '#bd4f1f',
    goldbg: 'rgba(168, 68, 26, 0.10)',
    goldbg2: 'rgba(168, 68, 26, 0.24)',
    goldink: '#fff8ec',
    red: '#b3261e',
    blue: '#2b5f9e',
    scrim: 'rgba(42, 28, 18, 0.45)',
    'blob-blue': '#7d9ccf',
    'blob-green': '#6fa894',
    'blob-amber': '#d1a067',
    'blob-purple': '#a98bc4',
    'liked-a': '#8a5a3c',
    'liked-b': '#4a2e1c',
  },
  radius: { xs: 3, sm: 6, md: 8, lg: 12, xl: 14, '2xl': 18, '3xl': 28, art: 4 },
  shadow: {
    e1: '0 1px 2px rgba(70, 40, 15, 0.14), 0 0 1px rgba(70, 40, 15, 0.12)',
    e2: '0 2px 8px -3px rgba(70, 40, 15, 0.22)',
    e3: '0 10px 24px -8px rgba(70, 40, 15, 0.3), 0 2px 6px rgba(70, 40, 15, 0.12)',
    e4: '0 20px 40px -16px rgba(70, 40, 15, 0.5), 0 4px 12px rgba(70, 40, 15, 0.16)',
    eplayer: '0 -6px 24px -12px rgba(70, 40, 15, 0.35)',
    glow: '0 4px 16px -6px rgba(29, 107, 102, 0.3)',
    'glow-s': '0 6px 22px -6px rgba(29, 107, 102, 0.4)',
    'glow-g': '0 4px 16px -6px rgba(168, 68, 26, 0.3)',
  },
  fontDisplay: 'Fraunces',
  ambient: 0.4,
};

export const THEMES: Record<ThemeId, ThemeTokens> = { dark, vinyl };

/** The tokens for an id; anything unknown (an id from a newer build, junk) gets the default. */
export const themeTokens = (id: unknown): ThemeTokens => THEMES[isThemeId(id) ? id : DEFAULT_THEME];

/** CSS custom properties for a theme, named the way Tailwind's @theme names them. */
export const themeCssVars = (t: ThemeTokens): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(t.colors)) out[`--color-${k}`] = v;
  for (const [k, v] of Object.entries(t.radius)) out[`--radius-${k}`] = `${v}px`;
  for (const [k, v] of Object.entries(t.shadow)) out[`--shadow-${k}`] = v;
  out['--font-display'] = t.fontDisplay ? `'${t.fontDisplay}', Georgia, serif` : 'var(--font-sans)';
  out['--ambient'] = String(t.ambient);
  return out;
};
