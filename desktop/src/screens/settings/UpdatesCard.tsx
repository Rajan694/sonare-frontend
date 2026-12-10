import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '../../store';
import { Row } from './Row';
import Button from '../../components/ui/Button';
import { checkForUpdates, downloadAppUpdate } from '../../store/updateSlice';
import { releaseNotesDialog } from '../../store/dialogs';
import { openUpdate, showUpdateFolder } from '../../storage/appUpdate';
import type { AppRelease } from '../../types';
import { formatBytes } from '../../lib/format';
import { APP_VERSION } from '../../lib/buildInfo';
import { useModeStore } from '../../store/modeContext';

const FORMAT_LABELS: Record<string, string> = {
  apk: 'APK',
  appimage: 'AppImage',
  deb: '.deb',
  'tar.gz': '.tar.gz',
  exe: '.exe',
  setup: 'setup.exe',
};

/**
 * The desktop window's update check: compares this app's version with the latest GitHub
 * release (GET /releases) and downloads a newer one into the Downloads folder
 * (store/updateSlice.ts). The web build has no downloads here: the intro page at / offers them.
 */
export const UpdatesCard = () => {
  const { t } = useTranslation(['settings', 'common']);
  const dispatch = useAppDispatch();
  const update = useAppSelector((s) => s.update);
  const { mode } = useModeStore();
  const online = mode !== 'offline';

  // Look once each time About opens (a finished or running download is kept).
  useEffect(() => {
    if (online) void dispatch(checkForUpdates());
  }, [dispatch, online]);

  const { status, release, latest, progress, path, error } = update;
  const fileKind = release ? (FORMAT_LABELS[release.format] ?? release.format) : '';

  // The changes, with the download one click away when there is a newer build.
  const showChanges = async (of: AppRelease) => {
    const canDownload = of === release && (status === 'available' || status === 'error');
    if ((await releaseNotesDialog(of, canDownload ? t('about.download', { format: fileKind }) : null)) && canDownload) {
      void dispatch(downloadAppUpdate(of));
    }
  };
  const whatsNew = (of: AppRelease | null) =>
    of && (
      <Button variant="out" size="sm" onClick={() => void showChanges(of)}>
        {t('about.whatsNew')}
      </Button>
    );
  const checkAgain = (
    <Button variant="out" size="sm" onClick={() => void dispatch(checkForUpdates())}>
      {t('about.checkAgain')}
    </Button>
  );

  let row: React.ReactNode;
  if (!online) {
    row = <Row icon="wifi-off" label={t('about.updatesNeedOnline')} desc={t('about.updatesNeedOnlineDescription')} />;
  } else if (status === 'checking' || status === 'idle') {
    row = <Row icon="loader" label={t('about.checkingForUpdates')} />;
  } else if (status === 'current') {
    // On the latest release: its notes are this version's. Ahead of it (a local run): none.
    const onLatest = latest?.version === APP_VERSION;
    row = (
      <Row
        icon="check"
        label={onLatest ? t('about.onLatestVersion') : t('about.upToDate')}
        desc={t('about.versionIsNewest', { version: APP_VERSION })}
      >
        <span className="flex items-center gap-2 flex-none">
          {onLatest && whatsNew(latest)}
          {checkAgain}
        </span>
      </Row>
    );
  } else if (status === 'dev' && latest) {
    row = (
      <Row icon="info" label={t('about.devBuild')} desc={t('about.devBuildDescription', { version: latest.version })}>
        <span className="flex items-center gap-2 flex-none">
          {whatsNew(latest)}
          {checkAgain}
        </span>
      </Row>
    );
  } else if (status === 'available' && release) {
    row = (
      <Row
        icon="download"
        label={t('about.updateAvailable', { version: release.version })}
        desc={t('about.updateAvailableDescription', { version: release.version, size: formatBytes(release.sizeBytes) })}
      >
        <span className="flex items-center gap-2 flex-none">
          {whatsNew(release)}
          <Button variant="acc" size="sm" onClick={() => void dispatch(downloadAppUpdate(release))}>
            {t('about.download', { format: fileKind })}
          </Button>
        </span>
      </Row>
    );
  } else if (status === 'downloading' && release) {
    row = (
      <Row
        icon="loader"
        label={t('about.downloading', { version: release.version })}
        desc={t('about.downloadProgress', {
          progress: Math.round(progress * 100),
          size: formatBytes(release.sizeBytes),
        })}
      >
        <span
          className="w-24 h-1.5 rounded-full bg-s3 overflow-hidden flex-none"
          role="progressbar"
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('about.downloadProgressLabel')}
        >
          <span className="block h-full bg-acc" style={{ width: `${progress * 100}%` }} />
        </span>
      </Row>
    );
  } else if (status === 'downloaded' && release && path) {
    row = (
      <Row
        icon="check"
        label={t('about.downloaded', { version: release.version })}
        desc={
          release.format === 'setup'
            ? t('about.downloadedSetupDescription', { path })
            : t('about.downloadedDescription', { path })
        }
      >
        <span className="flex items-center gap-2 flex-none">
          {whatsNew(release)}
          <Button variant="out" size="sm" onClick={() => void showUpdateFolder(path)}>
            {t('about.showInFolder')}
          </Button>
          <Button variant="acc" size="sm" onClick={() => void openUpdate(path, release.format)}>
            {release.format === 'setup' ? t('about.installUpdate') : t('about.openUpdate')}
          </Button>
        </span>
      </Row>
    );
  } else {
    row = (
      <Row
        icon="info"
        label={release ? t('about.couldNotDownloadUpdate') : t('about.couldNotCheckUpdates')}
        desc={error ?? undefined}
      >
        <Button
          variant="out"
          size="sm"
          onClick={() => void (release ? dispatch(downloadAppUpdate(release)) : dispatch(checkForUpdates()))}
        >
          {t('about.tryAgain')}
        </Button>
      </Row>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-overline text-t3 pl-1">{t('about.updates')}</span>
      <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">{row}</div>
    </div>
  );
};
