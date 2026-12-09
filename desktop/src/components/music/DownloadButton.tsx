import React from 'react';
import { Link } from 'react-router-dom';
import Button from '../ui/Button';
import { CAPS } from '../../lib/caps';
import { downloads, useDownloads } from '../../storage/downloads';
import { showToast } from '../../store/toasts';
import type { Track } from '../../types';
import { confirmDialog } from '../../store/dialogs';
import { useTranslation } from 'react-i18next';

/**
 * Download for a set of tracks (FLOWS M06 / D06): album, playlist, top result.
 * Songs join the download queue (storage/downloads.ts); progress shows here and on the
 * Downloads screen. Hidden while offline - there is nothing to download from.
 */
const DownloadButton = ({ tracks, offline }: { tracks: Track[]; offline: boolean }) => {
  const { byId } = useDownloads();
  const { t } = useTranslation(['library', 'common']);

  if (!CAPS.downloads) return null;
  const server = tracks.filter((t) => t.source !== 'local');
  if (server.length === 0) return null;

  const mine = server.map((t) => byId.get(t.id));
  const done = mine.filter((d) => d?.status === 'done').length;
  const active = mine.filter((d) => d?.status === 'queued' || d?.status === 'downloading').length;
  const all = done === server.length;

  const downloadAll = async () => {
    await downloads.enqueue(server);
    const left = server.length - done;
    showToast({
      title: t('download.added'),
      description: server.length === 1 ? server[0].title : t('common:count.songs', { count: left }),
      icon: 'download',
      variant: 'gold',
    });
  };

  const removeAll = async () => {
    const ok = await confirmDialog({
      title: t('download.deleteConfirm', { count: server.length }),
      description: t('download.deleteDesc'),
      confirmLabel: t('common:actions.delete'),
      danger: true,
    });
    if (!ok) return;
    const kept = await downloads.removeMany(server.map((t) => t.id));
    showToast(
      kept
        ? {
            title: t('download.allRemoved'),
            description: t('download.keptNote', { count: kept }),
            icon: 'info',
          }
        : { title: t('download.allDeleted'), icon: 'trash' },
    );
  };

  if (active > 0) {
    return (
      <Link to="/downloads" className="no-underline">
        <Button variant="out" icon="loader" className="[&_svg]:animate-spin">
          {t('download.progressCount', { done, total: server.length })}
        </Button>
      </Link>
    );
  }
  if (all) {
    return (
      <Button variant="gold" icon="check" onClick={removeAll} data-tip={t('download.deleteAllTip')}>
        {t('download.downloaded')}
      </Button>
    );
  }
  if (offline) return null;
  return (
    <Button variant="out" icon="download" onClick={downloadAll}>
      {done > 0 ? t('download.more', { count: server.length - done }) : t('action.download')}
    </Button>
  );
};
export default DownloadButton;
