/**
 * Style snapshots: the computed CSS of every element (and its ::before/::after), plus what changes
 * under forced :hover / :active / :focus-visible, for each page × theme × viewport, and a screenshot.
 * A styling refactor that must not change the look is checked by capturing before and after and
 * diffing the two with scripts/style-snapshot-diff.mjs.
 *
 *   STYLE_SNAPSHOT=baseline npm run test:e2e -- style-snapshot
 *   node scripts/style-snapshot-diff.mjs baseline phase1
 *
 * Skipped unless STYLE_SNAPSHOT is set. Output: ~/sonare-style-snapshots/<label>/ (not /tmp: it is
 * a small tmpfs). Images and every Piped/YouTube request are blocked, so covers fall back to their
 * gradients and the content doesn't depend on the network.
 */
import { chromium, test, type Browser, type BrowserContext, type CDPSession, type Page } from '@playwright/test';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const LABEL = process.env.STYLE_SNAPSHOT;
const ONLY = process.env.STYLE_SNAPSHOT_ONLY; // optional substring filter on state keys
const OUT = path.join(os.homedir(), 'sonare-style-snapshots', LABEL ?? '_');
const API = 'http://127.0.0.1:3099/api/v1';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(__dirname, '../../../sonare-backend');

const THEMES = ['dark', 'glass', 'adaptive', 'vinyl', 'brutal'] as const;
type Theme = (typeof THEMES)[number];

interface Viewport {
  name: string;
  width: number;
  height: number;
  touch: boolean;
}
const VIEWPORTS: Viewport[] = [
  { name: '390x844', width: 390, height: 844, touch: true },
  { name: '820x1180', width: 820, height: 1180, touch: false },
  { name: '1440x900', width: 1440, height: 900, touch: false },
];

// What is recorded per element. Layout, box, colour, type, effects, motion.
const PROPS = [
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'float',
  'box-sizing',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'aspect-ratio',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'order',
  'justify-content',
  'align-items',
  'align-self',
  'align-content',
  'justify-items',
  'justify-self',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-column',
  'grid-row',
  'grid-auto-flow',
  'overflow-x',
  'overflow-y',
  'visibility',
  'opacity',
  'pointer-events',
  'cursor',
  'user-select',
  'color',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'background-clip',
  'background-attachment',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'outline-width',
  'outline-style',
  'outline-color',
  'outline-offset',
  'box-shadow',
  'text-shadow',
  'filter',
  'backdrop-filter',
  '-webkit-backdrop-filter',
  'mix-blend-mode',
  'isolation',
  'transform',
  'transform-origin',
  'translate',
  'scale',
  'rotate',
  'clip-path',
  'mask-image',
  '-webkit-mask-image',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant-numeric',
  'line-height',
  'letter-spacing',
  'text-transform',
  'text-align',
  'text-decoration-line',
  'text-decoration-color',
  'text-overflow',
  'white-space',
  'word-break',
  'overflow-wrap',
  '-webkit-line-clamp',
  'vertical-align',
  'font-feature-settings',
  'list-style-type',
  'object-fit',
  'object-position',
  'fill',
  'stroke',
  'stroke-width',
  'transition-property',
  'transition-duration',
  'transition-timing-function',
  'transition-delay',
  'animation-name',
  'animation-duration',
  'animation-timing-function',
  'animation-iteration-count',
  'animation-direction',
  'animation-delay',
  'will-change',
  'content',
  'caret-color',
  'accent-color',
  'scrollbar-width',
  'scrollbar-color',
  'touch-action',
  '-webkit-tap-highlight-color',
  'inset-inline-start',
  'container-type',
  'contain',
];

// ---------- seeding ----------

const env = (): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(path.join(BACKEND, '.env.test'), 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
};

