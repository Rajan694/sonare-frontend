import { API_BASE } from '../api/server';
import type { AppRelease, ReleasePlatform } from '../types';

/**
 * The installable builds the intro page offers. Each one is an asset of the latest GitHub
 * release of RELEASE_REPO, named sonare-v<version><ext>, the extension saying the platform
 * (../../buildFE.sh `prod all` makes them). The names change with every version, so the links
 * come from GitHub's description of the latest release (fetchDownloads).
 */
export const RELEASE_REPO = 'Rajan694/sonare';
export const RELEASES_PAGE = `https://github.com/${RELEASE_REPO}/releases`;
export const REPO_PAGE = `https://github.com/${RELEASE_REPO}`;

export interface DownloadOption {
  platform: ReleasePlatform;
  /** The format GET /releases reports for this file. */
  format: string;
  /** The release file's extension: sonare-v1.2.0.apk is `.apk`, the Windows setup `-setup.exe`. */
  ext: string;
  label: string;
  hint: string;
}

export const DOWNLOADS = {
  apk: {
    platform: 'android',
    format: 'apk',
    ext: '.apk',
    label: 'Download APK',
    hint: 'Android 7.0 or newer, 64-bit phones. Allow your browser to install apps when asked.',
  },
  appimage: {
    platform: 'linux',
    format: 'appimage',
    ext: '.AppImage',
    label: 'AppImage',
    hint: 'Any distribution: make it executable and run it.',
  },
  deb: {
    platform: 'linux',
    format: 'deb',
    ext: '.deb',
    label: '.deb package',
    hint: 'Debian, Ubuntu, Mint and Pop!_OS. Adds Sonare to your app menu.',
  },
  tarGz: {
    platform: 'linux',
    format: 'tar.gz',
    ext: '.tar.gz',
    label: '.tar.gz archive',
    hint: 'Portable: unpack anywhere and run ./sonare.',
  },
  setup: {
    platform: 'windows',
    format: 'setup',
    ext: '-setup.exe',
    label: 'Download for Windows',
    hint: 'Windows 10 and 11, 64-bit. Adds Sonare to the Start menu and updates it in place.',
  },
  exe: {
    platform: 'windows',
    format: 'exe',
    ext: '.exe',
    label: 'Portable .exe',
    hint: 'One file, nothing to install: run it from anywhere.',
  },
} as const satisfies Record<string, DownloadOption>;

export type DownloadKey = keyof typeof DOWNLOADS;

/** Linux builds, recommended first. */
export const LINUX_DOWNLOADS: DownloadKey[] = ['appimage', 'deb', 'tarGz'];

export type VisitorOs = 'android' | 'linux' | 'windows' | 'other';

/**
 * The visitor's OS, to put the matching download first. Android says "Linux" in its user
 * agent too, so it is checked first; ChromeOS, macOS and iOS get the web app.
 */
export const detectOs = (nav: Pick<Navigator, 'userAgent'> & { userAgentData?: { platform?: string } }): VisitorOs => {
  const text = `${nav.userAgentData?.platform ?? ''} ${nav.userAgent}`;
  if (/android/i.test(text)) return 'android';
  if (/cros/i.test(text)) return 'other';
  if (/windows/i.test(text)) return 'windows';
  if (/linux|x11/i.test(text)) return 'linux';
  return 'other';
};

/** The download to feature for an OS, or null when the web app is the better start. */
export const featuredDownload = (os: VisitorOs): DownloadKey | null => {
  if (os === 'android') return 'apk';
  if (os === 'linux') return 'appimage';
  if (os === 'windows') return 'setup';
  return null;
};

/** GitHub's description of the latest release. Browsers may ask it directly. */
export const LATEST_RELEASE_API = `https://api.github.com/repos/${RELEASE_REPO}/releases/latest`;

export interface GitHubRelease {
  tag_name: string;
  body: string | null;
  assets: {
    id: number;
    name: string;
    size: number;
    state?: string;
    browser_download_url: string;
    updated_at: string;
    digest?: string | null;
  }[];
}

