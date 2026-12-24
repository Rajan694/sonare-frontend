import { DOWNLOADS, REPO_PAGE } from './downloads';

/**
 * What sonare.vip says about Sonare, in one place: the landing page renders it, and the build
 * (src/prerender.tsx) writes it into index.html's head, the JSON-LD and /llms.txt, so
 * search engines and AI crawlers that never run the bundle read the same words visitors see.
 */

export const SITE_URL = 'https://sonare.vip';

export const SITE_TITLE = 'Sonare — free music player for Android, Linux and Windows';

export const SITE_DESCRIPTION =
  'Free music player with no ads and millions of songs: synced lyrics, offline downloads, an 8-band equalizer and your library on Android, Linux, Windows and the web.';

export const PRIVACY_TITLE = 'Privacy policy — Sonare';

export const PRIVACY_DESCRIPTION =
  'What the Sonare music player stores about you, who else sees it, and how to delete your account and data.';

/** The link-preview image (1200x630, cut from the Linux Home screenshot). */
export const SITE_IMAGE = `${SITE_URL}/og-image.jpg`;

export const CONTACT_EMAIL = 'contact@sonare.vip';

export type FeatureIcon = 'lyrics' | 'download' | 'sync' | 'eq' | 'folder' | 'gapless';

/** Green features stream from the server; gold ones live on the device (design rule). */
export const FEATURES: readonly { icon: FeatureIcon; title: string; body: string; tone: 'acc' | 'gold' }[] = [
  {
    icon: 'lyrics',
    title: 'Lyrics that follow along',
    body: 'Line-by-line synced lyrics, in the script you read: Devanagari, Gurmukhi or Latin.',
    tone: 'acc',
  },
  {
    icon: 'download',
    title: 'Offline downloads',
    body: 'Save songs to your device and keep listening with no connection at all.',
    tone: 'gold',
  },
  {
    icon: 'sync',
    title: 'Your library everywhere',
    body: 'Favourites, playlists and history follow your free account across phone, desktop and web.',
    tone: 'acc',
  },
  {
    icon: 'eq',
    title: '8-band equalizer',
    body: 'Start from a preset or shape your own sound, applied right in the player.',
    tone: 'acc',
  },
  {
    icon: 'folder',
    title: 'Your own music too',
    body: 'On Android, Linux and Windows, play the music already on your device next to the catalogue.',
    tone: 'gold',
  },
  {
    icon: 'gapless',
    title: 'Gapless and crossfade',
    body: 'Albums play without a gap, and songs can fade into each other over six seconds.',
    tone: 'acc',
  },
];

/** Shown on the landing page and published as FAQPage JSON-LD and in /llms.txt. */
export const FAQ: readonly { question: string; answer: string }[] = [
  {
    question: 'Is Sonare free?',
    answer: 'Yes. Sonare is free on every platform, with no ads and no subscription.',
  },
  {
    question: 'Do I need an account?',
    answer:
      'No. You can start listening straight away. A free account keeps your favourites, playlists and history in sync across your phone, your computer and the browser.',
  },
  {
    question: 'Which devices does Sonare run on?',
    answer: `Android 7.0 or newer on 64-bit phones, Linux (AppImage, .deb or .tar.gz), Windows 10 and 11 (64-bit), and any modern browser at ${SITE_URL.replace('https://', '')}. There is no iPhone or Mac app: use the web app in the browser there.`,
  },
  {
    question: 'Where does the music come from?',
    answer:
      'From online music catalogues: search any song, album or artist and Sonare plays it. On Android, Linux and Windows it also plays the music files already on your device.',
  },
  {
    question: 'Can I listen offline?',
    answer: 'Yes. Download songs in the Android, Linux or Windows app and they keep playing with no connection at all.',
  },
  {
    question: 'Does Sonare show lyrics?',
    answer:
      'Yes. Lyrics scroll line by line with the song, in Devanagari, Gurmukhi or Latin script, whichever you read.',
  },
];

const PLATFORMS = 'Android, Linux, Windows, Web browser';

