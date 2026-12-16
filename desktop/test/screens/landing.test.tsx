import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import Landing from '../../src/screens/Landing';
import Privacy from '../../src/screens/Privacy';
import { Root } from '../../src/Root';
import SiteRoot from '../../src/SiteRoot';
import { prerenderIndex } from '../../src/prerender';
import { FAQ, SITE_TITLE, llmsTxt, structuredData } from '../../src/lib/site';
import { useReveal } from '../../src/components/landing/useReveal';
import { CAPS } from '../../src/lib/caps';
import {
  DOWNLOADS,
  LATEST_RELEASE_API,
  detectOs,
  featuredDownload,
  fromGitHubRelease,
  releaseLabel,
  type GitHubRelease,
} from '../../src/lib/downloads';
import type { AppRelease } from '../../src/types';
import { renderWithProviders } from '../helpers/render';
import { API, http, HttpResponse, useMockServer, server } from '../helpers/server';

useMockServer();

const UA = {
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  android:
    'Mozilla/5.0 (Linux; Android 15; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  chromeos:
    'Mozilla/5.0 (X11; CrOS x86_64 15917.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
};

/** A file of the v1.6.0 release on GitHub. */
const asset = (name: string) => `https://github.com/Rajan694/sonare/releases/download/v1.6.0/sonare-v1.6.0${name}`;

const release = (over: Partial<AppRelease>): AppRelease => ({
  id: '1',
  platform: 'android',
  format: 'apk',
  version: '1.2.0',
  fileName: 'sonare-v1.2.0.apk',
  sizeBytes: 34 * 1024 * 1024,
  sha256: null,
  notes: null,
  uploadedAt: '2026-10-12T00:00:00Z',
  ...over,
});

const BUILDS: AppRelease[] = (
  [
    ['android', 'apk', '.apk'],
    ['linux', 'appimage', '.AppImage'],
    ['linux', 'deb', '.deb'],
    ['linux', 'tar.gz', '.tar.gz'],
    ['windows', 'exe', '.exe'],
  ] as const
).map(([platform, format, name], i) =>
  release({
    id: String(i + 1),
    platform,
    format,
    version: '1.6.0',
    fileName: `sonare-v1.6.0${name}`,
    url: asset(name),
  }),
);

/** GitHub's answer for the latest release, with files named `names`. */
const githubRelease = (tag: string, names: string[], size = 34 * 1024 * 1024): GitHubRelease => ({
  tag_name: tag,
  body: '## Fixes\n- Lyrics stay in sync',
  assets: names.map((name, i) => ({
    id: i + 1,
    name,
    size,
    state: 'uploaded',
    browser_download_url: `https://github.com/Rajan694/sonare/releases/download/${tag}/${name}`,
    updated_at: '2026-12-07T00:00:00Z',
    digest: null,
  })),
});

const V160 = githubRelease(
  'v1.6.0',
  ['.apk', '.AppImage', '.deb', '.tar.gz', '.exe'].map((ext) => `sonare-v1.6.0${ext}`),
);

/** The hero, the first section of the page. */
const hero = () => within(document.querySelector<HTMLElement>('main > section')!);

const visitAs = (ua: string) => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
};