// Releases up to v1.5.0 named the files by platform, without a version (sonare-android-arm64.apk).
const LEGACY_NAMES: Record<string, string> = {
  'sonare-android-arm64.apk': '.apk',
  'sonare-linux-x64.AppImage': '.AppImage',
  'sonare-linux-x64.deb': '.deb',
  'sonare-linux-x64.tar.gz': '.tar.gz',
  'sonare-windows-x64.exe': '.exe',
};

// sonare-v1.7.0.exe is `.exe`, sonare-v1.7.0-setup.exe is `-setup.exe`.
const extensionOf = (name: string): string | undefined =>
  /^sonare-v\d+\.\d+\.\d+((?:-setup)?\..+)$/.exec(name)?.[1] ??
  (Object.hasOwn(LEGACY_NAMES, name) ? LEGACY_NAMES[name] : undefined);

/**
 * The builds of a GitHub release, the way GET /releases describes them (the backend's
 * toAppReleases does the same); other assets (the emulator APK, checksums) are left out.
 */
export const fromGitHubRelease = (release: GitHubRelease): AppRelease[] => {
  const version = release.tag_name.replace(/^v/, '');
  const options: DownloadOption[] = Object.values(DOWNLOADS);
  return release.assets.flatMap((asset) => {
    const ext = extensionOf(asset.name);
    const option = options.find((o) => o.ext === ext);
    if (!option || (asset.state && asset.state !== 'uploaded')) return [];
    return [
      {
        id: String(asset.id),
        platform: option.platform,
        format: option.format,
        version,
        fileName: asset.name,
        sizeBytes: asset.size,
        sha256: asset.digest?.startsWith('sha256:') ? asset.digest.slice('sha256:'.length) : null,
        notes: release.body?.trim() || null,
        uploadedAt: asset.updated_at,
        url: asset.browser_download_url,
      },
    ];
  });
};

/**
 * The latest release's builds, asked of GitHub itself: it answers at once, while the backend may
 * be asleep. GitHub allows 60 of these an hour per IP address, so when it refuses (many visitors
 * behind one address) the backend's cached GET /releases answers instead.
 */
export const fetchDownloads = async (): Promise<AppRelease[]> => {
  try {
    const res = await fetch(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (res.ok) return fromGitHubRelease((await res.json()) as GitHubRelease);
  } catch {
    // Unreachable: try the backend.
  }
  const res = await fetch(`${API_BASE}/releases`);
  if (!res.ok) throw new Error(`GET /releases answered ${res.status}`);
  const data = (await res.json()) as { items?: AppRelease[] };
  return Array.isArray(data.items) ? data.items : [];
};

/** The latest release's build for a download option, once GET /releases has answered. */
export const findDownload = (releases: AppRelease[] | null, option: DownloadOption): AppRelease | null =>
  releases?.find((r) => r.platform === option.platform && r.format === option.format) ?? null;

/**
 * The file itself on GitHub, from GET /releases; until that answers (or when it fails), the
 * latest release's page, which lists every file.
 */
export const downloadUrl = (releases: AppRelease[] | null, option: DownloadOption): string =>
  findDownload(releases, option)?.url ?? `${RELEASES_PAGE}/latest`;

/**
 * `key`, or the portable .exe in place of the Windows setup when the latest release is older
 * than the setup (releases up to v1.6.0 carry only the .exe).
 */
export const availableDownload = (releases: AppRelease[] | null, key: DownloadKey): DownloadKey =>
  key === 'setup' && !findDownload(releases, DOWNLOADS.setup) && findDownload(releases, DOWNLOADS.exe) ? 'exe' : key;

/** "v1.2.0 · 34 MB" for a download, from GET /releases; null when it isn't listed. */
export const releaseLabel = (releases: AppRelease[] | null, option: DownloadOption): string | null => {
  const release = findDownload(releases, option);
  if (!release) return null;
  const mb = release.sizeBytes / (1024 * 1024);
  return `v${release.version} · ${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
};
