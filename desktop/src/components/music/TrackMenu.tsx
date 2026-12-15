import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cn } from '../../lib/cn';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, MenuItem } from '../ui/Menu';
import { glass } from '../../styles/themes/glass';
import { brutal } from '../../styles/themes/brutal';
import Icon from '../ui/Icon';
import { transition } from '../../lib/motion';
import { useLayout } from '../../lib/layout';
import { usePlayerStore } from '../../store/playerContext';
import { showToast } from '../../store/toasts';
import { useMyPlaylists, useLibraryAlbums, useSavedPlaylists, notifyPlaylistsChanged } from '../../api/hooks';
import { fetchAllPages } from '../../../../shared/api/pages';
import { api } from '../../api/api';
import { requireAccount } from '../../api/accountGate';
import { isAuthenticated } from '../../api/auth';
import { useFavourite } from '../../api/favourites';
import type { Track, Album, Playlist } from '../../types';
import { CAPS } from '../../lib/caps';
import { localLibrary } from '../../storage/local';
import { downloads, useDownload } from '../../storage/downloads';
import { useModeStore } from '../../store/modeContext';
import { deleteTrackDownload, startTrackDownload } from './TrackDownloadButton';
import { addTracksWithToast, createPlaylistWithPrompt, renamePlaylistWithPrompt } from '../../api/newPlaylist';
import { addToPlaylistDialog, confirmDialog } from '../../store/dialogs';
import { useTranslation } from 'react-i18next';

/**
 * One context menu for every track list (FLOWS §3 D05): right-click a row, or press its
 * "more" button. A module-level store keeps rows free of menu state. The same menu serves
 * the user's own playlists, adding "Delete playlist".
 */

export interface CollectionTarget {
  kind: 'album' | 'playlist';
  id: string;
  title: string;
  raw?: Album | Playlist;
  loadTracks?: () => Promise<Track[]>;
}

interface MenuTarget {
  tracks: Track[];
  /** One of the user's playlists: the menu ends with "Delete playlist". */
  playlist?: { id: string; name: string };
  collection?: CollectionTarget;
  x: number;
  y: number;
}

let target: MenuTarget | null = null;
/** The control that opened the menu: closing gives it focus back. */
let opener: HTMLElement | null = null;
const listeners = new Set<() => void>();

const set = (next: MenuTarget | null) => {
  target = next;
  for (const l of listeners) l();
};

/** The "more" button (or row) that opened the menu; a right-click row may not take focus itself. */
const rememberOpener = (e: React.MouseEvent) => {
  const active = document.activeElement;
  opener = active instanceof HTMLElement && active !== document.body ? active : (e.currentTarget as HTMLElement);
};

/** Open for an album or playlist (a search result) whose songs aren't loaded yet. */
export const openCollectionMenu = (collection: CollectionTarget, e: React.MouseEvent): void => {
  e.preventDefault();
  e.stopPropagation();
  rememberOpener(e);
  if (e.type === 'contextmenu') {
    set({ tracks: [], collection, x: e.clientX, y: e.clientY });
  } else {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    set({ tracks: [], collection, x: r.right, y: r.bottom + 4 });
  }
};

/** Open at the pointer (right-click) or under the clicked button. */
export const openTrackMenu = (
  tracks: Track | Track[],
  e: React.MouseEvent,
  playlist?: MenuTarget['playlist'],
): void => {
  e.preventDefault();
  e.stopPropagation();
  const list = Array.isArray(tracks) ? tracks : [tracks];
  if (list.length === 0 && !playlist) return;
  rememberOpener(e);
  if (e.type === 'contextmenu') {
    set({ tracks: list, playlist, x: e.clientX, y: e.clientY });
  } else {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    set({ tracks: list, playlist, x: r.right, y: r.bottom + 4 });
  }
};

/** A playlist whose tracks aren't loaded (sidebar, playlist cards): only playlist actions. */
export const openPlaylistMenu = (playlist: { id: string; name: string }, e: React.MouseEvent): void => {
  openTrackMenu([], e, playlist);
};

