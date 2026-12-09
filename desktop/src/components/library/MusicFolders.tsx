import React, { useState } from 'react';
import { os } from '@neutralinojs/lib';
import { useLocalLibrary, localLibrary } from '../../storage/local';
import { showToast } from '../../store/toasts';
import Button, { IconButton } from '../ui/Button';
import Icon from '../ui/Icon';
import { Switch } from '../ui/Switch';
import { EmptyState } from '../ui/EmptyState';
import { cn } from '../../lib/cn';
import { formatBytes } from '../../lib/format';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { errorText } from '../../i18n';

type LibT = TFunction<['library', 'common']>;

const scannedAgo = (ts: number, t: LibT) => {
  if (!ts) return t('folder.scannedAgo');
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return t('folder.scannedAgoJust');
  if (mins < 60) return t('folder.scannedAgoMin', { mins });
  const hours = Math.round(mins / 60);
  return hours < 24 ? t('folder.scannedAgoHour', { hours }) : new Date(ts).toLocaleDateString();
};

export const MusicFolders = () => {
  const { t } = useTranslation(['library', 'common']);
  const local = useLocalLibrary();
  const { ready, scanning } = local;
  // The downloads folder's saved name is English; it reads in the app language.
  const folders = local.folders.map((f) => (f.id === 'downloads' ? { ...f, name: t('folder.sonareDownloads') } : f));
  const [busy, setBusy] = useState(false);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      showToast({
        title: t('folder.failed', { label }),
        description: errorText(e),
        icon: 'info',
      });
    } finally {
      setBusy(false);
    }
  };

  const addFolder = () =>
    run(t('folder.adding'), async () => {
      const folder = await localLibrary.addFolder();
      if (folder) showToast({ title: t('folder.added', { name: folder.name }), icon: 'folder', variant: 'gold' });
    });

  const rescan = (id?: string) =>
    run(t('folder.rescanLabel'), async () => {
      const r = await localLibrary.rescan(id);
      showToast({
        title: t('folder.rescanned'),
        description: t('folder.rescanResult', { added: r.added, removed: r.removed }),
        icon: 'sync',
      });
    });

  const totalBytes = folders.reduce((n, f) => n + f.bytes, 0);
  const totalTracks = folders.filter((f) => f.included).reduce((n, f) => n + f.trackCount, 0);

  return (
    <div className="@container flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col @[600px]:flex-row @[600px]:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-title-l text-t1 font-bold">{t('folder.title')}</span>
          <span className="text-body-m text-t2">
            {folders.length > 0
              ? t('folder.songsAcross', { count: totalTracks, folders: folders.length, bytes: formatBytes(totalBytes) })
              : t('folder.choose')}
          </span>
        </div>
        <div className="flex items-center gap-2.5 flex-none">
          <Button variant="out" icon="plus" onClick={addFolder} disabled={busy || !!scanning}>
            {t('folder.add')}
          </Button>
          {folders.length > 0 && (
            <Button variant="gold" icon="sync" onClick={() => rescan()} disabled={busy || !!scanning}>
              {t('folder.scan')}
            </Button>
          )}
        </div>
      </div>

      {/* Scanning status banner */}
      {scanning && (
        <div className="surf2 flex flex-col gap-2.5 p-4 rounded-xl border border-ln2" role="status">
          <div className="flex items-center justify-between">
            <span className="text-body-m text-t1 font-medium">{t('folder.scanning')}</span>
            <span className="text-mono-s text-gold">
              {t('folder.scanProgress', { done: scanning.done, total: scanning.total })}
            </span>
          </div>
          <span className="track track-gold h-2 rounded-full overflow-hidden">
            <i style={{ width: `${scanning.total ? (scanning.done / scanning.total) * 100 : 0}%` }} />
          </span>
        </div>
      )}

      {!ready ? (
        <div className="flex flex-col gap-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="surf2 h-20 rounded-xl bg-s4" />
          ))}
        </div>
      ) : folders.length > 0 ? (
        <div className="flex flex-col gap-6">
          {/* Storage overview row */}
          <div className="grid grid-cols-1 @[840px]:grid-cols-3 gap-4">
            <div className="@[840px]:col-span-2 surf flex flex-col p-5 gap-3.5 rounded-2xl">
              <div className="flex items-center justify-between">
                <div className="flex flex-col gap-0.5">
                  <span className="text-title-m text-t1 font-semibold">{t('folder.storage')}</span>
                  <span className="text-body-s text-t3">
                    {t('folder.storageDesc', {
                      bytes: formatBytes(totalBytes),
                      folders: folders.length,
                      tracks: totalTracks,
                    })}
                  </span>
                </div>
              </div>
              <span className="track track-gold h-2.5 rounded-full overflow-hidden">
                <i style={{ width: `${Math.min(100, Math.max(8, (totalTracks / 2000) * 100))}%` }} />
              </span>
              <div className="flex flex-wrap items-center gap-5 pt-1">
                {folders.slice(0, 4).map((f, i) => {
                  const colors = ['var(--gold)', 'var(--blue)', 'var(--acc)', 'var(--t4)'];
                  return (
                    <span key={f.id} className="flex items-center gap-2">
                      <i className="dot" style={{ background: colors[i % colors.length] }} />
                      <span className="text-body-s text-t2 truncate max-w-[120px]">{f.name}</span>
                      <span className="text-body-s text-t3 font-mono">{formatBytes(f.bytes)}</span>
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="empty p-4 @[480px]:p-5 rounded-2xl border-gold/30 bg-goldbg/20 justify-center">
              <span className="empty-ic w-10 h-10 rounded-full bg-gold/15 text-gold flex items-center justify-center mb-1">
                <Icon name="download" size={20} />
              </span>
              <span className="text-title-m text-gold font-semibold">{t('folder.localFormatsTitle')}</span>
              <span className="text-body-s text-t2">{t('folder.localFormats')}</span>
            </div>
          </div>

          {/* Folders List */}
          <div className="flex flex-col gap-3">
            <span className="text-title-l text-t1 font-bold">{t('folder.scannedFolders')}</span>

            {/* Desktop Table View */}
            <div className="surf flex flex-col rounded-2xl divide-y divide-ln overflow-hidden">
              {/* Header row on wide screens */}
              <div className="hidden @[680px]:grid grid-cols-[36px_minmax(0,1.8fr)_minmax(0,2.2fr)_80px_80px_100px_140px] gap-4 items-center px-5 py-3 text-label-s text-t3 font-semibold uppercase tracking-wider bg-s0/50">
                <span></span>
                <span>{t('folder.colFolder')}</span>
                <span>{t('folder.colPath')}</span>
                <span className="text-right">{t('folder.colSongs')}</span>
                <span className="text-right">{t('folder.colSize')}</span>
                <span>{t('folder.colLastScan')}</span>
                <span className="text-right">{t('folder.colActions')}</span>
              </div>

              {/* Rows */}
              {folders.map((folder) => (
                <div
                  key={folder.id}
                  className="flex flex-col @[680px]:grid @[680px]:grid-cols-[36px_minmax(0,1.8fr)_minmax(0,2.2fr)_80px_80px_100px_140px] gap-3 @[680px]:gap-4 items-start @[680px]:items-center px-4 @[480px]:px-5 py-3.5 hover:bg-s2/50 transition-colors"
                >
                  <span className={cn('icobox', folder.included ? 'icobox-gold' : '')}>
                    <Icon name={folder.id === 'downloads' ? 'download' : 'folder'} size={18} />
                  </span>

                  <div className="flex flex-col min-w-0">
                    <span className={cn('text-body-m font-medium truncate', folder.included ? 'text-t1' : 'text-t3')}>
                      {folder.name}
                    </span>
                    <span className="@[680px]:hidden text-mono-s text-t3 truncate">{folder.path}</span>
                  </div>

                  <span className="hidden @[680px]:block text-mono-s text-t3 truncate">{folder.path}</span>

                  <span className="hidden @[680px]:block text-mono-s text-t2 text-right">
                    {folder.trackCount.toLocaleString()}
                  </span>

                  <span className="hidden @[680px]:block text-mono-s text-t2 text-right">
                    {formatBytes(folder.bytes)}
                  </span>

                  <span className="hidden @[680px]:block text-body-s text-t3">{scannedAgo(folder.lastScanAt, t)}</span>

                  <div className="flex items-center justify-between @[680px]:justify-end w-full @[680px]:w-auto gap-2 pt-2 @[680px]:pt-0 border-t @[680px]:border-t-0 border-ln">
                    <span className="@[680px]:hidden text-body-s text-t3 font-mono">
                      {t('common:count.songs', { count: folder.trackCount })} · {formatBytes(folder.bytes)}
                    </span>
                    <div className="flex items-center gap-1.5 ml-auto">
                      <IconButton
                        icon="external"
                        label={t('folder.open')}
                        size={28}
                        onClick={() => void os.open(`file://${folder.path}`)}
                      />
                      <IconButton
                        icon="sync"
                        label={t('folder.rescan', { name: folder.name })}
                        size={28}
                        disabled={busy || !!scanning}
                        onClick={() => rescan(folder.id)}
                      />
                      {folder.id !== 'downloads' && (
                        <IconButton
                          icon="trash"
                          label={t('folder.remove', { name: folder.name })}
                          size={28}
                          className="hover:text-red"
                          onClick={() => void localLibrary.removeFolder(folder.id)}
                        />
                      )}
                      <Switch
                        variant="gold"
                        checked={folder.included}
                        onCheckedChange={(included) => void localLibrary.setIncluded(folder.id, included)}
                        aria-label={
                          folder.included
                            ? t('folder.excluded', { name: folder.name })
                            : t('folder.include', { name: folder.name })
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <span className="text-body-s text-t4 pl-1">{t('folder.removeNote')}</span>
          </div>
        </div>
      ) : (
        <EmptyState
          icon="folder"
          title={t('folder.noFolders')}
          description={t('folder.noFoldersDesc')}
          action={
            <Button variant="gold" icon="plus" onClick={addFolder}>
              {t('folder.add')}
            </Button>
          }
        />
      )}
    </div>
  );
};

export default MusicFolders;
