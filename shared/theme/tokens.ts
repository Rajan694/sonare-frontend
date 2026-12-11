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

/** Catppuccin Mocha: the community palette's darkest flavour, teal online and peach offline. */
const mocha: ThemeTokens = {
  id: 'mocha',
  scheme: 'dark',
  colors: {
    bg: '#11111b',
    s0: '#181825',
    s1: '#1e1e2e',
    s2: '#232334',
    s3: '#313244',
    s4: '#45475a',
    ln: '#262637',
    ln2: '#313244',
    ln3: '#45475a',
    t1: '#cdd6f4',
    t2: '#bac2de',
    t3: '#a6adc8',
    t4: '#6c7086',
    tinv: '#11111b',
    acc: '#94e2d5',
    acc2: '#a9eae0',
    acc3: '#7cc9bc',
    accbg: 'rgba(148, 226, 213, 0.12)',
    accbg2: 'rgba(148, 226, 213, 0.26)',
    accink: '#11111b',
    gold: '#fab387',
    gold2: '#fbc19d',
    goldbg: 'rgba(250, 179, 135, 0.12)',
    goldbg2: 'rgba(250, 179, 135, 0.26)',
    goldink: '#11111b',
    red: '#f38ba8',
    blue: '#89b4fa',
    scrim: 'rgba(17, 17, 27, 0.65)',
    'blob-blue': '#3d5a9a',
    'blob-green': '#2f6f66',
    'blob-amber': '#8f5d3c',
    'blob-purple': '#6e4f9e',
    'liked-a': '#6c5a9c',
    'liked-b': '#1e1e2e',
  },
  radius: { xs: 4, sm: 8, md: 12, lg: 14, xl: 18, '2xl': 24, '3xl': 36, art: 10 },
  shadow: {
    e1: '0 1px 2px rgba(0, 0, 0, 0.35), 0 0 1px rgba(0, 0, 0, 0.2)',
    e2: '0 4px 12px -2px rgba(0, 0, 0, 0.45), 0 1px 2px rgba(0, 0, 0, 0.25)',
    e3: '0 12px 32px -6px rgba(0, 0, 0, 0.55), 0 2px 6px rgba(0, 0, 0, 0.3)',
    e4: '0 24px 64px -12px rgba(0, 0, 0, 0.65), 0 4px 12px rgba(0, 0, 0, 0.35)',
    eplayer: '0 -8px 32px -8px rgba(0, 0, 0, 0.6)',
    glow: '0 4px 20px -4px rgba(148, 226, 213, 0.35)',
    'glow-s': '0 6px 28px -2px rgba(148, 226, 213, 0.5)',
    'glow-g': '0 4px 20px -4px rgba(250, 179, 135, 0.35)',
  },
  fontDisplay: null,
  ambient: 0.45,
};

/** Synthwave Neon: night-purple surfaces, cyan online, sunset orange offline, magenta glow. */
const synth: ThemeTokens = {
  id: 'synth',
  scheme: 'dark',
  colors: {
    bg: '#0c0220',
    s0: '#11042b',
    s1: '#160736',
    s2: '#1c0b42',
    s3: '#261252',
    s4: '#311a63',
    ln: '#2a1556',
    ln2: '#3d2179',
    ln3: '#57319f',
    t1: '#fbf6ff',
    t2: '#d3c2f2',
    t3: '#b19fdc',
    t4: '#7a63ad',
    tinv: '#0c0220',
    acc: '#2de2e6',
    acc2: '#6ff0f2',
    acc3: '#1fbcc0',
    accbg: 'rgba(45, 226, 230, 0.12)',
    accbg2: 'rgba(45, 226, 230, 0.32)',
    accink: '#05121a',
    gold: '#ff9a3c',
    gold2: '#ffb066',
    goldbg: 'rgba(255, 154, 60, 0.12)',
    goldbg2: 'rgba(255, 154, 60, 0.32)',
    goldink: '#1a0800',
    red: '#ff4d6d',
    blue: '#6f8cff',
    scrim: 'rgba(12, 2, 32, 0.7)',
    'blob-blue': '#3b2aa0',
    'blob-green': '#0f6f80',
    'blob-amber': '#b0482a',
    'blob-purple': '#a01f8f',
    'liked-a': '#a3207f',
    'liked-b': '#2a0a4a',
  },
  radius: { xs: 2, sm: 4, md: 6, lg: 8, xl: 10, '2xl': 14, '3xl': 20, art: 4 },
  shadow: {
    e1: '0 1px 2px rgba(0, 0, 0, 0.5)',
    e2: '0 0 28px -14px rgba(255, 60, 172, 0.7)',
    e3: '0 0 36px -12px rgba(255, 60, 172, 0.6), 0 8px 24px -8px rgba(0, 0, 0, 0.6)',
    e4: '0 0 0 1px rgba(255, 60, 172, 0.55), 0 0 70px -10px rgba(255, 60, 172, 0.6)',
    eplayer: '0 -1px 0 rgba(255, 60, 172, 0.45), 0 -12px 40px -16px rgba(255, 60, 172, 0.5)',
    glow: '0 0 26px -2px rgba(45, 226, 230, 0.65)',
    'glow-s': '0 0 0 1px #2de2e6, 0 0 26px -2px rgba(45, 226, 230, 0.65)',
    'glow-g': '0 0 26px -2px rgba(255, 154, 60, 0.6)',
  },
  fontDisplay: 'Chakra Petch',
  ambient: 0.9,
};

