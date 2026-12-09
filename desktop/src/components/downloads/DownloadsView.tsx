import React, { useEffect, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { CAPS } from '../../lib/caps';
import { cn } from '../../lib/cn';
import { formatBytes, formatDate } from '../../lib/format';
import { downloads, downloadProgress, useDownloads, type DownloadItem } from '../../storage/downloads';
import { getLocation, loadLocation, subscribeLocation } from '../../storage/downloadTargets';
import { showPathInFolder, useLocalLibrary } from '../../storage/local';
import { usePlayerStore } from '../../store/playerContext';
import { useModeStore } from '../../store/modeContext';
import { showToast } from '../../store/toasts';
import Artwork, { trackArtwork } from '../music/Artwork';
import Button, { IconButton } from '../ui/Button';
import Icon from '../ui/Icon';
import { EmptyState } from '../ui/EmptyState';
import { confirmDialog } from '../../store/dialogs';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

type LibT = TFunction<['library', 'common']>;

/**
 * Downloads list and manager (desktop and web build): in-progress items with
 * pause / resume / delete, and completed downloads.
 */

const sizeLine = (d: DownloadItem, t: LibT): string => {
  const pct = downloadProgress(d);
  if (d.totalBytes > 0)
    return t('library:download.sizeLine', {
      received: formatBytes(d.receivedBytes),
      total: formatBytes(d.totalBytes),
      pct: Math.round((pct ?? 0) * 100),
    });
  return d.receivedBytes > 0 ? formatBytes(d.receivedBytes) : '';
};

const statusLine = (d: DownloadItem, t: LibT): string => {
  const size = sizeLine(d, t);
  switch (d.status) {
    case 'queued':
      return size ? t('download.state.waitingSize', { size }) : t('download.state.waiting');
    case 'downloading':
      return size || t('download.starting');
    case 'paused':
      return d.error ?? (size ? t('download.state.pausedSize', { size }) : t('download.paused'));
    case 'failed':
      return d.error ? t('download.state.failedReason', { reason: d.error }) : t('download.state.failed');
    default:
      return '';
  }
};

const fileLine = (d: DownloadItem): string => {
  const parts = [
    d.codec && d.bitrateKbps ? `${d.codec} ${d.bitrateKbps} kbps` : d.codec,
    d.totalBytes ? formatBytes(d.totalBytes) : null,
    d.completedAt ? formatDate(new Date(d.completedAt)) : null,
  ];
  return parts.filter(Boolean).join(' · ');
};

const confirmDelete = async (items: DownloadItem[], t: LibT) => {
  const done = items.filter((d) => d.status === 'done');
  const note =
    done.length === 0
      ? ''
      : done.every((d) => d.target === 'browser')
        ? t('library:download.browserNote')
        : t('library:download.fileNote');
  const ok = await confirmDialog({
    title:
      items.length === 1
        ? t('library:download.deleteOneTitle', { title: items[0].title })
        : t('library:download.deleteManyTitle', { count: items.length }),
    description: note.trim() || undefined,
    confirmLabel: t('library:download.confirmDelete'),
    danger: true,
  });
  if (!ok) return;
  let kept = 0;
  let reason: string | undefined;
  for (const d of items) {
    const r = await downloads.remove(d.id);
    if (!r.fileDeleted && d.status === 'done') {
      kept++;
      reason = r.reason;
    }
  }
  if (kept === 0)
    showToast({
      title: items.length === 1 ? t('library:download.deleted') : t('library:download.allDeleted'),
      icon: 'trash',
    });
  else if (items.length === 1) showToast({ title: t('library:download.removed'), description: reason, icon: 'info' });
  else
    showToast({
      title: t('library:download.allRemoved'),
      description: t('library:download.keptNote', { count: kept }),
      icon: 'info',
    });
};

const saveAgain = async (d: DownloadItem, t: LibT) => {
  if (!(await downloads.saveAgain(d.id))) {
    showToast({
      title: t('library:download.removeFailed'),
      description: t('library:download.removeFailedDesc'),
      icon: 'info',
    });
  }
};

const Row = ({
  d,
  index,
  children,
  sub,
  subClass,
}: {
  d: DownloadItem;
  index: number;
  children: React.ReactNode;
  sub: React.ReactNode;
  subClass?: string;
}) => {
  return (
    <div className="flex items-center gap-3 px-3 @[480px]:px-4 py-2.5 min-h-[62px] hover:bg-s2/50 transition-colors">
      <Artwork
        src={trackArtwork({ id: d.id, source: 'server', thumbnail: d.thumbnail })}
        alt={d.title}
        variant={`a${(index % 12 || 12) as 1}`}
        size={44}
        radius="sm"
      />
      <div className="flex flex-col gap-1 grow min-w-0">
        <span className="text-title-m text-t1 font-medium truncate">{d.title}</span>
        <span className="text-body-s text-t2 truncate">{d.artist}</span>
        <div className={cn('text-body-s truncate', subClass ?? 'text-t3')}>{sub}</div>
      </div>
      <div className="flex items-center gap-1 flex-none">{children}</div>
    </div>
  );
};

export interface DownloadsViewProps {
  embedded?: boolean;
}

export const DownloadsView = ({ embedded = false }: DownloadsViewProps) => {
  const { t } = useTranslation(['library', 'common']);
  const { ready, items } = useDownloads();
  const local = useLocalLibrary();
  const { playTrack, currentTrack } = usePlayerStore();
  const { mode } = useModeStore();
  useEffect(() => {
    void loadLocation();
  }, []);
  const location = useSyncExternalStore(subscribeLocation, getLocation);

  const active = items.filter((d) => d.status !== 'done');
  const done = items.filter((d) => d.status === 'done');
  const running = active.filter((d) => d.status === 'queued' || d.status === 'downloading');
  const stopped = active.filter((d) => d.status === 'paused' || d.status === 'failed');
  const doneBytes = done.reduce((n, d) => n + d.totalBytes, 0);

  /** Desktop plays downloads from disk; a file that vanished is marked instead. */
  const missing = (d: DownloadItem) => CAPS.offlineDownloads && local.ready && !local.downloads.has(d.id);
  const playable = (d: DownloadItem) => mode === 'online' || !missing(d);

  const play = (d: DownloadItem) => {
    const queue = done.filter(playable).map(downloads.toTrack);
    const track = queue.find((t) => t.id === d.id);
    if (track) playTrack(track, queue);
  };

  const where = location.kind === 'browser' ? t('library:download.browserFolder') : location.label;

  return (
    <div
      className={cn(
        '@container flex flex-col gap-6 overflow-y-auto',
        embedded ? 'px-4 @[480px]:px-8 pb-8 flex-1' : 'p-4 @[480px]:p-8 h-full bg-bg',
      )}
    >
      <div className="flex flex-col @[600px]:flex-row @[600px]:items-center justify-between gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          {!embedded && (
            <h1 className="phone-shell-hide text-display-s @[600px]:text-display-m text-t1 font-bold tracking-tight">
              {t('library:downloads.title')}
            </h1>
          )}
          <span className="text-body-m text-t2 truncate" title={location.label}>
            {t('library:downloads.all', { count: done.length })}
            {doneBytes > 0 && ` · ${formatBytes(doneBytes)}`} · {t('library:downloads.savingTo', { where })} ·{' '}
            <Link to="/settings?section=downloads" className="text-acc no-underline hover:underline">
              {t('library:downloads.change')}
            </Link>
          </span>
        </div>
        <div className="flex items-center gap-2.5 flex-none">
          {running.length > 0 && (
            <Button variant="out" icon="pause" onClick={() => void downloads.pauseAll()}>
              {t('library:downloads.pauseAll')}
            </Button>
          )}
          {stopped.length > 0 && (
            <Button variant="gold" icon="play" onClick={() => void downloads.resumeAll()}>
              {t('library:downloads.resumeAll')}
            </Button>
          )}
        </div>
      </div>

      {!ready ? (
        <div className="flex flex-col gap-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="surf2 h-16 rounded-xl bg-s4" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon="download"
          title={t('library:downloads.empty')}
          description={
            CAPS.offlineDownloads ? t('library:downloads.emptyDesc') : t('library:downloads.emptyDescBrowser')
          }
        />
      ) : (
        <>
          {active.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-title-l text-t1 font-bold">{t('library:downloads.inProgress')}</span>
                <span className="text-body-s text-t3">
                  {t('library:downloads.active', { running: running.length, stopped: stopped.length })}
                </span>
              </div>
              <div className="surf flex flex-col rounded-2xl divide-y divide-ln overflow-hidden">
                {active.map((d, i) => {
                  const pct = downloadProgress(d);
                  return (
                    <Row
                      key={d.id}
                      d={d}
                      index={i + 1}
                      subClass={d.status === 'failed' ? 'text-red' : undefined}
                      sub={
                        <span className="flex flex-col gap-1.5">
                          <span className="truncate">{statusLine(d, t)}</span>
                          {d.status !== 'failed' && (
                            <span
                              className={cn(
                                'track track-thin max-w-[420px]',
                                d.status === 'downloading' ? '' : 'track-gold opacity-70',
                              )}
                            >
                              <i style={{ width: `${Math.round((pct ?? 0) * 100)}%` }} />
                            </span>
                          )}
                        </span>
                      }
                    >
                      {d.status === 'queued' || d.status === 'downloading' ? (
                        <IconButton
                          icon="pause"
                          label={t('library:downloads.pauseTitle', { title: d.title })}
                          tip={t('library:downloads.pause')}
                          size={32}
                          onClick={() => void downloads.pause(d.id)}
                        />
                      ) : (
                        <IconButton
                          icon={d.status === 'failed' ? 'sync' : 'play'}
                          label={
                            d.status === 'failed'
                              ? t('library:downloads.retryTitle', { title: d.title })
                              : t('library:downloads.resumeTitle', { title: d.title })
                          }
                          tip={d.status === 'failed' ? t('library:downloads.retry') : t('library:downloads.resume')}
                          size={32}
                          onClick={() => void downloads.resume(d.id)}
                        />
                      )}
                      <IconButton
                        icon="close"
                        label={t('library:downloads.cancelTitle', { title: d.title })}
                        tip={t('library:downloads.cancelDelete')}
                        size={32}
                        onClick={() => void confirmDelete([d], t)}
                      />
                    </Row>
                  );
                })}
              </div>
            </div>
          )}

          {done.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-title-l text-t1 font-bold">{t('library:downloads.downloaded')}</span>
                <Button variant="ghost" size="sm" icon="trash" onClick={() => void confirmDelete(done, t)}>
                  {t('library:downloads.deleteAll')}
                </Button>
              </div>
              <div className="surf flex flex-col rounded-2xl divide-y divide-ln overflow-hidden">
                {done.map((d, i) => {
                  const gone = missing(d);
                  return (
                    <Row
                      key={d.id}
                      d={d}
                      index={i + 1}
                      subClass={gone ? 'text-gold' : undefined}
                      sub={
                        gone
                          ? t('library:downloads.fileMissing')
                          : d.target === 'browser'
                            ? `${fileLine(d)} · ${t('library:downloads.savedByBrowser')}`
                            : fileLine(d)
                      }
                    >
                      <IconButton
                        icon={currentTrack?.id === d.id ? 'music' : 'play'}
                        label={t('library:row.play', { title: d.title })}
                        tip={t('common:actions.play')}
                        size={32}
                        disabled={!playable(d)}
                        onClick={() => play(d)}
                      />
                      {d.target === 'native' && d.path && !gone && (
                        <IconButton
                          icon="folder"
                          label={t('library:downloads.showInFolderTitle', { title: d.title })}
                          tip={t('library:downloads.showInFolder')}
                          size={32}
                          onClick={() => void showPathInFolder(d.path!)}
                        />
                      )}
                      {d.target === 'browser' && d.copyKept && (
                        <IconButton
                          icon="download"
                          label={t('library:downloads.saveAgainTitle', { title: d.title })}
                          tip={t('library:downloads.saveAgain')}
                          size={32}
                          onClick={() => void saveAgain(d, t)}
                        />
                      )}
                      <IconButton
                        icon="trash"
                        label={t('library:downloads.deleteTitle', { title: d.title })}
                        tip={t('common:actions.delete')}
                        size={32}
                        className="hover:text-red"
                        onClick={() => void confirmDelete([d], t)}
                      />
                    </Row>
                  );
                })}
              </div>
              {done.some((d) => d.target === 'browser') && (
                <span className="text-body-s text-t4 pl-1">
                  <Icon name="info" size={12} className="inline -mt-0.5 mr-1" />
                  {t('library:downloads.browserNote')}
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default DownloadsView;
