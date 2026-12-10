import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { CAPS } from '../lib/caps';
import { useNetworkUp } from '../lib/network';
import { useModeStore } from '../store/modeContext';
import { usePlayerStore } from '../store/playerContext';
import { useAsync, useDebounce, useGenres, usePlaylist, useSearch, notifyPlaylistsChanged } from '../api/hooks';
import { api } from '../api/api';
import { showToast } from '../store/toasts';
import { useLocalLibrary } from '../storage/local';
import SongRow, { SongTableHeader } from '../components/music/SongRow';
import Artwork, { artVariantAt } from '../components/music/Artwork';
import { openCollectionMenu, openTrackMenu } from '../components/music/TrackMenu';
import Icon from '../components/ui/Icon';
import Button from '../components/ui/Button';
import DownloadButton from '../components/music/DownloadButton';
import { DEFAULT_GENRES, GenreCard, genreName, genreQuery, genreVariant } from '../components/music/GenreCard';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { fadeRise, transition } from '../lib/motion';
import { cn } from '../lib/cn';
import i18n from '../i18n';
import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '../store';
import {
  addRecent,
  clearRecent,
  loadMoreSearch,
  removeRecent,
  runSearch,
  searchKey,
  setQuery,
  setType,
  type SearchType,
} from '../store/searchSlice';
import LoadMore from '../components/ui/LoadMore';
import type { Track, Album, Artist, Playlist } from '../types';
import { AiSearchPicks } from '../components/ai/AiSearchPicks';
import { parseYouTubeLink } from '../../../shared/catalog/ids';

type ChipFilter = 'all' | SearchType;

const CHIPS: { id: ChipFilter }[] = [
  { id: 'all' },
  { id: 'songs' },
  { id: 'albums' },
  { id: 'artists' },
  { id: 'playlists' },
];

const SeeAll = ({ type, onClick }: { type: SearchType; onClick: () => void }) => {
  const { t } = useTranslation(['common', 'search']);
  return (
    <button
      className="text-label-l text-t3 bg-transparent border-0 cursor-pointer hover:text-t1 inline-flex items-center gap-1"
      aria-label={t(`search:seeAll.${type}`)}
      onClick={onClick}
    >
      <span>{t('actions.seeAll')}</span>
      <Icon name="chevron-right" size={14} />
    </button>
  );
};

// A search hit for a playlist comes back album-shaped (`title`, with `artist` as the owner or
// channel); a plain playlist fixture carries a `name`. Read whichever is there.
const playlistTitle = (pl: Playlist | Album): string =>
  'name' in pl && pl.name ? pl.name : 'title' in pl ? pl.title : i18n.t('search:sub.playlist');
const playlistSubtitle = (pl: Playlist | Album): string => {
  const owner =
    ('owner' in pl && typeof pl.owner === 'string' && pl.owner) ||
    ('artist' in pl && typeof pl.artist === 'string' && pl.artist) ||
    null;
  const count =
    'trackCount' in pl && pl.trackCount != null ? i18n.t('common:count.songs', { count: pl.trackCount }) : null;
  if (owner && count) return i18n.t('search:sub.ownerSongs', { owner, songs: count });
  if (count) return count;
  if (owner) return i18n.t('search:sub.playlistBy', { owner });
  return i18n.t('search:sub.playlist');
};

/** The "more" menu of an album or playlist result: its songs are fetched when an action needs them. */
const albumMenu = (album: Album) => (e: React.MouseEvent) =>
  openCollectionMenu({ kind: 'album', id: album.id, title: album.title, raw: album }, e);
const playlistMenu = (pl: Playlist) => (e: React.MouseEvent) => {
  // A hit can come back album-shaped (title, channel as artist): saving it needs the playlist's name and owner.
  const artist = 'artist' in pl && typeof pl.artist === 'string' ? pl.artist : undefined;
  const raw: Playlist = { ...pl, name: playlistTitle(pl), owner: pl.owner || artist };
  openCollectionMenu({ kind: 'playlist', id: pl.id, title: raw.name, raw }, e);
};

