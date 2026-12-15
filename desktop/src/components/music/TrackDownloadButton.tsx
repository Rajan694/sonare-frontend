import { CAPS } from '../../lib/caps';
import { cn } from '../../lib/cn';
import { downloadProgress, downloads, useDownload } from '../../storage/downloads';
import { useModeStore } from '../../store/modeContext';
import { showToast } from '../../store/toasts';
import { IconButton } from '../ui/Button';
import Icon from '../ui/Icon';
import type { Track } from '../../types';
import { confirmDialog } from '../../store/dialogs';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

export const startTrackDownload = async (track: Track): Promise<void> => {
  await downloads.enqueue([track]);
  showToast({
    title: i18n.t('library:toast.addedToDownloads'),
    description: track.title,
    icon: 'download',
    variant: 'gold',
  });
};

export const deleteTrackDownload = async (track: Track): Promise<void> => {
  const { fileDeleted, reason } = await downloads.remove(track.id);
  showToast(
    fileDeleted
      ? { title: i18n.t('library:toast.downloadDeleted'), description: track.title, icon: 'trash' }
      : { title: i18n.t('library:toast.removedFromDownloads'), description: reason, icon: 'info' },
  );
};

/**
 * One track's download control for the players: Download → progress ring (click pauses)
 * → gold check (click deletes, after asking). Paused or failed shows Resume. Nothing for
 * local files, or for a song with no download while offline.
 */
const TrackDownloadButton = ({
  track,
  size = 32,
  className,
}: {
  track: Track;
  size?: 32 | 40 | 44;
  className?: string;
}) => {
  const download = useDownload(track.id);
  const { mode } = useModeStore();
  const { t } = useTranslation(['library', 'common']);

  if (!CAPS.downloads || track.source === 'local') return null;

  if (download?.status === 'done') {
    return (
      <IconButton
        icon="check"
        label={t('download.downloadedDelete')}
        tip={t('download.downloaded')}
        size={size}
        className={cn(className, 'text-goldtx')}
        onClick={async () => {
          const ok = await confirmDialog({
            title: t('download.deleteOneConfirm'),
            description: t('download.removedFromFolder', { title: track.title }),
            confirmLabel: t('common:actions.delete'),
            danger: true,
          });
          if (ok) void deleteTrackDownload(track);
        }}
      />
    );
  }

  if (download?.status === 'queued' || download?.status === 'downloading') {
    const ratio = downloadProgress(download) ?? 0;
    const pct = Math.round(ratio * 100);
    const box = { 32: 'w-8 h-8', 40: 'w-10 h-10', 44: 'w-11 h-11' }[size];
    const ring = size - 8;
    const r = ring / 2 - 1.5;
    const circ = 2 * Math.PI * r;
    return (
      <button
        className={cn('ib relative', box, className, 'text-goldtx')}
        aria-label={t('download.progressPause', { pct })}
        data-tip={download.status === 'queued' ? t('download.waiting') : t('download.progress', { pct })}
        onClick={() => void downloads.pause(track.id)}
      >
        <svg width={ring} height={ring} className="absolute -rotate-90" aria-hidden>
          <circle cx={ring / 2} cy={ring / 2} r={r} fill="none" stroke="var(--color-ln2)" strokeWidth={2} />
          <circle
            cx={ring / 2}
            cy={ring / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - ratio)}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <Icon name="pause" size={size <= 32 ? 10 : 12} />
      </button>
    );
  }

  if (download) {
    return (
      <IconButton
        icon="download"
        label={download.status === 'failed' ? t('download.retry') : t('download.resume')}
        size={size}
        className={cn(className, 'text-goldtx')}
        onClick={() => void downloads.resume(track.id)}
      />
    );
  }

  if (mode === 'offline') return null;
  return (
    <IconButton
      icon="download"
      label={t('action.download')}
      size={size}
      className={className}
      onClick={() => void startTrackDownload(track)}
    />
  );
};
export default TrackDownloadButton;