export const closeTrackMenu = (): void => {
  set(null);
};

const TrackMenu = () => {
  const current = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => target,
  );
  const location = useLocation();
  const wasOpen = useRef(false);

  useEffect(() => {
    closeTrackMenu();
  }, [location.pathname]);

  // Closing hands focus back to the control that opened the menu.
  useEffect(() => {
    if (wasOpen.current && !current && opener?.isConnected && document.hasFocus()) opener.focus();
    wasOpen.current = !!current;
  }, [current]);

  return (
    <AnimatePresence>{current && <OpenMenu key={`${current.x},${current.y}`} target={current} />}</AnimatePresence>
  );
};
export default TrackMenu;

const OpenMenu = ({ target }: { target: MenuTarget }) => {
  const navigate = useNavigate();
  const location = useLocation();
  // Phone: a bottom sheet that slides up, like the queue. Wider windows: a floating menu.
  const phone = useLayout() === 'phone';
  const { playNext, enqueue } = usePlayerStore();
  const { data: playlists } = useMyPlaylists();
  const { mode } = useModeStore();
  const { t } = useTranslation(['library', 'common']);
  const [picking, setPicking] = useState(false);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: target.x, top: target.y });

  const { tracks, playlist, collection } = target;
  const [loadedTracks, setLoadedTracks] = useState<Track[]>(tracks);
  const effectiveTracks = loadedTracks.length > 0 ? loadedTracks : tracks;
  const single = effectiveTracks.length === 1 ? effectiveTracks[0] : null;
  const { favourite, toggle: toggleFavourite } = useFavourite(single);
  const download = useDownload(single?.id ?? '');

  // Keep the menu on screen; anchor it to the left of the pointer near the right edge.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(target.x, window.innerWidth - width - 8)),
      top: Math.max(8, Math.min(target.y, window.innerHeight - height - 8)),
    });
  }, [target.x, target.y, picking, loading]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeTrackMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTrackMenu();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', closeTrackMenu);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', closeTrackMenu);
    };
  }, []);

  const run = (fn: () => void) => {
    return () => {
      fn();
      closeTrackMenu();
    };
  };

  const resolveTracks = async (): Promise<Track[]> => {
    if (loadedTracks.length > 0) return loadedTracks;
    if (!collection) return tracks;
    if (collection.loadTracks) {
      const list = await collection.loadTracks();
      setLoadedTracks(list);
      return list;
    }
    const { id } = collection;
    const list =
      collection.kind === 'album'
        ? await fetchAllPages((cursor) => api.getAlbumTracks(id, cursor))
        : id.startsWith('sonare:')
          ? ((await api.getMyPlaylistTracks(id)).items ?? [])
          : await fetchAllPages((cursor) => api.getPlaylistTracks(id, cursor));
    setLoadedTracks(list);
    return list;
  };

  const handleCollectionEnqueue = async () => {
    try {
      setLoading(true);
      const list = await resolveTracks();
      enqueue(list);
      closeTrackMenu();
    } catch {
      showToast({
        title: t('library:menu.couldNotLoadTracks'),
        description: collection?.title,
        icon: 'info',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCollectionAddToPlaylist = async () => {
    try {
      setLoading(true);
      const list = await resolveTracks();
      if (isAuthenticated()) {
        setPicking(true);
      } else {
        closeTrackMenu();
        requireAccount(t('library:account.createPlaylists'), () => addToPlaylistDialog(list));
      }
    } catch {
      showToast({
        title: t('library:menu.couldNotLoadTracks'),
        description: collection?.title,
        icon: 'info',
      });
    } finally {
      setLoading(false);
    }
  };

  const addToPlaylist = async (id: string, name: string) => {
    closeTrackMenu();
    await addTracksWithToast({ id, name }, effectiveTracks);
  };

  const addToNewPlaylist = async () => {
    closeTrackMenu();
    const created = await createPlaylistWithPrompt({
      initialValue: single ? single.title : collection ? collection.title : t('library:playlist.new'),
    });
    if (created) await addTracksWithToast(created, effectiveTracks);
  };

  const deletePlaylist = async (p: { id: string; name: string }) => {
    closeTrackMenu();
    const ok = await confirmDialog({
      title: t('library:playlist.deleteConfirm'),
      description: t('library:playlist.deleteDesc', { name: p.name }),
      confirmLabel: t('common:actions.delete'),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteMyPlaylist(p.id);
      notifyPlaylistsChanged();
      showToast({ title: t('library:playlist.deleted'), description: p.name, icon: 'trash' });
      // Deleted from its own page: that page is gone now.
      if (decodeURIComponent(location.pathname) === `/playlist/${p.id}`) navigate('/playlist', { replace: true });
    } catch {
      showToast({ title: t('library:playlist.couldNotDelete'), description: p.name, icon: 'info' });
    }
  };

  const ownPlaylists = playlists?.items ?? [];

  const menuBody = picking ? (
    <>
      <MenuItem icon="chevron-left" onClick={() => setPicking(false)}>
        {t('library:menu.back')}
      </MenuItem>
      <MenuItem icon="plus" onClick={addToNewPlaylist}>
        {t('library:menu.newPlaylist')}
      </MenuItem>
      {ownPlaylists.map((p) => (
        <MenuItem key={p.id} icon="playlist" onClick={() => void addToPlaylist(p.id, p.name)}>
          {p.name}
        </MenuItem>
      ))}
    </>
  ) : collection ? (
    <>
      {loading && (
        <div className="flex items-center gap-2 px-3 py-1.5 text-label-s text-t3 animate-pulse" role="status">
          <Icon name="sync" size={14} className="animate-spin" />
          <span>{t('library:menu.loading')}</span>
        </div>
      )}
      <MenuItem icon="list" disabled={loading} onClick={handleCollectionEnqueue}>
        {t('library:menu.addToQueue')}
      </MenuItem>
      <MenuItem icon="playlist" disabled={loading} onClick={handleCollectionAddToPlaylist}>
        {t('library:menu.addToPlaylist')}
      </MenuItem>
      <SaveCollectionItem collection={collection} />
    </>
  ) : (
    <>
      {tracks.length > 0 && (
        <>
          {single && (
            <MenuItem icon="play" onClick={run(() => playNext(single))}>
              {t('library:menu.playNext')}
            </MenuItem>
          )}
          <MenuItem icon="list" onClick={run(() => enqueue(tracks))}>
            {t('library:menu.addToQueue')}
          </MenuItem>
          {single && (
            <MenuItem icon="heart" onClick={run(toggleFavourite)}>
              {favourite ? t('library:row.removeFavourite') : t('library:row.addFavourite')}
            </MenuItem>
          )}
          <MenuItem
            icon="playlist"
            onClick={() => {
              // Playlists live in the account: a guest is sent to sign in, then picks one there.
              if (isAuthenticated()) return setPicking(true);
              closeTrackMenu();
              requireAccount(t('library:account.createPlaylists'), () => addToPlaylistDialog(tracks));
            }}
          >
            {t('library:menu.addToPlaylist')}
          </MenuItem>
          {CAPS.downloads &&
            single &&
            single.source !== 'local' &&
            (download?.status === 'done' ? (
              <MenuItem icon="trash" onClick={run(() => void deleteTrackDownload(single))}>
                {t('library:menu.deleteDownload')}
              </MenuItem>
            ) : download?.status === 'queued' || download?.status === 'downloading' ? (
              <MenuItem icon="pause" onClick={run(() => void downloads.pause(single.id))}>
                {t('library:menu.pauseDownload')}
              </MenuItem>
            ) : download ? (
              <MenuItem icon="download" onClick={run(() => void downloads.resume(single.id))}>
                {t('library:menu.resumeDownload')}
              </MenuItem>
            ) : (
              mode === 'online' && (
                <MenuItem icon="download" onClick={run(() => void startTrackDownload(single))}>
                  {t('library:menu.download')}
                </MenuItem>
              )
            ))}
          {CAPS.localLibrary && single && localLibrary.localIdFor(single.id) && (
            <MenuItem icon="folder" onClick={run(() => void localLibrary.showInFolder(single.id))}>
              {t('library:menu.showInFolder')}
            </MenuItem>
          )}
          {single?.albumId && (
            <MenuItem icon="disc" onClick={run(() => navigate(`/album/${single.albumId}`))}>
              {t('library:menu.goToAlbum')}
            </MenuItem>
          )}
          {single?.artistId && (
            <MenuItem icon="mic" onClick={run(() => navigate(`/artist/${single.artistId}`))}>
              {t('library:menu.goToArtist')}
            </MenuItem>
          )}
        </>
      )}
      {playlist && (
        <>
          {tracks.length > 0 && <hr className="hr" />}
          <MenuItem icon="edit" onClick={run(() => void renamePlaylistWithPrompt(playlist))}>
            {t('library:menu.renamePlaylist')}
          </MenuItem>
          <MenuItem icon="trash" danger onClick={() => void deletePlaylist(playlist)}>
            {t('library:menu.deletePlaylist')}
          </MenuItem>
        </>
      )}
    </>
  );

  const close = () => closeTrackMenu();

  return phone ? (
    <motion.div
      ref={ref}
      className="fixed inset-0 z-50 flex items-end"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={transition.fast}
    >
      <div className="scrim" aria-hidden onPointerDown={close} />
      <motion.div
        className={cn(
          'relative w-full max-h-[85dvh] overflow-y-auto pb-2 bg-s2 [border:1px_solid_var(--color-ln2)] rounded-t-2xl [box-shadow:var(--shadow-e4)]',
          glass.pane,
          brutal.sheet,
        )}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
      >
        <span className="block w-[36px] h-[4px] rounded-[2px] bg-ln3 mt-[10px] mx-auto" aria-hidden />
        <Menu onClose={close} bare className="min-w-0 max-h-none overflow-visible">
          {menuBody}
        </Menu>
      </motion.div>
    </motion.div>
  ) : (
    <motion.div
      ref={ref}
      className="fixed z-50"
      style={pos}
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 4, scale: 0.98 }}
      transition={transition.normal}
    >
      <Menu onClose={close} className="min-w-[220px] max-h-[360px] overflow-auto">
        {menuBody}
      </Menu>
    </motion.div>
  );
};

/** Save / Remove for an album or playlist's menu, from the saved lists (fetched only for these menus). */
const SaveCollectionItem = ({ collection }: { collection: CollectionTarget }) => {
  const { t } = useTranslation(['library', 'common']);
  const album = collection.kind === 'album';
  const { data: savedAlbums } = useLibraryAlbums();
  const { data: savedPlaylists } = useSavedPlaylists();
  const [override, setOverride] = useState<boolean | null>(null);
  const saved = override ?? !!(album ? savedAlbums : savedPlaylists)?.items.some((item) => item.id === collection.id);

  const toggle = () =>
    requireAccount(album ? t('library:account.saveAlbums') : t('library:account.savePlaylists'), async () => {
      const next = !saved;
      setOverride(next);
      try {
        if (album) await api.setAlbumFavourite(collection.id, next, collection.raw as Album | undefined);
        else await api.setPlaylistFavourite(collection.id, next, collection.raw as Playlist | undefined);
        notifyPlaylistsChanged();
        showToast({
          title: next ? t('library:toast.savedToLibrary') : t('library:toast.removedFromLibrary'),
          description: collection.title,
          icon: next ? 'check' : 'trash',
        });
      } catch {
        setOverride(!next);
        showToast({
          title: next ? t('library:toast.couldNotSaveLibrary') : t('library:toast.couldNotRemoveLibrary'),
          description: collection.title,
          icon: 'info',
        });
      }
    });

  return (
    <MenuItem icon={saved ? 'trash' : 'library'} onClick={toggle}>
      {saved ? t('library:menu.removeFromLibrary') : t('library:menu.saveToLibrary')}
    </MenuItem>
  );
};