const Search = () => {
  const { t } = useTranslation(['search', 'common', 'library']);
  const { mode, setMode } = useModeStore();
  const { currentTrack, playTrack } = usePlayerStore();
  const dispatch = useAppDispatch();
  const { query, results, resultsFor, requested, status, error, nextCursor, loadingMore, loadMoreError, recent } =
    useAppSelector((s) => s.search);
  const [params, setParams] = useSearchParams();
  const addTo = params.get('addTo');
  const [activeChip, setActiveChip] = useState<ChipFilter>('all');

  const linkedQuery = params.get('q');
  useEffect(() => {
    if (linkedQuery === null) return;
    dispatch(setQuery(linkedQuery));
    const next = new URLSearchParams(params);
    next.delete('q');
    setParams(next, { replace: true });
  }, [linkedQuery]);

  const { data: addToPlaylist } = usePlaylist(addTo ?? undefined);
  const [added, setAdded] = useState<Set<string>>(new Set());

  const addTrack = async (track: Track) => {
    if (!addTo) return;
    setAdded((prev) => new Set(prev).add(track.id));
    try {
      await api.addTracksToPlaylist(addTo, [track]);
      notifyPlaylistsChanged();
    } catch {
      setAdded((prev) => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
      showToast({ title: t('library:playlist.couldNotAdd'), description: track.title, icon: 'info' });
    }
  };

  const isOnline = mode === 'online';
  const networkIsUp = useNetworkUp();
  const hasQuery = query.trim().length > 0;
  const allActive = activeChip === 'all';

  const parsedLink = useMemo(() => parseYouTubeLink(query), [query]);

  // Map activeChip to searchSlice SearchType (when All, fetch songs as primary)
  const querySearchType: SearchType = activeChip === 'all' ? 'songs' : activeChip;

  // Results load once typing pauses for half a second: each search is four requests and a
  // screen of artwork, too much to spend on half-typed words (suggestions update sooner).
  // Coming back to results already shown, they stay; arriving mid-word (typing in the header
  // field opens this screen), the first letters wait like any others.
  const typed = query.trim();
  const debouncedQuery = useDebounce(typed, 500, resultsFor === searchKey(typed, querySearchType) ? typed : '');

  const linkResult = useAsync(
    async () => {
      if (!parsedLink) return null;
      if (parsedLink.kind === 'song') {
        const track = await api.getTrack(parsedLink.id);
        return { kind: 'song' as const, track };
      } else {
        const playlist = await api.getPlaylist(parsedLink.id);
        return { kind: 'playlist' as const, playlist };
      }
    },
    [parsedLink?.kind, parsedLink?.id],
    { enabled: !!parsedLink },
  );

  useEffect(() => {
    if (isOnline && networkIsUp && debouncedQuery && !parsedLink) {
      dispatch(runSearch({ query: debouncedQuery, type: querySearchType }));
    }
  }, [dispatch, isOnline, networkIsUp, debouncedQuery, querySearchType, parsedLink]);

  const local = useLocalLibrary();
  const key = searchKey(debouncedQuery, querySearchType);
  const current = resultsFor === key;
  const failed = requested === key && status === 'error';
  // No network: the banner above every screen already says search needs internet, so the page
  // adds no message of its own (it used to stack a red error and "0 results" under it) and
  // searches again when the connection returns.
  const waitingForNetwork = isOnline && !networkIsUp && !current;
  const searchLoading = isOnline && !current && !failed && !waitingForNetwork;
  const searchError = isOnline && failed && !waitingForNetwork ? error : null;
  const needle = query.trim().toLowerCase();

  const localMatches = needle
    ? local.tracks.filter((t) => [t.title, t.artist, t.album].some((v) => v?.toLowerCase().includes(needle)))
    : [];

  const { data: genres } = useGenres();

  // All shows each kind from its own search, like the Android app. The extra searches only
  // run while All is the active chip.
  const extrasOn = isOnline && networkIsUp && allActive && hasQuery && !parsedLink;
  const linkItem = linkResult.data;
  const artistsSearch = useSearch(debouncedQuery, 'artists', undefined, extrasOn);
  const albumsSearch = useSearch(debouncedQuery, 'albums', undefined, extrasOn);
  const playlistsSearch = useSearch(debouncedQuery, 'playlists', undefined, extrasOn);

  // Hits are told apart by the fields their own search returns. A playlist hit is album-shaped
  // (a `title` with `artist` as the owner/channel), so it is the album tests that let it through.
  const artistHits = (artistsSearch.data?.items ?? []).filter((item): item is Artist => 'albumCount' in item);
  const albumHits = (albumsSearch.data?.items ?? []).filter(
    (item): item is Album => 'trackCount' in item && 'title' in item,
  );
  const playlistHits = (playlistsSearch.data?.items ?? []).filter(
    (item): item is Playlist => !('durationMs' in item) && !('albumCount' in item),
  );
  const extrasLoading = allActive && (artistsSearch.loading || albumsSearch.loading || playlistsSearch.loading);

  const serverItems = isOnline && current ? results : [];
  // Merge items
  const combinedTracks = isOnline
    ? [
        ...localMatches,
        ...serverItems.filter(
          (item): item is Track => 'durationMs' in item && !localMatches.some((l) => l.id === item.id),
        ),
      ]
    : localMatches;

  const totalResultsCount = isOnline
    ? combinedTracks.length + (activeChip !== 'all' && activeChip !== 'songs' ? serverItems.length : 0)
    : localMatches.length;

  const from = { kind: 'Search', name: `“${query.trim()}”` };

  const handlePlay = (track: Track) => {
    playTrack(track, combinedTracks.length > 0 ? combinedTracks : [track], from);
  };

  // A section's "See all" opens the full results for that kind.
  const seeAll = (type: SearchType) => {
    setActiveChip(type);
    dispatch(setType(type));
  };

  // A recent query fills the field and searches again; the field is what drives the search.
  const runRecent = (entry: string) => dispatch(setQuery(entry));

  const canLoadMore = isOnline && current && !!nextCursor;
  const loadMore = () => dispatch(loadMoreSearch({ query: debouncedQuery, type: querySearchType }));

  // Find top result (prefer first match: album, song, or artist)
  const topSong = combinedTracks[0];
  const topCollection = !topSong
    ? albumHits.length > 0
      ? { kind: 'album' as const, item: albumHits[0] }
      : playlistHits.length > 0
        ? { kind: 'playlist' as const, item: playlistHits[0] }
        : null
    : null;

  // Nothing matched: no songs and, on All, none of the three extra searches either.
  const nothingFound =
    combinedTracks.length === 0 &&
    (!isOnline
      ? true
      : allActive
        ? artistHits.length === 0 && albumHits.length === 0 && playlistHits.length === 0
        : serverItems.length === 0);

  return (
    <div className="@container flex flex-col overflow-hidden h-full">
      <h1 className="sr-only">{t('pageTitle')}</h1>
      {addTo && (
        <div className="onstrip mx-4 mt-6 gap-3 flex-none @[480px]:mx-8">
          <span className="flex flex-col grow gap-px">
            <span className="text-label-l text-acc">
              {addToPlaylist?.name ? t('addingTo', { name: addToPlaylist.name }) : t('addingToPlaylist')}
            </span>
            <span className="text-label-s text-t3">
              {added.size > 0 ? t('addedMore', { count: added.size }) : t('searchForMore')}
            </span>
          </span>
          <Link to={`/playlist/${addTo}`} className="btn btn-acc btn-sm no-underline">
            {t('done')}
          </Link>
        </div>
      )}

      {/* Chips bar & Count indicator */}
      {hasQuery && !parsedLink && (
        <div className="flex items-center justify-between px-4 @[480px]:px-8 pt-6 pb-2 flex-none gap-3">
          {/* Chips row: scrollable with fade mask on phone, inline on wider screens. */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar @[480px]:overflow-visible [mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)] [-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)] @[480px]:mask-none @[480px]:-webkit-mask-none">
            {CHIPS.map((chip) => (
              <button
                key={chip.id}
                className={cn('chip', activeChip === chip.id && 'chip-on')}
                onClick={() => {
                  setActiveChip(chip.id);
                  if (chip.id !== 'all') {
                    dispatch(setType(chip.id));
                  }
                }}
              >
                {t(`chips.${chip.id}`)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-body-s text-t3">
            {waitingForNetwork || searchError ? null : isOnline ? (
              <>
                <Icon name="cloud" size={15} />
                {/* No count until the answer is in: "0 results" mid-search reads as "not found". */}
                <span aria-live="polite">
                  {searchLoading ? t('searching') : t('resultCount', { count: totalResultsCount })}
                </span>
              </>
            ) : (
              <>
                <Icon name="smartphone" size={15} />
                <span className="text-gold">{t('deviceOnlyMatches', { count: totalResultsCount })}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Offline banner if offline */}
      {!isOnline && hasQuery && !parsedLink && CAPS.offlineMode && (
        <div className="mx-8 mt-4 offstrip flex-none">
          <Icon name="wifi-off" size={16} />
          <span className="text-body-m text-gold grow">{t('offlineUnavailable')}</span>
          <button className="btn btn-sm btn-out" onClick={() => setMode('online')}>
            <Icon name="cloud" size={14} />
            <span>{t('searchOnlineInstead')}</span>
          </button>
        </div>
      )}

      {/* Main content body */}
      <div className={cn('flex flex-col grow overflow-auto px-8 pb-8', (!hasQuery || parsedLink) && 'pt-6')}>
        <AnimatePresence mode="wait">
          {hasQuery ? (
            <motion.div
              key={parsedLink ? parsedLink.id : debouncedQuery + activeChip + mode}
              variants={fadeRise}
              initial="hidden"
              animate="visible"
              exit="exit"
              transition={transition.normal}
              className="flex flex-col gap-6 pt-3"
              // Searches run as you type, so a query is remembered once one of its results is
              // used (played, opened, added), not on every pause in typing.
              onClickCapture={(e) => {
                if ((e.target as HTMLElement).closest('a, button') && !parsedLink) dispatch(addRecent(debouncedQuery));
              }}
            >
              {parsedLink ? (
                linkResult.loading ? (
                  <div className="flex flex-col gap-2 animate-pulse pt-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-14 rounded-[10px] bg-s4" />
                    ))}
                  </div>
                ) : linkResult.error || !linkItem ? (
                  <EmptyState
                    icon="info"
                    title={t('couldntOpenLink')}
                    description={t('linkUnavailable')}
                    action={
                      <Button variant="out" size="sm" icon="sync" onClick={linkResult.refetch}>
                        {t('common:actions.tryAgain')}
                      </Button>
                    }
                  />
                ) : linkItem.kind === 'song' ? (
                  <div className="flex flex-col gap-2 pt-2">
                    <SongTableHeader />
                    <SongRow
                      track={linkItem.track}
                      index={1}
                      isActive={currentTrack?.id === linkItem.track.id}
                      onClick={() => handlePlay(linkItem.track)}
                      onAdd={addTo ? () => void addTrack(linkItem.track) : undefined}
                      added={added.has(linkItem.track.id)}
                    />
                  </div>
                ) : (
                  <div className="flex gap-4 flex-wrap pt-2">
                    <Card
                      title={playlistTitle(linkItem.playlist)}
                      subtitle={
                        linkItem.playlist.owner
                          ? t('sub.playlistBy', { owner: linkItem.playlist.owner })
                          : playlistSubtitle(linkItem.playlist)
                      }
                      artVariant="a1"
                      thumbnail={
                        linkItem.playlist.thumbnail || `/api/v1/albums/${linkItem.playlist.id}/artwork?size=140`
                      }
                      to={`/playlist/${linkItem.playlist.id}`}
                      onMore={(e) => playlistMenu(linkItem.playlist)(e)}
                    />
                  </div>
                )
              ) : (
                <>
                  {/* On demand: the AI turns the query into a few searches (components/ai) */}
                  {isOnline && !waitingForNetwork && (allActive || activeChip === 'songs') && (
                    <AiSearchPicks
                      query={debouncedQuery}
                      currentTrackId={currentTrack?.id}
                      onPlay={(track, queue) => playTrack(track, queue, { kind: 'Search', name: t('aiPicks.title') })}
                    />
                  )}
                  {waitingForNetwork ? null : searchLoading || extrasLoading ? (
                    <div className="flex flex-col gap-2 animate-pulse pt-2" aria-hidden data-testid="search-skeleton">
                      {/* Plain boxes: the .srow class paints its own (black) background over this one. */}
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-14 rounded-[10px] bg-s4" />
                      ))}
                    </div>
                  ) : searchError ? (
                    <EmptyState
                      icon="search"
                      title={t('search:couldNotSearch')}
                      description={searchError}
                      action={
                        <Button
                          variant="out"
                          size="sm"
                          icon="sync"
                          onClick={() => dispatch(runSearch({ query: debouncedQuery, type: querySearchType }))}
                        >
                          {t('common:actions.tryAgain')}
                        </Button>
                      }
                    />
                  ) : nothingFound ? (
                    <EmptyState
                      icon="search"
                      title={t('noResults')}
                      description={isOnline ? t('noResultsOnline', { query }) : t('noResultsDevice', { query })}
                    />
                  ) : activeChip === 'all' ? (
                    <div className="flex flex-col gap-8">
                      {/* Top result and Songs, both from the songs search */}
                      {(topSong || topCollection || combinedTracks.length > 0) && (
                        <div className="grid grid-cols-1 @4xl:grid-cols-[360px_minmax(0,1fr)] gap-7 items-start">
                          {topSong ? (
                            <div className="flex flex-col gap-3">
                              <span className="text-overline text-t3 uppercase font-semibold">{t('topResult')}</span>
                              <div
                                className="surf flex flex-col gap-4 p-5 rounded-xl"
                                onContextMenu={(e) => openTrackMenu(topSong, e)}
                              >
                                <Artwork
                                  src={topSong.thumbnail || `/api/v1/albums/${topSong.albumId}/artwork?size=240`}
                                  alt={topSong.title}
                                  variant="a2"
                                  size={168}
                                  radius="md"
                                  className="shadow-xl"
                                />
                                <div className="flex flex-col gap-1.5">
                                  <span className="text-title-l text-t1 font-semibold">{topSong.title}</span>
                                  <span className="text-body-m text-t2">
                                    {topSong.album
                                      ? t('sub.songByAlbum', { artist: topSong.artist, album: topSong.album })
                                      : t('sub.songBy', { artist: topSong.artist })}
                                  </span>
                                  <div className="flex items-center gap-2 mt-1">
                                    {topSong.source === 'local' || local.downloads.has(topSong.id) ? (
                                      <span className="badge bg-local inline-flex items-center gap-1">
                                        <Icon name="smartphone" size={9} />
                                        <span>{t('onThisDevice')}</span>
                                      </span>
                                    ) : (
                                      <span className="badge bg-cloud inline-flex items-center gap-1">
                                        <Icon name="cloud" size={9} />
                                        <span>{t('needsInternet')}</span>
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2.5 mt-2">
                                  <button
                                    className="playbtn playbtn-48"
                                    aria-label={t('playTrack', { title: topSong.title })}
                                    onClick={() => handlePlay(topSong)}
                                  >
                                    <Icon name="play" size={21} />
                                  </button>
                                  <DownloadButton tracks={[topSong]} offline={!isOnline} />
                                  <button
                                    className="ib ib-32 text-t2 hover:text-t1"
                                    aria-label={t('moreOptions', { title: topSong.title })}
                                    onClick={(e) => openTrackMenu(topSong, e)}
                                  >
                                    <Icon name="more" size={16} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : topCollection ? (
                            <div className="flex flex-col gap-3">
                              <span className="text-overline text-t3 uppercase font-semibold">{t('topResult')}</span>
                              <div
                                className="surf flex flex-col gap-4 p-5 rounded-xl cursor-pointer"
                                onContextMenu={(e) =>
                                  (topCollection.kind === 'album'
                                    ? albumMenu(topCollection.item as Album)
                                    : playlistMenu(topCollection.item as Playlist))(e)
                                }
                              >
                                <Artwork
                                  src={
                                    topCollection.item.thumbnail ||
                                    `/api/v1/albums/${topCollection.item.id}/artwork?size=240`
                                  }
                                  alt={
                                    topCollection.kind === 'album'
                                      ? (topCollection.item as Album).title
                                      : playlistTitle(topCollection.item as Playlist)
                                  }
                                  variant="a2"
                                  size={168}
                                  radius="md"
                                  className="shadow-xl"
                                />
                                <div className="flex flex-col gap-1.5">
                                  <Link
                                    to={
                                      topCollection.kind === 'album'
                                        ? `/album/${topCollection.item.id}`
                                        : `/playlist/${topCollection.item.id}`
                                    }
                                    className="text-title-l text-t1 font-semibold no-underline hover:underline"
                                  >
                                    {topCollection.kind === 'album'
                                      ? (topCollection.item as Album).title
                                      : playlistTitle(topCollection.item as Playlist)}
                                  </Link>
                                  <span className="text-body-m text-t2">
                                    {topCollection.kind === 'album'
                                      ? t('sub.albumBy', { artist: (topCollection.item as Album).artist })
                                      : playlistSubtitle(topCollection.item as Playlist)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2.5 mt-2">
                                  <Link
                                    to={
                                      topCollection.kind === 'album'
                                        ? `/album/${topCollection.item.id}`
                                        : `/playlist/${topCollection.item.id}`
                                    }
                                    className="playbtn playbtn-48 no-underline"
                                    aria-label={
                                      topCollection.kind === 'album'
                                        ? t('openTrack', { title: (topCollection.item as Album).title })
                                        : t('openTrack', { title: playlistTitle(topCollection.item as Playlist) })
                                    }
                                  >
                                    <Icon name="play" size={21} />
                                  </Link>
                                  <button
                                    className="ib ib-32 text-t2 hover:text-t1"
                                    aria-label={
                                      topCollection.kind === 'album'
                                        ? t('moreOptions', { title: (topCollection.item as Album).title })
                                        : t('moreOptions', { title: playlistTitle(topCollection.item as Playlist) })
                                    }
                                    onClick={(e) =>
                                      (topCollection.kind === 'album'
                                        ? albumMenu(topCollection.item as Album)
                                        : playlistMenu(topCollection.item as Playlist))(e)
                                    }
                                  >
                                    <Icon name="more" size={16} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : null}

                          {combinedTracks.length > 0 && (
                            <div className="@container flex flex-col gap-3 min-w-0">
                              <div className="flex items-baseline justify-between">
                                <span className="text-overline text-t3 uppercase font-semibold">
                                  {t('chips.songs')}
                                </span>
                                <SeeAll type="songs" onClick={() => seeAll('songs')} />
                              </div>
                              <div className="flex flex-col gap-0.5">
                                {combinedTracks.slice(0, 4).map((track, i) => (
                                  <SongRow
                                    key={track.id}
                                    track={track}
                                    index={i + 1}
                                    isActive={currentTrack?.id === track.id}
                                    onClick={() => handlePlay(track)}
                                    onAdd={addTo ? () => void addTrack(track) : undefined}
                                    added={added.has(track.id)}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {artistHits.length > 0 && (
                        <div className="flex flex-col gap-3">
                          <div className="flex items-baseline justify-between">
                            <span className="text-overline text-t3 uppercase font-semibold">{t('chips.artists')}</span>
                            <SeeAll type="artists" onClick={() => seeAll('artists')} />
                          </div>
                          <div className="flex items-center gap-6 overflow-x-auto pb-2">
                            {artistHits.map((artist, i) => (
                              <Link
                                key={artist.id}
                                to={`/artist/${artist.id}`}
                                className="flex flex-col items-center gap-2 w-[92px] flex-none text-center no-underline text-inherit"
                              >
                                <Artwork
                                  src={artist.thumbnail || `/api/v1/artists/${artist.id}/artwork?size=140`}
                                  alt={artist.name}
                                  variant={artVariantAt(i)}
                                  size={92}
                                  radius="circ"
                                />
                                <span className="text-label-m text-t1 truncate w-full">{artist.name}</span>
                                <span className="text-label-s text-t3">{t('sub.artist')}</span>
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}

                      {albumHits.length > 0 && (
                        <div className="flex flex-col gap-3">
                          <div className="flex items-baseline justify-between">
                            <span className="text-overline text-t3 uppercase font-semibold">{t('chips.albums')}</span>
                            <SeeAll type="albums" onClick={() => seeAll('albums')} />
                          </div>
                          <div className="flex gap-4 flex-wrap">
                            {albumHits.map((album, i) => (
                              <Card
                                key={album.id}
                                title={album.title}
                                subtitle={t('sub.albumBy', { artist: album.artist })}
                                artVariant={artVariantAt(i)}
                                thumbnail={album.thumbnail || `/api/v1/albums/${album.id}/artwork?size=140`}
                                to={`/album/${album.id}`}
                                onMore={(e) => albumMenu(album)(e)}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {playlistHits.length > 0 && (
                        <div className="flex flex-col gap-3">
                          <div className="flex items-baseline justify-between">
                            <span className="text-overline text-t3 uppercase font-semibold">
                              {t('chips.playlists')}
                            </span>
                            <SeeAll type="playlists" onClick={() => seeAll('playlists')} />
                          </div>
                          <div className="flex gap-4 flex-wrap">
                            {playlistHits.map((pl, i) => (
                              <Card
                                key={pl.id}
                                title={playlistTitle(pl)}
                                subtitle={playlistSubtitle(pl)}
                                artVariant={artVariantAt(i)}
                                thumbnail={pl.thumbnail || `/api/v1/albums/${pl.id}/artwork?size=140`}
                                to={`/playlist/${pl.id}`}
                                onMore={(e) => playlistMenu(pl)(e)}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Offline Notice at the bottom (matching D04 Not on this device) */}
                      {!isOnline && (
                        <div className="surf flex flex-col @[600px]:flex-row @[600px]:items-center justify-between gap-4 p-5 rounded-xl border border-ln">
                          <div className="flex items-center gap-3.5">
                            <span className="icobox flex-none">
                              <Icon name="cloud" size={18} />
                            </span>
                            <div className="flex flex-col gap-0.5">
                              <span className="text-body-l text-t1 font-medium">{t('notOnThisDevice')}</span>
                              <span className="text-body-s text-t3">{t('goOnlineCatalog')}</span>
                            </div>
                          </div>
                          <Button variant="acc" size="sm" icon="cloud" onClick={() => setMode('online')}>
                            {t('goOnline')}
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : activeChip === 'songs' ? (
                    <>
                      <div className="flex flex-col gap-2">
                        <SongTableHeader />
                        {combinedTracks.map((track, i) => (
                          <SongRow
                            key={track.id}
                            track={track}
                            index={i + 1}
                            isActive={currentTrack?.id === track.id}
                            onClick={() => handlePlay(track)}
                            onAdd={addTo ? () => void addTrack(track) : undefined}
                            added={added.has(track.id)}
                          />
                        ))}
                      </div>
                      {canLoadMore && <LoadMore loading={loadingMore} error={loadMoreError} onClick={loadMore} />}
                    </>
                  ) : activeChip === 'albums' ? (
                    <>
                      <div className="flex gap-4 flex-wrap pt-2">
                        {serverItems
                          .filter((item): item is Album => 'trackCount' in item)
                          .map((album, i) => (
                            <Card
                              key={album.id}
                              title={album.title}
                              subtitle={t('sub.albumBy', { artist: album.artist })}
                              artVariant={artVariantAt(i)}
                              thumbnail={album.thumbnail || `/api/v1/albums/${album.id}/artwork?size=140`}
                              to={`/album/${album.id}`}
                              onMore={(e) => albumMenu(album)(e)}
                            />
                          ))}
                      </div>
                      {canLoadMore && <LoadMore loading={loadingMore} error={loadMoreError} onClick={loadMore} />}
                    </>
                  ) : activeChip === 'artists' ? (
                    <>
                      <div className="flex gap-4 flex-wrap pt-2">
                        {serverItems
                          .filter((item): item is Artist => 'albumCount' in item || 'following' in item)
                          .map((artist, i) => (
                            <Link
                              key={artist.id}
                              to={`/artist/${artist.id}`}
                              className="acard w-[160px] no-underline text-inherit flex flex-col items-center text-center p-3 surf2 rounded-lg"
                            >
                              <Artwork
                                src={artist.thumbnail || `/api/v1/artists/${artist.id}/artwork?size=140`}
                                alt={artist.name}
                                variant={artVariantAt(i)}
                                size={110}
                                radius="circ"
                              />
                              <span className="text-label-l text-t1 truncate mt-2 w-full">{artist.name}</span>
                              <span className="text-label-s text-t3 truncate">{t('sub.artist')}</span>
                            </Link>
                          ))}
                      </div>
                      {canLoadMore && <LoadMore loading={loadingMore} error={loadMoreError} onClick={loadMore} />}
                    </>
                  ) : (
                    <>
                      <div className="flex gap-4 flex-wrap pt-2">
                        {serverItems
                          .filter((item): item is Playlist => !('durationMs' in item) && !('albumCount' in item))
                          .map((pl, i) => (
                            <Card
                              key={pl.id}
                              title={playlistTitle(pl)}
                              subtitle={playlistSubtitle(pl)}
                              artVariant={artVariantAt(i)}
                              thumbnail={pl.thumbnail || `/api/v1/albums/${pl.id}/artwork?size=140`}
                              to={`/playlist/${pl.id}`}
                              onMore={(e) => playlistMenu(pl)(e)}
                            />
                          ))}
                      </div>
                      {canLoadMore && <LoadMore loading={loadingMore} error={loadMoreError} onClick={loadMore} />}
                    </>
                  )}
                </>
              )}
            </motion.div>
          ) : (
            <div className="flex flex-col gap-6">
              {recent.length > 0 && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-title-l text-t1 font-semibold">{t('recentSearches')}</span>
                    <button
                      className="text-label-l text-t3 bg-transparent border-0 cursor-pointer hover:text-t1"
                      onClick={() => dispatch(clearRecent())}
                    >
                      {t('common:actions.clear')}
                    </button>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {recent.map((entry) => (
                      <div key={entry} className="flex items-center gap-1">
                        <button
                          className="flex items-center gap-3 grow h-11 px-3 rounded-lg bg-transparent border-0 cursor-pointer text-left hover:bg-s2"
                          aria-label={t('searchForEntry', { entry })}
                          onClick={() => runRecent(entry)}
                        >
                          <Icon name="clock" size={15} className="text-t3 flex-none" />
                          <span className="grow text-body-m text-t2 truncate">{entry}</span>
                        </button>
                        <button
                          className="ib ib-28 flex-none"
                          aria-label={t('removeFromRecent', { entry })}
                          data-tip={t('common:actions.remove')}
                          onClick={() => dispatch(removeRecent(entry))}
                        >
                          <Icon name="close" size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <span className="text-title-l text-t1 font-semibold">{t('browseCategories')}</span>
              <div className="grid grid-cols-2 @md:grid-cols-4 gap-3">
                {(genres ?? DEFAULT_GENRES).map((g, i) => (
                  <GenreCard
                    key={g.id}
                    id={g.id}
                    name={genreName(g)}
                    variant={genreVariant(i)}
                    onClick={() => dispatch(setQuery(genreQuery(g)))}
                  />
                ))}
              </div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
export default Search;
