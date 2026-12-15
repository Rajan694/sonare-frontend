import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { CAPS } from '../lib/caps';
import { useNetworkUp } from '../lib/network';
import { useModeStore } from '../store/modeContext';
import { usePlayerStore } from '../store/playerContext';
import { useAsync, useDebounce, useGenres, usePlaylist, useSearch, notifyPlaylistsChanged } from '../api/hooks';
import { api } from '../api/api';
import { showToast } from '../store/toasts';
import { useLocalLibrary } from '../storage/local';
import { useSavedStreams } from '../storage/savedStreams';
import Icon from '../components/ui/Icon';
import Button from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonRows } from '../components/ui/Skeleton';
import { fadeRise, transition } from '../lib/motion';
import { cn } from '../lib/cn';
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
import type { Track, Album, Artist, Playlist } from '../types';
import { AiSearchPicks } from '../components/ai/AiSearchPicks';
import { parseYouTubeLink } from '../../../shared/catalog/ids';
import { ChipsBar } from './search/ChipsBar';
import { LinkResult } from './search/LinkResult';
import { AllResults } from './search/AllResults';
import { KindResults } from './search/KindResults';
import { RecentAndGenres } from './search/RecentAndGenres';
import type { ChipFilter } from './search/helpers';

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

  // Offline, songs streamed here before still play from the stream cache: search them too.
  const streamed = useSavedStreams();
  const searchable = isOnline ? local.tracks : [...local.tracks, ...streamed.filter((t) => !local.downloads.has(t.id))];
  const localMatches = needle
    ? searchable.filter((t) => [t.title, t.artist, t.album].some((v) => v?.toLowerCase().includes(needle)))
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
          <span className="flex flex-col grow min-w-0 gap-px">
            <span className="text-label-l text-acc">
              {addToPlaylist?.name ? t('addingTo', { name: addToPlaylist.name }) : t('addingToPlaylist')}
            </span>
            <span className="text-label-s text-t3">
              {added.size > 0 ? t('addedMore', { count: added.size }) : t('searchForMore')}
            </span>
          </span>
          <Button variant="acc" size="sm" to={`/playlist/${addTo}`}>
            {t('done')}
          </Button>
        </div>
      )}

      {/* Chips bar & Count indicator */}
      {hasQuery && !parsedLink && (
        <ChipsBar
          activeChip={activeChip}
          onChip={(id) => {
            setActiveChip(id);
            if (id !== 'all') dispatch(setType(id));
          }}
          waitingForNetwork={waitingForNetwork}
          searchError={searchError}
          isOnline={isOnline}
          searchLoading={searchLoading}
          totalResultsCount={totalResultsCount}
        />
      )}

      {/* Offline banner if offline */}
      {!isOnline && hasQuery && !parsedLink && CAPS.offlineMode && (
        <div className="mx-8 mt-4 offstrip flex-none">
          <Icon name="wifi-off" size={16} />
          <span className="text-body-m text-goldtx grow min-w-0">{t('offlineUnavailable')}</span>
          <Button variant="out" size="sm" icon="cloud" onClick={() => setMode('online')}>
            {t('searchOnlineInstead')}
          </Button>
        </div>
      )}

      {/* Main content body */}
      <div className={cn('flex flex-col grow min-w-0 overflow-auto px-8 pb-8', (!hasQuery || parsedLink) && 'pt-6')}>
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
                <LinkResult
                  loading={linkResult.loading}
                  error={linkResult.error}
                  onRetry={() => void linkResult.refetch()}
                  linkItem={linkItem}
                  currentTrackId={currentTrack?.id}
                  onPlay={handlePlay}
                  addTo={addTo}
                  onAdd={(track) => void addTrack(track)}
                  added={added}
                />
              ) : (
                <>
                  {/* On demand: the AI turns the query into a few searches (components/ai) */}
                  {isOnline && !waitingForNetwork && (allActive || activeChip === 'songs') && (
                    <AiSearchPicks
                      query={debouncedQuery}
                      currentTrackId={currentTrack?.id}
                      onPlay={(track, queue) =>
                        playTrack(track, queue, {
                          kind: 'Search',
                          name: t('aiPicks.title'),
                          nameKey: 'search:aiPicks.title',
                        })
                      }
                    />
                  )}
                  {waitingForNetwork ? null : searchLoading || extrasLoading ? (
                    <SkeletonRows count={6} className="pt-2" data-testid="search-skeleton" />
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
                    <AllResults
                      topSong={topSong}
                      topCollection={topCollection}
                      combinedTracks={combinedTracks}
                      artistHits={artistHits}
                      albumHits={albumHits}
                      playlistHits={playlistHits}
                      currentTrackId={currentTrack?.id}
                      handlePlay={handlePlay}
                      addTo={addTo}
                      onAdd={(track) => void addTrack(track)}
                      added={added}
                      seeAll={seeAll}
                      downloadsHas={(id) => local.downloads.has(id)}
                      isOnline={isOnline}
                      onGoOnline={() => setMode('online')}
                    />
                  ) : (
                    <KindResults
                      activeChip={activeChip}
                      combinedTracks={combinedTracks}
                      serverItems={serverItems}
                      currentTrackId={currentTrack?.id}
                      handlePlay={handlePlay}
                      addTo={addTo}
                      onAdd={(track) => void addTrack(track)}
                      added={added}
                      canLoadMore={canLoadMore}
                      loadingMore={loadingMore}
                      loadMoreError={loadMoreError}
                      onLoadMore={loadMore}
                    />
                  )}
                </>
              )}
            </motion.div>
          ) : (
            <RecentAndGenres
              recent={recent}
              genres={genres}
              onClearRecent={() => dispatch(clearRecent())}
              onPickRecent={runRecent}
              onRemoveRecent={(entry) => dispatch(removeRecent(entry))}
              onPickGenre={(q) => dispatch(setQuery(q))}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
export default Search;
