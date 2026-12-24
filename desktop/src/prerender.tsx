import React from 'react';
import { renderToString } from 'react-dom/server';
import Landing from './screens/Landing';
import Privacy from './screens/Privacy';
import { LANDING_PAGE, PRIVACY_PAGE, headTags, llmsTxt, type SitePage } from './lib/site';

/**
 * Build-time only (vite.config.ts's prerender plugin loads this through Vite). Search engines and
 * AI crawlers that don't run JavaScript used to get an empty <div id="root">; this writes the
 * landing page's markup and its head tags into the built index.html, and the privacy page's into
 * privacy.html, which the static host serves at /privacy. Sharing index.html would give /privacy
 * the landing page's canonical url, and Google drops such a page as a duplicate.
 *
 * Every other path is index.html (the static host rewrites /* to it), and so is the desktop
 * window's `/`. The inline script runs before the first paint and empties #root there, so /home
 * and the window never flash the landing page. On `/` and /privacy React's createRoot replaces
 * the markup with the same page when the bundle starts.
 */
const CLEAR_ELSEWHERE =
  "<script>if (location.pathname !== '/' || window.NL_MODE === 'window') document.getElementById('root').textContent = '';</script>";

const TITLE = /<title>[^<]*<\/title>/;
const ROOT = '<div id="root"></div>';

const fillTemplate = (template: string, page: SitePage, body: string): string => {
  if (!TITLE.test(template) || !template.includes(ROOT)) {
    throw new Error('prerender: index.html has no <title> or empty <div id="root"></div> to fill');
  }
  return template.replace(TITLE, () => headTags(page)).replace(ROOT, () => body);
};

export const prerenderIndex = (template: string): string =>
  fillTemplate(template, LANDING_PAGE, `<div id="root">${renderToString(<Landing />)}</div>\n    ${CLEAR_ELSEWHERE}`);

export const prerenderPrivacy = (template: string): string =>
  fillTemplate(template, PRIVACY_PAGE, `<div id="root">${renderToString(<Privacy />)}</div>`);

export { llmsTxt };
