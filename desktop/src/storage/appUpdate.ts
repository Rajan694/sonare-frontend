import { app, filesystem, os } from '@neutralinojs/lib';
import { api } from '../api/api';
import { curlDownload } from '../youtube/curlFetch';
import { findLatest, findUpdate } from '../../../shared/releases';
import { APP_VERSION } from '../lib/buildInfo';
import type { AppRelease, ReleasePlatform } from '../types';
import { AppError } from '../../../shared/i18n/errorText';

// Updates for the desktop window: the newest build of the latest GitHub release, downloaded with
// curl into the Downloads folder (the webview can't save files itself) and checked against the
// sha256 the backend recorded. Installing is left to the user: open the file or its folder. The
// Windows setup is the exception: opening it closes Sonare, and the setup installs over the old
// copy and opens the new one (installer/windows-setup.nsi).

export { APP_VERSION };

export const desktopPlatform = (): ReleasePlatform => (window.NL_OS === 'Windows' ? 'windows' : 'linux');

/**
 * The kinds of file this copy can update from, most wanted first: the kind it was installed as
 * (an AppImage knows its path, the .deb installs to /opt/sonare, the Windows setup leaves
 * uninstall.exe beside Sonare.exe), then the others.
 */
export const installFormats = async (): Promise<string[]> => {
  if (window.NL_OS === 'Windows') {
    const fromSetup = await filesystem
      .getStats(`${window.NL_PATH ?? '.'}/uninstall.exe`)
      .then(() => true)
      .catch(() => false);
    return fromSetup ? ['setup', 'exe', 'msi', 'zip'] : ['exe', 'setup', 'msi', 'zip'];
  }
  const appImage = await os.getEnv('APPIMAGE').catch(() => '');
  if (appImage) return ['appimage', 'tar.gz', 'deb', 'rpm'];
  if ((window.NL_PATH ?? '').startsWith('/opt/sonare')) return ['deb', 'rpm', 'appimage', 'tar.gz'];
  return ['tar.gz', 'appimage', 'deb', 'rpm'];
};

export interface UpdateCheck {
  /** The newest build for this computer (its notes are "What's new"), even if it is this one. */
  latest: AppRelease | null;
  /** `latest` when it is newer than this app, else null. */
  update: AppRelease | null;
}

/** The newest build, and whether it is an update for this one. */
export const checkForUpdate = async (): Promise<UpdateCheck> => {
  const { items } = await api.getReleases();
  const formats = await installFormats();
  return {
    latest: findLatest(items, desktopPlatform(), formats),
    update: findUpdate(items, desktopPlatform(), APP_VERSION, formats),
  };
};

const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** A file name the release may carry, made safe for any file system. */
const safeFileName = (name: string) =>
  [...name]
    .map((c) => (c.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(c) ? '_' : c))
    .join('')
    .replace(/^\.+/, '') || 'sonare-update';

/**
 * Download `release` into the Downloads folder and check it is the file that was uploaded.
 * `onProgress` gets 0..1 about twice a second. Resolves with the file's path.
 */
export const downloadUpdate = async (release: AppRelease, onProgress: (fraction: number) => void): Promise<string> => {
  const dir = (await os.getPath('downloads')).replace(/[/\\]+$/, '');
  const path = `${dir}/${safeFileName(release.fileName)}`;
  const part = `${path}.part`;
  const timer = setInterval(() => {
    filesystem
      .getStats(part)
      .then(({ size }) => onProgress(release.sizeBytes > 0 ? Math.min(1, size / release.sizeBytes) : 0))
      .catch(() => {});
  }, 500);
  try {
    await curlDownload(api.releaseDownloadUrl(release.id), part, release.sizeBytes);
    const hash = toHex(await crypto.subtle.digest('SHA-256', await filesystem.readBinaryFile(part)));
    if (release.sha256 && hash !== release.sha256.toLowerCase())
      throw new AppError('UPDATE_MISMATCH', "The download doesn't match the uploaded file. Try again.");
    await filesystem.remove(path).catch(() => {});
    await filesystem.move(part, path);
  } catch (err) {
    await filesystem.remove(part).catch(() => {});
    throw err;
  } finally {
    clearInterval(timer);
  }
  // An AppImage runs straight from the file once it may be executed.
  if (release.format === 'appimage') await os.execCommand(`chmod +x "${path}"`).catch(() => {});
  onProgress(1);
  return path;
};

/**
 * Open the downloaded file with the system (the installer, or the package manager). The Windows
 * setup can't replace a running Sonare.exe, so Sonare quits once the setup has started; the
 * setup opens the new version when it is done.
 */
export const openUpdate = async (path: string, format?: string): Promise<void> => {
  await os.open(path);
  if (format === 'setup') await app.exit();
};

/** Show the folder the update was saved to. */
export const showUpdateFolder = (path: string): Promise<void> => os.open(path.replace(/[/\\][^/\\]*$/, ''));
