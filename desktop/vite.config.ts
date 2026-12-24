import { existsSync, readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * `neu run` opens the window first and only then patches index.html with the new
 * Neutralino port and asks Vite to reload. The window's Vite client often connects after
 * that reload was broadcast, so it keeps the unpatched page - no NL_* globals, no native
 * API. Neutralino writes its port to .tmp/auth_info.json (`--export-auth-info`) before the
 * window loads, so point the globals script at it on every request.
 *
 * `./runFE.sh linux` doesn't go through `neu run`: it picks the Neutralino port itself and
 * passes it as SONARE_NL_PORT, leaving .tmp/auth_info.json to a `web` run alongside it.
 *
 * A plain `npm run dev` has neither, so the page is a plain web app: drop the script. Left
 * as it is, it would load from 47823, the installed release app's port, and while that app
 * is open the page would take its globals (NL_MODE window) and fail with NE_CL_IVCTOKN.
 */
const neutralinoGlobalsPort = (): Plugin => {
  const authInfo = fileURLToPath(new URL('./.tmp/auth_info.json', import.meta.url));
  const fixedPort = process.env.SONARE_NL_PORT;
  return {
    name: 'neutralino-globals-port',
    apply: 'serve',
    transformIndexHtml(html) {
      try {
        const nlPort = fixedPort ?? (JSON.parse(readFileSync(authInfo, 'utf8')) as { nlPort: number }).nlPort;
        return html.replace(/localhost:\d+\/__neutralino_globals\.js/, `localhost:${nlPort}/__neutralino_globals.js`);
      } catch {
        return html.replace(/<script src="http:\/\/localhost:\d+\/__neutralino_globals\.js"><\/script>\s*/, '');
      }
    },
  };
};

/**
 * The same build ships in the desktop window (served by Neutralino on localhost) and on
 * sonare.vip. A public page that requests localhost makes Chrome ask the visitor to allow
 * "access to other apps and services on this device", so the built page only loads the
 * globals script when it is itself on localhost. Build only: in dev `neu run` still finds
 * and rewrites the plain tag.
 *
 * The url gets a new query every load. The script carries Neutralino's one-time token, and
 * WebKitGTK's disk cache learns a page's subresources and fetches the ones it saw on earlier
 * loads before the page asks for them. With the release window's fixed port that url never
 * changed, so from about the third launch WebKit's early fetch took the token and the page got
 * an empty one (NE_CL_IVCTOKN, no native API). A url seen only once is never fetched early.
 */
const neutralinoGlobalsLocalOnly = (): Plugin => ({
  name: 'neutralino-globals-local-only',
  apply: 'build',
  transformIndexHtml(html) {
    return html.replace(
      /<script src="(http:\/\/localhost:\d+\/__neutralino_globals\.js)"><\/script>/,
      (_, src: string) =>
        `<script>if (/^(localhost|127\\.0\\.0\\.1)$/.test(location.hostname)) ` +
        `document.write('<script src="${src}?l=' + Date.now() + '"><\\/script>');</script>`,
    );
  },
});

/**
 * After the build is written, fills index.html with the landing page's markup and its SEO
 * head tags, does the same for /privacy in privacy.html, and writes llms.txt, so crawlers that never run the bundle (most AI agents)
 * read the pages. The rendering lives in src/prerender.tsx, loaded through a short-lived
 * Vite server so it compiles like the app. A plugin rather than a step after `vite build`
 * in package.json: `npm run build -- --sourcemap false` passes its flags to the last command.
 *
 * Skipped when the build has no landing/ screenshots: buildFE keeps them out of the desktop
 * binary, whose window would otherwise request them (the markup's <img>s and preload links
 * start loading before the inline script empties #root) and log "Unable to load" errors.
 */
const prerenderLanding = (): Plugin => {
  let outDir = '';
  return {
    name: 'sonare-prerender-landing',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async writeBundle() {
      if (!existsSync(path.join(outDir, 'landing'))) return;
      const vite = await createServer({
        configFile: false,
        root: process.cwd(),
        logLevel: 'error',
        appType: 'custom',
        plugins: [react()],
        // Server-side loading needs no browser dependency bundling; closing mid-scan prints errors.
        optimizeDeps: { noDiscovery: true, include: [] },
        // No file watcher: inotify instances run out on the dev machine, and nothing changes mid-run.
        server: { middlewareMode: true, hmr: false, watch: null },
      });
      try {
        const { prerenderIndex, prerenderPrivacy, llmsTxt } = (await vite.ssrLoadModule('/src/prerender.tsx')) as {
          prerenderIndex: (template: string) => string;
          prerenderPrivacy: (template: string) => string;
          llmsTxt: () => string;
        };
        const indexPath = path.join(outDir, 'index.html');
        const template = await readFile(indexPath, 'utf8');
        await writeFile(indexPath, prerenderIndex(template));
        await writeFile(path.join(outDir, 'privacy.html'), prerenderPrivacy(template));
        await writeFile(path.join(outDir, 'llms.txt'), llmsTxt());
      } finally {
        await vite.close();
      }
    },
  };
};

// `./runFE.sh web` serves on 5183: `neu run` waits for exactly that port
// (cli.frontendLibrary.devUrl), so it must not silently shift. `./runFE.sh linux` passes
// 5184 so both can run side by side - with its own dependency cache, or the two dev
// servers would keep rewriting each other's.
const port = Number(process.env.SONARE_VITE_PORT) || 5183;

/**
 * Which backend the app talks to, the desktop counterpart of React Native's __DEV__.
 * SONARE_ENV=dev (the default) uses VITE_API_BASE; SONARE_ENV=prod uses VITE_API_BASE_PROD
 * and leaves out the dev auto-login, so a shipped build never carries those credentials.
 * Set it in the shell (`SONARE_ENV=prod npm run build`, the web server's build) or in .env;
 * ../buildFE.sh passes its dev|prod argument.
 */
const apiEnvironment = (mode: string): Record<string, string> => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.SONARE_ENV || 'dev';
  if (target !== 'dev' && target !== 'prod') {
    throw new Error(`SONARE_ENV must be dev or prod, not "${target}"`);
  }
  if (target === 'dev') return { 'import.meta.env.VITE_SONARE_ENV': JSON.stringify('dev') };
  if (!env.VITE_API_BASE_PROD) {
    throw new Error('SONARE_ENV=prod needs VITE_API_BASE_PROD (in desktop/.env or the environment)');
  }
  return {
    'import.meta.env.VITE_SONARE_ENV': JSON.stringify('prod'),
    'import.meta.env.VITE_API_BASE': JSON.stringify(env.VITE_API_BASE_PROD),
    'import.meta.env.VITE_DEV_EMAIL': JSON.stringify(''),
    'import.meta.env.VITE_DEV_PASSWORD': JSON.stringify(''),
  };
};

// Neutralino serves the built app from `documentRoot` and bundles `cli.resourcesPath`,
// both of which point at /resources/ - so that is where Vite builds to. Everything in
// public/ (icons/) is copied there too, which keeps the tray and window icon paths in
// neutralino.config.json valid.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), neutralinoGlobalsPort(), neutralinoGlobalsLocalOnly(), prerenderLanding()],
  define: apiEnvironment(mode),
  cacheDir: port === 5183 ? undefined : `node_modules/.vite-${port}`,
  server: {
    port,
    strictPort: true,
  },
  build: {
    outDir: 'resources',
    emptyOutDir: true,
    sourcemap: true,
  },
}));