beforeEach(() => {
  // jsdom has no IntersectionObserver, which motion's whileInView needs.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
  // GitHub answers; the backend (asleep, say) is only the fallback.
  server.use(
    http.get(LATEST_RELEASE_API, () => HttpResponse.json(V160)),
    http.get(`${API}/releases`, () => HttpResponse.json({ items: BUILDS })),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('intro page', () => {
  it('WEB-LAND-001 links every build to its versioned file in the latest GitHub release, asking GitHub itself', async () => {
    visitAs(UA.mac);
    let backendAsked = false;
    server.use(
      http.get(`${API}/releases`, () => {
        backendAsked = true;
        return HttpResponse.json({ items: [] });
      }),
    );
    renderWithProviders(<Landing />);
    const downloads = within(document.getElementById('download')!);
    await vi.waitFor(() =>
      expect(downloads.getByRole('link', { name: /Download APK/ })).toHaveAttribute('href', asset('.apk')),
    );
    expect(downloads.getByRole('link', { name: /Download APK/ })).toHaveAttribute('href', asset('.apk'));
    expect(downloads.getByRole('link', { name: /AppImage/ })).toHaveAttribute('href', asset('.AppImage'));
    expect(downloads.getByRole('link', { name: /\.deb package/ })).toHaveAttribute('href', asset('.deb'));
    expect(downloads.getByRole('link', { name: /\.tar\.gz archive/ })).toHaveAttribute('href', asset('.tar.gz'));
    expect(downloads.getByRole('link', { name: /Download for Windows/ })).toHaveAttribute('href', asset('.exe'));
    expect(screen.getByRole('link', { name: 'GitHub Releases' })).toHaveAttribute(
      'href',
      'https://github.com/Rajan694/sonare/releases',
    );
    expect(backendAsked).toBe(false);
  });

  it('WEB-LAND-002 opens the web app at /home', () => {
    visitAs(UA.mac);
    renderWithProviders(<Landing />);
    expect(screen.getByRole('link', { name: 'Open web app' })).toHaveAttribute('href', '/home');
  });

  it('WEB-LAND-003 a Linux visitor gets the AppImage first, with the Linux card leading the downloads', async () => {
    visitAs(UA.linux);
    renderWithProviders(<Landing />);
    await vi.waitFor(() =>
      expect(hero().getByRole('link', { name: 'Download for Linux' })).toHaveAttribute('href', asset('.AppImage')),
    );
    const cards = within(document.getElementById('download')!).getAllByRole('article');
    expect(within(cards[0]).getByRole('heading', { name: 'Linux' })).toBeInTheDocument();
    expect(within(cards[0]).getByText('Best for you')).toBeInTheDocument();
  });

  it('WEB-LAND-004 an Android phone gets the APK, not the Linux build its user agent also mentions', async () => {
    visitAs(UA.android);
    renderWithProviders(<Landing />);
    await vi.waitFor(() =>
      expect(hero().getByRole('link', { name: 'Download for Android' })).toHaveAttribute('href', asset('.apk')),
    );
    expect(hero().queryByRole('link', { name: 'Download for Linux' })).toBeNull();
  });

  it('WEB-LAND-005 macOS and other systems start in the browser', () => {
    visitAs(UA.mac);
    renderWithProviders(<Landing />);
    expect(hero().queryByRole('link', { name: /^Download for/ })).toBeNull();
    expect(hero().getByRole('link', { name: 'Start listening' })).toHaveAttribute('href', '/home');
  });

  it('WEB-LAND-006 shows the version and size from GitHub next to the download', async () => {
    visitAs(UA.android);
    const v120 = githubRelease('v1.2.0', ['sonare-v1.2.0.apk', 'sonare-v1.2.0.deb']);
    v120.assets[1].size = 1.5 * 1024 * 1024;
    server.use(http.get(LATEST_RELEASE_API, () => HttpResponse.json(v120)));
    renderWithProviders(<Landing />);
    expect(await screen.findByText('.apk · v1.2.0 · 34 MB')).toBeInTheDocument();
    expect(within(document.getElementById('download')!).getByText('v1.2.0 · 1.5 MB')).toBeInTheDocument();
  });

  it('WEB-LAND-007 the buttons open the releases page when GitHub and the backend both fail', async () => {
    visitAs(UA.windows);
    let asked = false;
    server.use(
      http.get(LATEST_RELEASE_API, () => HttpResponse.json({ message: 'API rate limit exceeded' }, { status: 403 })),
      http.get(`${API}/releases`, () => {
        asked = true;
        return HttpResponse.json(
          { error: { code: 'UPSTREAM_UNAVAILABLE', message: 'GitHub is down' } },
          { status: 502 },
        );
      }),
    );
    renderWithProviders(<Landing />);
    await vi.waitFor(() => expect(asked).toBe(true));
    expect(hero().getByRole('link', { name: 'Download for Windows' })).toHaveAttribute(
      'href',
      'https://github.com/Rajan694/sonare/releases/latest',
    );
    expect(screen.queryByText(/ MB$/)).toBeNull();
  });

  it("WEB-LAND-022 when GitHub refuses (its hourly limit per address), the backend's list gives the links", async () => {
    visitAs(UA.windows);
    server.use(
      http.get(LATEST_RELEASE_API, () => HttpResponse.json({ message: 'API rate limit exceeded' }, { status: 403 })),
    );
    renderWithProviders(<Landing />);
    await vi.waitFor(() =>
      expect(hero().getByRole('link', { name: 'Download for Windows' })).toHaveAttribute('href', asset('.exe')),
    );
  });

  it('WEB-LAND-027 Windows gets the setup once the release carries one, with the portable .exe beside it', async () => {
    visitAs(UA.windows);
    const names = ['.apk', '.AppImage', '.deb', '.tar.gz', '.exe', '-setup.exe'].map((ext) => `sonare-v1.7.0${ext}`);
    server.use(http.get(LATEST_RELEASE_API, () => HttpResponse.json(githubRelease('v1.7.0', names))));
    const file = (name: string) => `https://github.com/Rajan694/sonare/releases/download/v1.7.0/${name}`;
    renderWithProviders(<Landing />);
    await vi.waitFor(() =>
      expect(hero().getByRole('link', { name: 'Download for Windows' })).toHaveAttribute(
        'href',
        file('sonare-v1.7.0-setup.exe'),
      ),
    );
    expect(hero().getByText('setup.exe · v1.7.0 · 34 MB')).toBeInTheDocument();
    const downloads = within(document.getElementById('download')!);
    expect(downloads.getByRole('link', { name: /Download for Windows/ })).toHaveAttribute(
      'href',
      file('sonare-v1.7.0-setup.exe'),
    );
    expect(downloads.getByRole('link', { name: /portable \.exe/ })).toHaveAttribute('href', file('sonare-v1.7.0.exe'));
  });

  it("WEB-LAND-023 reads GitHub's release: versioned and pre-1.6 names, other files left out", () => {
    const current = fromGitHubRelease(
      githubRelease('v1.6.0', [
        'sonare-v1.6.0.apk',
        'sonare-v1.6.0-android-x86_64-emulator.apk',
        'sonare-v1.6.0.exe.sha256',
        'sonare-v1.6.0.AppImage',
        'other-v1.6.0.exe',
        'sonare-v1.6.0-portable.exe',
        'sonare-v1.6.0-setup.exe',
      ]),
    );
    expect(current.map((r) => [r.platform, r.format, r.version, r.fileName])).toEqual([
      ['android', 'apk', '1.6.0', 'sonare-v1.6.0.apk'],
      ['linux', 'appimage', '1.6.0', 'sonare-v1.6.0.AppImage'],
      ['windows', 'setup', '1.6.0', 'sonare-v1.6.0-setup.exe'],
    ]);
    expect(current[0]).toMatchObject({
      id: '1',
      sizeBytes: 34 * 1024 * 1024,
      notes: '## Fixes\n- Lyrics stay in sync',
      url: 'https://github.com/Rajan694/sonare/releases/download/v1.6.0/sonare-v1.6.0.apk',
    });

    const legacy = fromGitHubRelease(
      githubRelease('v1.5.0', [
        'sonare-android-arm64.apk',
        'sonare-linux-x64.AppImage',
        'sonare-linux-x64.deb',
        'sonare-linux-x64.tar.gz',
        'sonare-windows-x64.exe',
        'sonare-android-x86_64-emulator.apk',
      ]),
    );
    expect(legacy.map((r) => r.format)).toEqual(['apk', 'appimage', 'deb', 'tar.gz', 'exe']);

    const half = githubRelease('v1.6.0', ['sonare-v1.6.0.deb']);
    half.assets[0].state = 'starter';
    expect(fromGitHubRelease(half)).toEqual([]);
  });

  it('WEB-LAND-008 sets the page title while it is open and puts the old one back', () => {
    visitAs(UA.mac);
    document.title = 'Sonare';
    const { unmount } = renderWithProviders(<Landing />);
    expect(document.title).toBe(SITE_TITLE);
    expect(document.querySelector('meta[name="description"]')).toHaveAttribute(
      'content',
      expect.stringContaining('synced lyrics'),
    );
    unmount();
    expect(document.title).toBe('Sonare');
    expect(document.querySelector('meta[name="description"]')).toBeNull();
  });

  it('WEB-LAND-009 switches the screenshots between Android and Linux', async () => {
    visitAs(UA.mac);
    const { user } = renderWithProviders(<Landing />);
    const shots = within(document.getElementById('screenshots')!);
    expect(shots.getByRole('img', { name: /synced lyrics in Devanagari/ })).toHaveAttribute(
      'src',
      '/landing/android-lyrics.webp',
    );
    await user.click(shots.getByRole('tab', { name: 'Linux' }));
    expect(shots.getByRole('tab', { name: 'Linux' })).toHaveAttribute('aria-selected', 'true');
    expect(await shots.findByRole('img', { name: /Linux: Now Playing/ })).toHaveAttribute(
      'src',
      '/landing/linux-nowplaying.webp',
    );
  });
});

describe('download helpers', () => {
  it('WEB-LAND-010 detectOs reads the platform, Android before Linux, ChromeOS as other', () => {
    expect(detectOs({ userAgent: UA.android })).toBe('android');
    expect(detectOs({ userAgent: UA.linux })).toBe('linux');
    expect(detectOs({ userAgent: UA.windows })).toBe('windows');
    expect(detectOs({ userAgent: UA.mac })).toBe('other');
    expect(detectOs({ userAgent: UA.chromeos })).toBe('other');
    expect(detectOs({ userAgent: UA.mac, userAgentData: { platform: 'Windows' } })).toBe('windows');
    expect(featuredDownload('other')).toBeNull();
    expect(featuredDownload('linux')).toBe('appimage');
    expect(featuredDownload('windows')).toBe('setup');
  });

  it('WEB-LAND-011 releaseLabel matches platform and format, and skips missing builds', () => {
    const items = [release({ sizeBytes: 5.25 * 1024 * 1024 })];
    expect(releaseLabel(items, DOWNLOADS.apk)).toBe('v1.2.0 · 5.3 MB');
    expect(releaseLabel(items, DOWNLOADS.exe)).toBeNull();
    expect(releaseLabel(null, DOWNLOADS.apk)).toBeNull();
  });

  it('WEB-LAND-012 the footer links to contact, bug reports, the privacy page, GitHub and the credits', () => {
    renderWithProviders(<Landing />);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Contact' })).toHaveAttribute('href', 'mailto:contact@sonare.vip');
    expect(within(footer).getByRole('link', { name: 'Report a bug' })).toHaveAttribute(
      'href',
      'https://github.com/Rajan694/sonare/issues/new',
    );
    expect(within(footer).getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/Rajan694/sonare',
    );
    for (const name of ['Piped', 'NewPipeExtractor', 'youtubei.js', 'LRCLIB']) {
      expect(within(footer).getByRole('link', { name })).toBeInTheDocument();
    }
    expect(within(footer).getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
  });

  it('WEB-LAND-028 the home, download and privacy pages carry the code signing policy', () => {
    const { unmount } = renderWithProviders(<Landing />);
    const policy = within(document.getElementById('code-signing')!);
    expect(policy.getByRole('heading', { name: 'Code signing policy' })).toBeInTheDocument();
    expect(policy.getByText(/Free code signing provided by/)).toHaveTextContent(
      'Free code signing provided by SignPath.io, certificate by SignPath Foundation.',
    );
    expect(policy.getByRole('link', { name: 'SignPath.io' })).toHaveAttribute('href', 'https://about.signpath.io');
    expect(policy.getByRole('link', { name: 'SignPath Foundation' })).toHaveAttribute('href', 'https://signpath.org');
    expect(policy.getByText(/Committers and reviewers/)).toHaveTextContent('Committers and reviewers: Rajan Kumar');
    expect(policy.getByText(/Approvers/)).toHaveTextContent('Approvers: Rajan Kumar');
    for (const link of policy.getAllByRole('link', { name: 'Rajan Kumar' })) {
      expect(link).toHaveAttribute('href', 'https://github.com/Rajan694');
    }
    expect(policy.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy');
    const downloads = within(document.getElementById('download')!);
    expect(downloads.getByText(/SignPath Foundation/)).toBeInTheDocument();
    expect(downloads.getByRole('link', { name: 'code signing policy' })).toHaveAttribute('href', '/#code-signing');
    unmount();

    renderWithProviders(<Privacy />);
    expect(screen.getByRole('heading', { name: 'Code signing policy' })).toBeInTheDocument();
  });

  it('WEB-LAND-013 the privacy page says what is stored, how to delete it, and whom to ask', () => {
    const previousTitle = document.title;
    const { unmount } = renderWithProviders(<Privacy />);
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument();
    expect(document.title).toBe('Privacy policy — Sonare');
    expect(screen.getByText(/delete your account/i)).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: 'contact@sonare.vip' })).toHaveAttribute(
      'href',
      'mailto:contact@sonare.vip',
    );
    unmount();
    expect(document.title).toBe(previousTitle);
  });

  it('WEB-LAND-014 renders the landing without importing the app root', async () => {
    const loadAppRoot = vi.fn().mockResolvedValue({ default: () => <div>App</div> });
    render(<Root pathname="/" loadAppRoot={loadAppRoot} />);
    expect(await screen.findByRole('heading', { level: 1, name: /All your music/i })).toBeInTheDocument();
    expect(loadAppRoot).not.toHaveBeenCalled();
  });

  it('WEB-LAND-015 the hero has no opacity-0 initial style', () => {
    renderWithProviders(<Landing />);
    const h1 = screen.getByRole('heading', { level: 1, name: /All your music/i });
    expect(h1).not.toHaveStyle({ opacity: '0' });
    const p = screen.getByText(/Sonare plays millions of songs/i);
    expect(p).not.toHaveStyle({ opacity: '0' });
    const badge = screen.getByText(/Free on Android, Linux, Windows and the web/i);
    expect(badge).not.toHaveStyle({ opacity: '0' });
  });

  it('WEB-LAND-016 screenshot frames carry srcSet and sizes with high fetchPriority on the hero', () => {
    renderWithProviders(<Landing />);
    const heroWindow = hero().getByRole('img', { name: /Sonare on Linux: Home/i });
    expect(heroWindow).toHaveAttribute('srcset');
    expect(heroWindow.getAttribute('srcset')).toContain('720w');
    expect(heroWindow.getAttribute('srcset')).toContain('1440w');
    expect(heroWindow).toHaveAttribute('sizes');
    expect(heroWindow).toHaveAttribute('fetchpriority', 'high');

    const heroPhone = hero().getByRole('img', { name: /Sonare on Android: Now Playing/i });
    expect(heroPhone).toHaveAttribute('srcset');
    expect(heroPhone.getAttribute('srcset')).toContain('360w');
    expect(heroPhone.getAttribute('srcset')).toContain('720w');
    expect(heroPhone).toHaveAttribute('sizes');
  });

  it('WEB-LAND-017 the reveal hook adds the visible class on intersect', () => {
    let callback: IntersectionObserverCallback | null = null;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: IntersectionObserverCallback) {
          callback = cb;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
        takeRecords() {
          return [];
        }
      },
    );

    const RevealTarget = () => {
      const { ref } = useReveal();
      return (
        <div ref={ref} data-testid="target" className="opacity-0">
          Reveal me
        </div>
      );
    };

    render(<RevealTarget />);
    const el = screen.getByTestId('target');
    expect(el).not.toHaveClass('visible');

    act(() => {
      callback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });

    expect(el).toHaveClass('visible');
  });

  it('WEB-LAND-018 the reveal hook keeps content visible without IntersectionObserver', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const RevealTarget = () => {
      const { ref } = useReveal();
      return (
        <div ref={ref} data-testid="target" className="opacity-0">
          Reveal me
        </div>
      );
    };

    render(<RevealTarget />);
    const el = screen.getByTestId('target');
    expect(el).toHaveClass('visible');
  });

  it('WEB-LAND-019 the reveal hook reveals immediately under prefers-reduced-motion', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const RevealTarget = () => {
      const { ref } = useReveal();
      return (
        <div ref={ref} data-testid="target" className="opacity-0">
          Reveal me
        </div>
      );
    };

    render(<RevealTarget />);
    const el = screen.getByTestId('target');
    expect(el).toHaveClass('visible');
  });

  it('WEB-LAND-020 SiteRoot switches between Landing and Privacy based on pathname', async () => {
    const { unmount } = render(<SiteRoot pathname="/" />);
    expect(screen.getByRole('heading', { level: 1, name: /All your music/i })).toBeInTheDocument();
    unmount();

    render(<SiteRoot pathname="/privacy" />);
    expect(await screen.findByRole('heading', { level: 1, name: /Privacy policy/i })).toBeInTheDocument();
  });

  it('WEB-LAND-021 the web build does not import or initialise Neutralino on the site root', () => {
    expect(CAPS.landing).toBe(true);
    expect(window.NL_PORT).toBeUndefined();
    render(<SiteRoot pathname="/" />);
    expect(CAPS.landing).toBe(true);
  });

  it('WEB-LAND-024 answers every FAQ on the page and links to it from the header', () => {
    visitAs(UA.mac);
    renderWithProviders(<Landing />);
    expect(screen.getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '#faq');
    const faq = within(screen.getByRole('region', { name: 'Questions, answered' }));
    for (const f of FAQ) {
      expect(faq.getByText(f.question)).toBeInTheDocument();
      expect(faq.getByText(f.answer)).toBeInTheDocument();
    }
  });

  it('WEB-LAND-025 the build writes the landing markup and search tags into index.html', () => {
    visitAs(UA.mac);
    const template =
      '<html><head><title>Sonare</title></head><body><div id="root"></div><script type="module" src="/a.js"></script></body></html>';
    const html = prerenderIndex(template);
    expect(html).toContain(`<title>${SITE_TITLE}</title>`);
    expect(html).toContain('<link rel="canonical" href="https://sonare.vip/" />');
    expect(html).toContain('property="og:image" content="https://sonare.vip/og-image.jpg"');
    expect(html).toMatch(/<div id="root">.*All your music\..*Questions, answered.*<\/div>/s);
    // Cleared before paint everywhere but the web landing page.
    expect(html).toContain("location.pathname !== '/' || window.NL_MODE === 'window'");
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]);
    expect(ld).toEqual(structuredData());
    expect(() => prerenderIndex('<html><body><div id="root">x</div></body></html>')).toThrow(/prerender/);
  });

  it('WEB-LAND-026 the structured data and llms.txt carry the app, its price and the FAQ', () => {
    const graph = structuredData()['@graph'];
    const app = graph.find((n) => n['@type'] === 'SoftwareApplication') as Record<string, unknown>;
    expect(app).toMatchObject({
      name: 'Sonare',
      offers: { price: '0' },
      operatingSystem: expect.stringContaining('Android'),
    });
    const faq = graph.find((n) => n['@type'] === 'FAQPage') as { mainEntity: { name: string }[] };
    expect(faq.mainEntity.map((q) => q.name)).toEqual(FAQ.map((f) => f.question));
    const txt = llmsTxt();
    expect(txt.startsWith('# Sonare\n\n> ')).toBe(true);
    expect(txt).toContain('[Web app](https://sonare.vip/home)');
    for (const f of FAQ) expect(txt).toContain(`### ${f.question}`);
  });
});