const sql = (query: string) => {
  const r = spawnSync('psql', [env().DATABASE_URL, '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', query], {
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
  return r.stdout.trim();
};

const call = async (method: string, url: string, token?: string, body?: unknown) => {
  const res = await fetch(API + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
};

/** Like call(), but a non-2xx answer fails the run with the body. */
const must = async (method: string, url: string, token?: string, body?: unknown) => {
  const r = await call(method, url, token, body);
  if (r.status < 200 || r.status > 299) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(r.json)}`);
  return r;
};

const PASSWORD = 'snapshot-pass-123';
const userEmail = (theme: Theme) => `style-${theme}@sonare.test`;
const ADMIN_EMAIL = 'style-admin@sonare.test';

const SONGS = [
  ['dQw4w9WgXcQ', 'Midnight Static', 'Hollow Avenue', 'Neon Rooms', 214000],
  ['kJQP7kiw5Fk', 'Glass Harbour', 'Mara Lind', 'Tidal Hours', 187000],
  ['9bZkp7q19f0', 'Slow Orbit', 'The Quiet Wires', 'Low Satellites', 251000],
  ['JGwWNGJdvx8', 'Paper Suns', 'Ivo Calder', 'Paper Suns', 199000],
  ['OPf0YbXqDm0', 'Copper Field', 'Hollow Avenue', 'Neon Rooms', 233000],
  ['fJ9rUzIMcZQ', 'Velvet Signal', 'Nadia Rowe', 'Afterlight', 176000],
  ['hT_nvWreIhg', 'Northbound', 'The Quiet Wires', 'Low Satellites', 268000],
  ['YQHsXMglC9A', 'Lanterns Out', 'Mara Lind', 'Tidal Hours', 205000],
] as const;

const meta = (s: (typeof SONGS)[number]) => ({
  title: s[1],
  artist: s[2],
  artistId: '',
  album: s[3],
  durationMs: s[4],
});

const track = (s: (typeof SONGS)[number]) => ({
  id: `yt:${s[0]}`,
  title: s[1],
  artistId: '',
  artist: s[2],
  albumId: null,
  album: s[3],
  durationMs: s[4],
  source: 'server',
  playCount: 3,
  favourite: true,
  addedAt: Date.UTC(2026, 10, 1),
});

const seedUser = async (theme: Theme) => {
  const email = userEmail(theme);
  let r = await call('POST', '/auth/login', undefined, { email, password: PASSWORD });
  if (r.status !== 200) {
    r = await call('POST', '/auth/register', undefined, { email, password: PASSWORD, displayName: 'Ada Snapshot' });
    if (r.status !== 201) throw new Error(`register ${email}: ${r.status} ${JSON.stringify(r.json)}`);
  }
  const token = r.json.accessToken as string;
  sql(`update users set email_verified_at = coalesce(email_verified_at, '2026-11-01') where email = '${email}'`);
  await must('PUT', '/me/settings', token, { theme });
  // Playlists: exactly two, the same each run.
  const lists = await must('GET', '/me/playlists', token);
  for (const p of lists.json.items) await must('DELETE', `/me/playlists/${p.id}`, token);
  for (const [name, songs] of [
    ['Late Drive', SONGS.slice(0, 6)],
    ['Sunday Slow', SONGS.slice(3, 8)],
  ] as const) {
    const p = await must('POST', '/me/playlists', token, { name, kind: 'online' });
    const metas = Object.fromEntries(songs.map((s) => [`yt:${s[0]}`, meta(s)]));
    await must('POST', `/me/playlists/${p.json.id}/tracks`, token, { trackIds: Object.keys(metas), metas });
  }
  for (const s of SONGS.slice(0, 5)) await must('PUT', `/me/favourites/tracks/yt:${s[0]}`, token, { meta: meta(s) });
  await must('POST', '/me/sync', token, {
    plays: SONGS.map((s, i) => ({
      trackRef: { kind: 'server', id: s[0] },
      at: Date.UTC(2026, 11, 1, 10, i),
      ms: 60000,
      meta: meta(s),
    })),
  });
  return r.json as { accessToken: string; refreshToken: string; user: unknown };
};

const seedAdmin = async () => {
  let r = await call('POST', '/admin/login', undefined, { email: ADMIN_EMAIL, password: PASSWORD });
  if (r.status !== 200) {
    await call('POST', '/auth/register', undefined, {
      email: ADMIN_EMAIL,
      password: PASSWORD,
      displayName: 'Admin',
    });
    sql(`update users set role = 'admin', email_verified_at = '2026-11-01' where email = '${ADMIN_EMAIL}'`);
    r = await call('POST', '/admin/login', undefined, { email: ADMIN_EMAIL, password: PASSWORD });
  }
  return r.json.token as string;
};

// ---------- capture (runs in the page) ----------

const collectInPage = ({ props, forcedRoot }: { props: string[]; forcedRoot: number | null }) => {
  const w = window as unknown as {
    __snap?: { base: Record<string, Record<string, Record<string, string>>>; nodes: Element[] };
  };
  // Settle CSS transitions at their end state; hold every animation at its first frame.
  for (const a of document.getAnimations()) {
    try {
      if (a.constructor.name === 'CSSTransition') a.finish();
      else {
        a.pause();
        a.currentTime = 0;
      }
    } catch {}
  }
  const pathOf = (el: Element): string => {
    const parts: string[] = [];
    let cur: Element | null = el;
    while (cur && cur !== document.body && cur.parentElement) {
      const tag = cur.tagName.toLowerCase();
      let n = 1;
      for (let s = cur.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === cur.tagName) n++;
      parts.unshift(`${tag}:nth-of-type(${n})`);
      cur = cur.parentElement;
    }
    return ['body', ...parts].join('>');
  };
  const read = (el: Element, pseudo?: string) => {
    const cs = getComputedStyle(el, pseudo);
    const o: Record<string, string> = {};
    for (const p of props) {
      const v = cs.getPropertyValue(p);
      if (v !== '') o[p] = v;
    }
    return o;
  };
  const hasPseudo = (el: Element, pseudo: string) => {
    const c = getComputedStyle(el, pseudo).content;
    return c !== 'none' && c !== 'normal' && c !== '';
  };
  const recordable = (el: Element) => !(el.closest('svg') && el.tagName.toLowerCase() !== 'svg');
  const snapOf = (el: Element) => {
    const r: Record<string, Record<string, string>> = { base: read(el) };
    for (const p of ['::before', '::after']) if (hasPseudo(el, p)) r[p] = read(el, p);
    return r;
  };

  if (forcedRoot === null) {
    const base: Record<string, Record<string, Record<string, string>>> = {};
    const all = [document.body, ...Array.from(document.body.querySelectorAll('*'))].filter(recordable);
    for (const el of all) base[pathOf(el)] = snapOf(el);
    const interactive = Array.from(
      document.body.querySelectorAll<HTMLElement>(
        'a[href],button,input,select,textarea,summary,label,[role=button],[role=tab],[role=menuitem],[role=menuitemradio],[role=option],[role=switch],[role=checkbox],[role=radio],[role=slider],[tabindex]',
      ),
    );
    const pointer = all.filter((el) => getComputedStyle(el).cursor === 'pointer');
    const nodes = Array.from(new Set([...interactive, ...pointer]))
      .filter(recordable)
      .slice(0, 600);
    w.__snap = { base, nodes };
    return { base, nodes: nodes.map(pathOf) };
  }

  // A forced pseudo-class is on node `forcedRoot`: what differs from base in its subtree.
  const root = w.__snap!.nodes[forcedRoot];
  const rootPath = pathOf(root);
  const delta: Record<string, Record<string, string>> = {};
  const subtree = [root, ...Array.from(root.querySelectorAll('*'))].filter(recordable);
  for (const el of subtree) {
    const p = pathOf(el);
    const sub = p.slice(rootPath.length);
    const now = snapOf(el);
    const was = w.__snap!.base[p] ?? {};
    for (const where of new Set([...Object.keys(now), ...Object.keys(was)])) {
      const a = was[where] ?? {};
      const b = now[where] ?? {};
      const d: Record<string, string> = {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) d[k] = b[k] ?? '(unset)';
      if (Object.keys(d).length) delta[sub + (where === 'base' ? '' : where)] = d;
    }
  }
  return { delta };
};

const FORCED = [':hover', ':active', ':focus-visible'] as const;

// The page can re-render while the forced states are walked (a background refetch swaps a list's
// nodes), which strands the CDP node ids. Start the whole capture over when that happens.
const capture = async (page: Page, cdp: CDPSession, key: string, meta: Record<string, string>) => {
  if (ONLY && !key.includes(ONLY)) return;
  for (let attempt = 1; ; attempt++) {
    try {
      return await captureOnce(page, cdp, key, meta);
    } catch (e) {
      if (attempt >= 3 || !/Could not find node/.test(String(e))) throw e;
      console.warn(`[${key}] DOM changed during capture, retrying (${attempt})`);
      await page.waitForTimeout(1000);
    }
  }
};

const captureOnce = async (page: Page, cdp: CDPSession, key: string, meta: Record<string, string>) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  const { base, nodes } = (await page.evaluate(collectInPage, { props: PROPS, forcedRoot: null })) as {
    base: Record<string, unknown>;
    nodes: string[];
  };
  await page.screenshot({ path: path.join(OUT, `${key}.png`) });

  // Map each recorded interactive node to a CDP nodeId through a temporary attribute.
  await page.evaluate(() => {
    const w = window as unknown as { __snap: { nodes: Element[] } };
    w.__snap.nodes.forEach((el, i) => el.setAttribute('data-snap-i', String(i)));
  });
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-snap-i]' });
  const ids: number[] = [];
  for (const nodeId of nodeIds) {
    const { attributes } = await cdp.send('DOM.getAttributes', { nodeId });
    const i = attributes.indexOf('data-snap-i');
    ids[Number(attributes[i + 1])] = nodeId;
  }
  await page.evaluate(() =>
    document.querySelectorAll('[data-snap-i]').forEach((el) => el.removeAttribute('data-snap-i')),
  );

  const forced: Record<string, Record<string, unknown>> = {};
  for (const state of FORCED) {
    forced[state] = {};
    for (let i = 0; i < nodes.length; i++) {
      if (!ids[i]) continue;
      await cdp.send('CSS.forcePseudoState', { nodeId: ids[i], forcedPseudoClasses: [state.slice(1)] });
      const { delta } = (await page.evaluate(collectInPage, { props: PROPS, forcedRoot: i })) as {
        delta: Record<string, unknown>;
      };
      await cdp.send('CSS.forcePseudoState', { nodeId: ids[i], forcedPseudoClasses: [] });
      if (Object.keys(delta).length) forced[state][nodes[i]] = delta;
    }
  }
  const json = JSON.stringify({ key, ...meta, elements: base, forced });
  fs.writeFileSync(path.join(OUT, `${key}.json.gz`), zlib.gzipSync(json));
};

// ---------- pages ----------

interface Shot {
  name: string;
  url: string;
  /** Run after the page loads (open an overlay, type…). Return false when it doesn't apply here. */
  act?: (page: Page, vp: Viewport) => Promise<boolean | void>;
  admin?: boolean;
  guest?: boolean;
  /** Pages outside the signed-in app always render dark: one theme is enough. */
  oneTheme?: boolean;
  /** Only at these viewports. */
  only?: string[];
}

const openRowMenu = async (page: Page) => {
  const row = page.getByText('Midnight Static', { exact: true }).first();
  await row.click({ button: 'right' });
  await page.waitForTimeout(400);
};

const SHOTS: Shot[] = [
  { name: 'home', url: '/home' },
  { name: 'search', url: '/search' },
  {
    name: 'search-suggest',
    url: '/search',
    act: async (page) => {
      // Suggestions come from YouTube or Piped, both blocked here: answer for the backend.
      await page.route('**/api/v1/search/suggestions**', (route) =>
        route.fulfill({ json: ['midnight static', 'midnight drive', 'mid tempo mix', 'midsummer'] }),
      );
      const box = page.locator('input[type=search], input[role=combobox], input').first();
      await box.click();
      await box.fill('mid');
      await page.waitForTimeout(800);
    },
  },
  { name: 'library-songs', url: '/library' },
  { name: 'library-albums', url: '/library?view=albums' },
  { name: 'library-artists', url: '/library?view=artists' },
  { name: 'liked', url: '/library?view=favourites' },
  { name: 'playlists', url: '/playlists' },
  { name: 'playlist-detail', url: '/playlist/:first' },
  { name: 'track-menu', url: '/playlist/:first', act: openRowMenu },
  { name: 'now-playing', url: '/now-playing' },
  { name: 'lyrics', url: '/lyrics' },
  { name: 'queue', url: '/queue' },
  { name: 'equalizer', url: '/equalizer' },
  ...['account', 'connection', 'playback', 'audio', 'language', 'appearance', 'about'].map((s) => ({
    name: `settings-${s}`,
    url: `/settings?section=${s}`,
  })),
  {
    name: 'select-open',
    url: '/settings?section=language',
    act: async (page) => {
      const trigger = page.locator('[aria-haspopup=listbox]:visible').first();
      if (!(await trigger.count())) return false;
      // The list closes on any scroll, so bring the trigger into view first and let it settle.
      await trigger.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await trigger.click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'dialog',
    url: '/playlists',
    act: async (page) => {
      const btn = page.getByRole('button', { name: /new playlist/i }).first();
      if (!(await btn.count())) return false;
      await btn.click();
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'queue-panel',
    url: '/home',
    only: ['1440x900'],
    act: async (page) => {
      await page
        .getByRole('button', { name: /^queue$/i })
        .first()
        .click();
      await page.waitForTimeout(500);
    },
  },
  { name: 'mode-switch', url: '/mode-switch' },
  { name: 'landing', url: '/', guest: true, oneTheme: true },
  { name: 'privacy', url: '/privacy', guest: true, oneTheme: true },
  { name: 'signin', url: '/signin', guest: true, oneTheme: true },
  { name: 'admin-login', url: '/admin', guest: true, oneTheme: true },
  { name: 'admin-overview', url: '/admin', admin: true, oneTheme: true },
];

// ---------- the run ----------

const blockNetwork = async (context: BrowserContext) => {
  await context.route('**/*', (route) => {
    const req = route.request();
    const url = req.url();
    if (req.resourceType() === 'image' || req.resourceType() === 'media') return route.abort();
    // Only the local Vite and backend: Piped, YouTube, lyrics and fonts CDNs never load.
    if (!/^(https?:\/\/(127\.0\.0\.1|localhost)[:/]|data:|blob:)/.test(url)) return route.abort();
    // The backend's own stream lookup fails at a varying moment (Piped is unreachable), and the
    // player resets its position when it does. Fail it at once so every shot shows the same state.
    if (/\/api\/v1\/tracks\/[^/]+\/stream\b/.test(url)) {
      return route.fulfill({
        status: 502,
        json: { error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Piped is unreachable' } },
      });
    }
    // The account's saved queue (PUT by earlier shots and runs, newer than the seed) would replace
    // the seeded player state. Report none and accept saves without storing them.
    if (/\/api\/v1\/me\/player-state\b/.test(url)) {
      return req.method() === 'GET'
        ? route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'No saved player state' } } })
        : route.fulfill({ json: { ok: true } });
    }
    // Lyrics lookups reach LRCLIB and fail at a varying moment, which turns the Lyrics button into
    // its disabled form in some shots only. Answer "none" at once, as the shots normally show.
    if (req.method() === 'GET' && /\/api\/v1\/tracks\/[^/]+\/lyrics(\?|$)/.test(url)) {
      return route.fulfill({ status: 404, json: { error: { code: 'LYRICS_NOT_FOUND', message: 'No lyrics' } } });
    }
    // The admin overview shows the backend's uptime and memory, which change between runs.
    if (/\/api\/v1\/admin\/analytics\/overview\b/.test(url)) {
      return route.fetch().then(async (res) => {
        const json = await res.json();
        if (json?.health) Object.assign(json.health, { uptimeSec: 1860, memoryMb: 140, node: 'v24.21.0' });
        return route.fulfill({ response: res, json });
      });
    }
    return route.continue();
  });
};

// The config's browser has a fine pointer with hover. Phone widths get their own browser with a
// coarse pointer and no hover, so `pointer: coarse` / `hover: none` rules apply as on a phone.
let phoneBrowser: Browser | undefined;
const browserFor = async (desktop: Browser, vp: Viewport) => {
  if (!vp.touch) return desktop;
  phoneBrowser ??= await chromium.launch({
    channel: 'chrome',
    args: [
      '--blink-settings=primaryHoverType=1,availableHoverTypes=1,primaryPointerType=2,availablePointerTypes=2',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  return phoneBrowser;
};

const newContext = async (browser: Browser, vp: Viewport) => {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    hasTouch: vp.touch,
    isMobile: vp.touch,
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  });
  await blockNetwork(context);
  return context;
};

/**
 * Seed once per run, not once per worker: the first worker takes a lock directory and writes the
 * result; the others wait for it. Workers share the runner as their parent process.
 */
interface Seed {
  sessions: Record<Theme, { accessToken: string; refreshToken: string; user: unknown }>;
  firstPlaylist: Record<Theme, string>;
  adminToken: string;
}
const seedOnce = async (): Promise<Seed> => {
  const file = path.join(OUT, `.seed-${process.ppid}.json`);
  const lock = `${file}.lock`;
  try {
    fs.mkdirSync(lock);
  } catch {
    for (let i = 0; i < 600 && !fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 200));
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Seed;
  }
  for (const f of fs.readdirSync(OUT))
    if (f.startsWith('.seed-') && !f.includes(String(process.ppid)))
      fs.rmSync(path.join(OUT, f), { recursive: true, force: true });
  let seed: Seed;
  try {
    seed = { sessions: {}, firstPlaylist: {}, adminToken: '' } as Seed;
    for (const theme of THEMES) {
      seed.sessions[theme] = await seedUser(theme);
      const lists = await call('GET', '/me/playlists', seed.sessions[theme].accessToken);
      const arr = lists.json.items as { id: string; name: string }[];
      seed.firstPlaylist[theme] = arr.find((p) => p.name === 'Late Drive')!.id;
    }
    seed.adminToken = await seedAdmin();
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(seed));
    fs.renameSync(`${file}.tmp`, file);
  } catch (e) {
    fs.rmSync(lock, { recursive: true, force: true });
    throw e;
  }
  return seed;
};

test.describe('style snapshot', () => {
  test.skip(!LABEL, 'set STYLE_SNAPSHOT=<label> to capture');
  test.describe.configure({ mode: 'parallel', timeout: 30 * 60_000 });
  test.use({ actionTimeout: 10_000, navigationTimeout: 30_000 });

  let seed: Seed;

  test.beforeAll(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    seed = await seedOnce();
  });

  test.afterAll(async () => {
    await phoneBrowser?.close();
    phoneBrowser = undefined;
  });

  const signIn = async (context: BrowserContext, theme: Theme) => {
    // Access tokens last 15 minutes and a full run takes longer, so each shot signs in afresh.
    // Only failed sign-ins count towards the login rate limit.
    const r = await call('POST', '/auth/login', undefined, { email: userEmail(theme), password: PASSWORD });
    if (r.status !== 200) throw new Error(`login ${theme}: ${r.status} ${JSON.stringify(r.json)}`);
    const s = r.json as Seed['sessions'][Theme];
    const saved = {
      queue: SONGS.slice(0, 4).map(track),
      index: 0,
      positionMs: 61000,
      shuffle: false,
      repeat: 'off',
      playingFrom: { kind: 'playlist', name: 'Late Drive' },
      savedAt: Date.UTC(2026, 11, 1),
    };
    await context.addInitScript(
      ({ s, saved }) => {
        localStorage.setItem('sonare_access_token', s.accessToken);
        localStorage.setItem('sonare_refresh_token', s.refreshToken);
        localStorage.setItem('sonare_user', JSON.stringify(s.user));
        localStorage.setItem('sonare_player', JSON.stringify(saved));
      },
      { s, saved },
    );
  };

  const runShot = async (browser: Browser, shot: Shot, vp: Viewport, theme: Theme, reducedTransparency = false) => {
    const key = `${shot.name}__${theme}${reducedTransparency ? '-rt' : ''}__${vp.name}`;
    if (ONLY && !key.includes(ONLY)) return;
    const context = await newContext(await browserFor(browser, vp), vp);
    if (shot.admin) {
      await context.addInitScript((t) => sessionStorage.setItem('sonare_admin_token', t), seed.adminToken);
    } else if (!shot.guest) {
      await signIn(context, theme);
    }
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e.stack ?? e)));
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    if (reducedTransparency) {
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
      });
    }
    const url = shot.url.replace(':first', seed.firstPlaylist[theme]);
    await page.goto(url);
    await page.waitForLoadState('networkidle').catch(() => {});
    // Under parallel load the lazy app chunk or a screen's data can still be loading here.
    await page
      .waitForFunction(
        () =>
          !!document.getElementById('root')?.childElementCount &&
          !document.querySelector('.animate-pulse, [aria-busy="true"]'),
        null,
        { timeout: 15_000 },
      )
      .catch(() => console.warn(`[${key}] still loading after 15 s`));
    await page.waitForTimeout(700);
    if (shot.act && (await shot.act(page, vp)) === false) {
      await context.close();
      return;
    }
    if (errors.length) console.warn(`[${key}]`, errors.join('\n'));
    await capture(page, cdp, key, { url, theme, viewport: vp.name });
    await context.close();
  };

  for (const vp of VIEWPORTS) {
    for (const shot of SHOTS) {
      if (shot.only && !shot.only.includes(vp.name)) continue;
      test(`${shot.name} @ ${vp.name}`, async ({ browser }) => {
        for (const theme of shot.oneTheme ? (['dark'] as Theme[]) : THEMES) {
          await runShot(browser, shot, vp, theme);
        }
        if (!shot.oneTheme && !shot.guest && vp.name === '1440x900') {
          await runShot(browser, shot, vp, 'glass', true);
        }
      });
    }
  }
});