/**
 * Glass: frosted, see-through surfaces over a soft colour wallpaper. Surfaces and lines are
 * white at low alpha, so they tint whatever sits behind them; the bars blur it (desktop
 * backdrop-filter; mobile draws a tinted bar instead where blur is unavailable).
 */
const glass: ThemeTokens = {
  id: 'glass',
  scheme: 'dark',
  colors: {
    bg: '#0a0c18',
    s0: 'rgba(255, 255, 255, 0.04)',
    s1: 'rgba(255, 255, 255, 0.06)',
    s2: 'rgba(255, 255, 255, 0.09)',
    s3: 'rgba(255, 255, 255, 0.13)',
    s4: 'rgba(255, 255, 255, 0.18)',
    ln: 'rgba(255, 255, 255, 0.10)',
    ln2: 'rgba(255, 255, 255, 0.17)',
    ln3: 'rgba(255, 255, 255, 0.28)',
    t1: '#ffffff',
    t2: 'rgba(240, 243, 255, 0.82)',
    t3: 'rgba(240, 243, 255, 0.68)',
    t4: 'rgba(240, 243, 255, 0.40)',
    tinv: '#0a0c18',
    acc: '#5ef0b4',
    acc2: '#86f5c8',
    acc3: '#3fd69a',
    accbg: 'rgba(94, 240, 180, 0.16)',
    accbg2: 'rgba(94, 240, 180, 0.32)',
    accink: '#03140c',
    gold: '#ffc46b',
    gold2: '#ffd492',
    goldbg: 'rgba(255, 196, 107, 0.16)',
    goldbg2: 'rgba(255, 196, 107, 0.32)',
    goldink: '#1a1000',
    red: '#ff6b7a',
    blue: '#7ab8ff',
    scrim: 'rgba(5, 6, 14, 0.55)',
    'blob-blue': '#3a63c4',
    'blob-green': '#1f9a78',
    'blob-amber': '#c48a3a',
    'blob-purple': '#8a54c8',
    'liked-a': '#6a5ad0',
    'liked-b': '#251a5a',
  },
  radius: { xs: 6, sm: 10, md: 14, lg: 20, xl: 24, '2xl': 32, '3xl': 44, art: 12 },
  shadow: {
    e1: 'inset 0 1px 0 rgba(255, 255, 255, 0.24), inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
    e2: '0 10px 30px -12px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
    e3: '0 16px 40px -12px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
    e4: '0 24px 64px -12px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
    eplayer: '0 16px 40px -12px rgba(0, 0, 0, 0.5)',
    glow: '0 4px 20px -4px rgba(94, 240, 180, 0.5)',
    'glow-s': '0 6px 28px -2px rgba(94, 240, 180, 0.6)',
    'glow-g': '0 4px 20px -4px rgba(255, 196, 107, 0.45)',
  },
  fontDisplay: null,
  ambient: 0.95,
};

/**
 * Adaptive: Sonare Dark's accents on surfaces tinted by the playing cover. These are the
 * resting values (no track, or a cover without colour); adaptiveColors() makes the tinted set.
 */
const adaptive: ThemeTokens = {
  ...dark,
  id: 'adaptive',
  colors: { ...dark.colors },
  ambient: 0.95,
};

/**
 * Adaptive's surfaces for a cover hue (0-360): every surface, line and secondary text is
 * that hue at low lightness, so the whole app takes on the cover's colour. Accents stay.
 */
export const adaptiveColors = (hue: number): ThemeColors => {
  const h = Math.round(((hue % 360) + 360) % 360);
  const hsl = (s: number, l: number) => `hsl(${h}, ${s}%, ${l}%)`;
  return {
    ...dark.colors,
    bg: hsl(42, 5),
    s0: hsl(36, 7),
    s1: hsl(32, 9),
    s2: hsl(30, 11.5),
    s3: hsl(28, 15),
    s4: hsl(26, 19),
    ln: hsl(26, 14),
    ln2: hsl(24, 20),
    ln3: hsl(22, 28),
    t2: hsl(16, 76),
    t3: hsl(12, 64),
    t4: hsl(14, 42),
  };
};

export const THEMES: Record<ThemeId, ThemeTokens> = { dark, vinyl, mocha, synth, glass, adaptive };

/** The tokens for an id; anything unknown (an id from a newer build, junk) gets the default. */
export const themeTokens = (id: unknown): ThemeTokens => THEMES[isThemeId(id) ? id : DEFAULT_THEME];

/** What a heading face falls back to while it loads (or for scripts it lacks). */
const DISPLAY_FALLBACK: Record<string, string> = {
  Fraunces: 'Georgia, serif',
  'Chakra Petch': 'var(--font-sans)',
};

/** CSS custom properties for a theme, named the way Tailwind's @theme names them. */
export const themeCssVars = (t: ThemeTokens): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(t.colors)) out[`--color-${k}`] = v;
  for (const [k, v] of Object.entries(t.radius)) out[`--radius-${k}`] = `${v}px`;
  for (const [k, v] of Object.entries(t.shadow)) out[`--shadow-${k}`] = v;
  out['--font-display'] = t.fontDisplay
    ? `'${t.fontDisplay}', ${DISPLAY_FALLBACK[t.fontDisplay] ?? 'serif'}`
    : 'var(--font-sans)';
  out['--ambient'] = String(t.ambient);
  return out;
};