/** Schema.org data for the landing page: the site, the app and the FAQ. */
export const structuredData = () => ({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'Sonare',
      url: `${SITE_URL}/`,
      description: SITE_DESCRIPTION,
      inLanguage: 'en',
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#app`,
      name: 'Sonare',
      url: `${SITE_URL}/`,
      description: SITE_DESCRIPTION,
      applicationCategory: 'MultimediaApplication',
      applicationSubCategory: 'Music player',
      operatingSystem: PLATFORMS,
      downloadUrl: `${REPO_PAGE}/releases/latest`,
      installUrl: `${SITE_URL}/home`,
      image: SITE_IMAGE,
      screenshot: [
        `${SITE_URL}/landing/linux-home.webp`,
        `${SITE_URL}/landing/linux-nowplaying.webp`,
        `${SITE_URL}/landing/android-nowplaying.webp`,
        `${SITE_URL}/landing/android-lyrics.webp`,
      ],
      featureList: FEATURES.map((f) => f.title),
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@type': 'FAQPage',
      '@id': `${SITE_URL}/#faq`,
      mainEntity: FAQ.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    },
  ],
});

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export interface SitePage {
  title: string;
  description: string;
  /** Path on sonare.vip. The canonical url comes from it, so each page must have its own. */
  path: string;
}

export const LANDING_PAGE: SitePage = { title: SITE_TITLE, description: SITE_DESCRIPTION, path: '/' };

export const PRIVACY_PAGE: SitePage = { title: PRIVACY_TITLE, description: PRIVACY_DESCRIPTION, path: '/privacy' };

/** The tags a prerendered page carries in place of the template's bare <title>. */
export const headTags = ({ title, description, path }: SitePage): string =>
  [
    `<title>${escapeAttr(title)}</title>`,
    `<meta name="description" content="${escapeAttr(description)}" />`,
    `<link rel="canonical" href="${SITE_URL}${path}" />`,
    '<meta name="robots" content="index, follow, max-image-preview:large" />',
    '<meta name="theme-color" content="#000000" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Sonare" />',
    `<meta property="og:url" content="${SITE_URL}${path}" />`,
    `<meta property="og:title" content="${escapeAttr(title)}" />`,
    `<meta property="og:description" content="${escapeAttr(description)}" />`,
    `<meta property="og:image" content="${SITE_IMAGE}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Sonare on Linux: Home with the sidebar, search and trending songs" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(description)}" />`,
    `<meta name="twitter:image" content="${SITE_IMAGE}" />`,
    '<link rel="alternate" type="text/plain" title="Sonare for AI agents" href="/llms.txt" />',
    // The app and its FAQ are described on the landing page only. `<` is escaped so no string in
    // the data can close the script tag.
    ...(path === '/'
      ? [`<script type="application/ld+json">${JSON.stringify(structuredData()).replace(/</g, '\\u003c')}</script>`]
      : []),
  ].join('\n    ');

/** /llms.txt (llmstxt.org): a plain summary for AI agents that read sites on a user's behalf. */
export const llmsTxt = (): string =>
  [
    '# Sonare',
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    'Sonare is a music player for millions of songs, with synced lyrics, offline downloads, an 8-band equalizer, gapless playback and crossfade. It is free, has no ads, and needs no account to start; a free account syncs favourites, playlists and history across devices.',
    '',
    '## Features',
    '',
    ...FEATURES.map((f) => `- ${f.title}: ${f.body}`),
    '',
    '## Get Sonare',
    '',
    `- [Web app](${SITE_URL}/home): runs in any modern browser, no install`,
    `- [Android APK](${REPO_PAGE}/releases/latest): ${DOWNLOADS.apk.hint}`,
    `- [Linux AppImage, .deb or .tar.gz](${REPO_PAGE}/releases/latest): ${DOWNLOADS.appimage.hint}`,
    `- [Windows setup or portable .exe](${REPO_PAGE}/releases/latest): ${DOWNLOADS.setup.hint}`,
    '',
    '## FAQ',
    '',
    ...FAQ.flatMap((f) => [`### ${f.question}`, '', f.answer, '']),
    '## More',
    '',
    `- [Home page](${SITE_URL}/): features, screenshots and downloads`,
    `- [Privacy policy](${SITE_URL}/privacy): what Sonare stores and how to delete it`,
    `- [Releases on GitHub](${REPO_PAGE}/releases)`,
    `- Contact: ${CONTACT_EMAIL}`,
    '',
  ].join('\n');
