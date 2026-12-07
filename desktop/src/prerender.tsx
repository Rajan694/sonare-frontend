import React from 'react';
import { renderToString } from 'react-dom/server';
import Landing from './screens/Landing';
import { headTags, llmsTxt } from './lib/site';

/**
 * Build-time only (scripts/prerender.mjs loads this through Vite). Search engines and AI
 * crawlers that don't run JavaScript used to get an empty <div id="root">; this writes the
 * landing page's markup and its head tags into the built index.html.
 *
 * Every other path is index.html too (the static host rewrites /* to it), and so is the
 * desktop window's `/`. The inline script runs before the first paint and empties #root
 * there, so /home, /privacy and the window never flash the landing page. On `/` React's
 * createRoot replaces the markup with the same page when the bundle starts.
 */
const CLEAR_ELSEWHERE =
  "<script>if (location.pathname !== '/' || window.NL_MODE === 'window') document.getElementById('root').textContent = '';</script>";

const TITLE = /<title>[^<]*<\/title>/;
const ROOT = '<div id="root"></div>';

export const prerenderIndex = (template: string): string => {
  if (!TITLE.test(template) || !template.includes(ROOT)) {
    throw new Error('prerender: index.html has no <title> or empty <div id="root"></div> to fill');
  }
  const body = renderToString(<Landing />);
  return template
    .replace(TITLE, () => headTags())
    .replace(ROOT, () => `<div id="root">${body}</div>\n    ${CLEAR_ELSEWHERE}`);
};

export { llmsTxt };
