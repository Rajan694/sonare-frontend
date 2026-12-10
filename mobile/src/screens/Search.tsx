import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Keyboard } from 'react-native';
import { Text } from '../components/ui/Text';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useNetInfo } from '@react-native-community/netinfo';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { Field } from '../components/ui/Field';
import { Chip } from '../components/ui/Chip';
import { Badge } from '../components/ui/Badge';
import { IconButton } from '../components/ui/IconButton';
import { Button } from '../components/ui/Button';
import { SongRow } from '../components/music/SongRow';
import { Artwork } from '../components/music/Artwork';
import { StateView } from '../components/ui/StateView';
import { LoadMore } from '../components/ui/LoadMore';
import { useModeStore } from '../store/mode';
import { usePlayerStore } from '../store/player';
import { useLibraryStore } from '../store/library';
import { folderLabel, musicFolders, useLocalMusicStore, usePhoneTracks } from '../store/localMusic';
import { useOfflinePlaylistsStore } from '../store/offlinePlaylists';
import { useRecentSearchesStore } from '../store/recentSearches';
import { SEARCH_MAX_LENGTH } from '../../../shared/search/recentSearches';
import { useCollectionMenuStore } from '../store/collectionMenu';
import { api } from '../data/api';
import { artworkUrl } from '../data/config';
import { useAsync } from '../data/hooks';
import { usePagedList } from '../hooks/usePagedList';
import type { Album, Playlist, SearchItem, Track } from '../data/types';
import Icon from '../components/ui/Icon';
import { DEFAULT_GENRES, GenreCard, genreQuery, type Genre } from '../components/music/GenreCard';
import {
  foldForSearch,
  groupLocalByAlbum,
  groupLocalByArtist,
  matchesLocalQuery,
  searchLocalTracks,
} from '../lib/localSearch';
import { AiSearchPicks } from '../components/ai/AiSearchPicks';
import { parseYouTubeLink } from '../../../shared/catalog/ids';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { showErrorSnackbar } from '../store/snackbar';

const ONLINE_FILTERS = ['all', 'songs', 'albums', 'artists', 'playlists', 'genres'] as const;
const OFFLINE_FILTERS = ['all', 'songs', 'albums', 'artists', 'playlists', 'folders'] as const;

type Filter = string;

// What the server can search. Other chips (genres, folders) have no server search of their own.
const SEARCH_TYPES = ['all', 'songs', 'albums', 'artists', 'playlists'] as const;
type SearchType = (typeof SEARCH_TYPES)[number];

const toSearchType = (filter: Filter): SearchType => {
  return SEARCH_TYPES.find((t) => t === filter) ?? 'all';
};

type TrackHit = Extract<SearchItem, { kind: 'track' }>;
type AlbumHit = Extract<SearchItem, { kind: 'album' }>;
type PlaylistHit = Extract<SearchItem, { kind: 'playlist' }>;

/** A playlist result as a playlist, also when it came back album-shaped (title + channel as artist). */
const asPlaylistHit = (item: PlaylistHit | AlbumHit): PlaylistHit =>
  item.kind === 'playlist'
    ? item
    : {
        kind: 'playlist',
        id: item.id,
        name: item.title,
        owner: item.artist || undefined,
        thumbnail: item.thumbnail,
        trackCount: item.trackCount ?? null,
        downloadedCount: 0,
      };
type ArtistHit = Extract<SearchItem, { kind: 'artist' }>;

/**
 * A playlist hit can arrive album-shaped (a title with the artist as the owner or channel) or as
 * a plain playlist carrying a name; read whichever is there.
 */
const playlistTitle = (item: { title?: string; name?: string }): string =>
  'name' in item && item.name
    ? item.name
    : 'title' in item && item.title
      ? item.title
      : i18n.t('library:playlist.fallback');
const playlistOwner = (item: SearchItem): string =>
  'artist' in item && typeof item.artist === 'string' ? item.artist : '';
const playlistSubtitle = (pl: Playlist | Album | SearchItem): string => {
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

/** The first of the candidates that is there; the album list wins over a raw first result. */
const pickTopResult = (...candidates: (SearchItem | undefined)[]): SearchItem | null =>
  candidates.find((item) => item !== undefined) ?? null;

const chunk = <T,>(list: T[], size: number): T[][] => {
  const rows: T[][] = [];
  for (let i = 0; i < list.length; i += size) rows.push(list.slice(i, i + size));
  return rows;
};

const useDebounced = <T,>(value: T, ms: number): T => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
};

/** One album or playlist result row: artwork, title, and how to read it. */
const ResultRow = ({
  uri,
  title,
  subtitle,
  accessibilityLabel,
  round,
  onPress,
  trailing,
}: {
  uri?: string;
  title: string;
  subtitle: string;
  accessibilityLabel: string;
  round?: boolean;
  onPress: () => void;
  trailing?: React.ReactNode;
}) => (
  <Pressable
    onPress={onPress}
    className="flex-row items-center gap-3 px-2.5 py-2 rounded-md active:bg-s2"
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
  >
    <Artwork uri={uri} size={44} rings={round} className={round ? 'rounded-full' : 'rounded-sm'} />
    <View className="flex-1 min-w-0 gap-0.5">
      <Text numberOfLines={1} className="text-tm font-medium text-t1">
        {title}
      </Text>
      <Text numberOfLines={1} className="text-t2 text-bs">
        {subtitle}
      </Text>
    </View>
    {trailing}
  </Pressable>
);

const RecentSearches = ({
  searches,
  onPick,
  onRemove,
  onClear,
}: {
  searches: string[];
  onPick: (query: string) => void;
  onRemove: (query: string) => void;
  onClear: () => void;
}) => {
  const { t } = useTranslation(['search', 'common']);
  return (
    <View className="gap-0.5">
      <View className="flex-row items-baseline justify-between mb-1">
        <Text className="text-h2 font-semibold text-t1">{t('recentSearches')}</Text>
        <Pressable onPress={onClear} accessibilityRole="button" accessibilityLabel={t('clearRecent')}>
          <Text className="text-t2 text-ll">{t('common:actions.clear')}</Text>
        </Pressable>
      </View>
      {searches.map((entry) => (
        <View key={entry} className="flex-row items-center gap-1">
          <Pressable
            onPress={() => onPick(entry)}
            className="flex-1 flex-row items-center gap-3 h-11 rounded-md active:bg-s2"
            accessibilityRole="button"
            accessibilityLabel={t('searchForEntry', { entry })}
          >
            <Icon name="history" size={16} color="#7E7E8C" />
            <Text className="flex-1 text-bm text-t2" numberOfLines={1}>
              {entry}
            </Text>
          </Pressable>
          <IconButton
            icon={<Icon name="close" size={14} color="#9A9AA8" />}
            size={32}
            onPress={() => onRemove(entry)}
            accessibilityLabel={t('removeEntry', { entry })}
          />
        </View>
      ))}
    </View>
  );
};

export const SearchScreen = () => {
  const { t } = useTranslation(['search', 'common', 'library']);
  const navigation = useNavigation<any>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const mode = useModeStore((state) => state.mode);
  const setMode = useModeStore((state) => state.setMode);
  const playTrack = usePlayerStore((state) => state.playTrack);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const recent = useRecentSearchesStore((state) => state.searches);

  // The `q` param is still accepted for a search opened from another screen.
  const route = useRoute<any>();
  const linkedQuery: string | undefined = route.params?.q;
  // An own playlist's "Add songs" opens this screen "adding to" it.
  const addTo: string | undefined = route.params?.addTo;
  const addToName: string | undefined = route.params?.addToName;
  useEffect(() => {
    if (!linkedQuery) return;
    setQuery(linkedQuery);
    setFilter('all');
    navigation.setParams({ q: undefined });
  }, [linkedQuery, navigation]);

  const q = useDebounced(query.trim(), 350);
  const typed = query.trim();
  const parsedLink = useMemo(() => parseYouTubeLink(query), [query]);
  // Online means Online Mode *and* a network: either one being down searches the phone instead.
  const net = useNetInfo();
  const connected = !!net.isConnected && net.isInternetReachable !== false;
  const modeOnline = mode === 'online';
  const online = modeOnline && connected;
  // "Add to playlist" mode: only where the playlist can be written to.
  const addMode = !!addTo && online;
  const bottom = useBottomOverlayHeight();

  // The songs already added to the playlist from here; the + turns into a check.
  const [added, setAdded] = useState<Set<string>>(new Set());

  const addTrack = async (track: Track) => {
    if (!addTo) return;
    setAdded((prev) => new Set(prev).add(track.id));
    try {
      await api.addToPlaylist(addTo, [track]);
      useLibraryStore
        .getState()
        .reloadPlaylists()
        .catch((e) =>
          showErrorSnackbar(
            e,
            () =>
              void useLibraryStore
                .getState()
                .reloadPlaylists()
                .catch(() => {}),
            t('library:error.couldNotLoadPlaylists'),
          ),
        );
    } catch (e: any) {
      setAdded((prev) => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
      showErrorSnackbar(e, () => void addTrack(track), t('couldNotAddSong'));
    }
  };

  // Leaves add mode and opens the playlist with its new songs. Not goBack: this is a tab's
  // first screen, and going back from it lands on Home, not on the playlist.
  const doneAdding = () => {
    const playlistId = addTo;
    setAdded(new Set());
    navigation.setParams({ addTo: undefined, addToName: undefined });
    if (playlistId) navigation.navigate('Playlist', { id: playlistId });
  };

  const addButton = (track: Track) => {
    const isAdded = added.has(track.id);
    return (
      <IconButton
        icon={<Icon name={isAdded ? 'check' : 'plus'} size={18} color={isAdded ? '#00E28A' : '#9A9AA8'} />}
        size={32}
        onPress={() => addTrack(track)}
        disabled={isAdded}
        accessibilityLabel={
          isAdded
            ? t('library:row.added', { title: track.title })
            : t('library:row.addToPlaylist', { title: track.title })
        }
      />
    );
  };

  const showGenres = online && (!q || filter === 'genres') && !parsedLink;
  const genres = useAsync(() => api.genres(), [], { enabled: showGenres, cacheKey: 'search:genres' });
  const openGenre = (g: Genre) => {
    setQuery(genreQuery(g));
    setFilter('all');
  };
  const results = usePagedList<SearchItem>((cursor) => api.search(q, toSearchType(filter), cursor), [q, filter], {
    // Waits for the debounce to catch up, so switching chips mid-typing doesn't search a stale query.
    // YouTube links load directly without normal search.
    enabled: online && q.length > 0 && q === typed && filter !== 'genres' && !parsedLink,
  });

  const linkResult = useAsync(
    async () => {
      if (!parsedLink) return null;
      if (parsedLink.kind === 'song') {
        const track = await api.track(parsedLink.id);
        return { kind: 'song' as const, track };
      } else {
        const playlist = await api.playlist(parsedLink.id);
        return { kind: 'playlist' as const, playlist };
      }
    },
    [parsedLink?.kind, parsedLink?.id],
    { enabled: online && !!parsedLink },
  );

  // Autocomplete while typing, asked for once typing pauses; closed by picking one, submitting
  // or leaving the field. The previous list stays up while the next one loads.
  const [suggesting, setSuggesting] = useState(false);
  const sq = useDebounced(typed, 250);
  const suggestionsOn = online && suggesting && sq.length > 0 && sq.length <= 200 && !parsedLink;
  const suggested = useAsync(() => api.suggestions(sq), [sq], { enabled: suggestionsOn });
  const suggestions = suggestionsOn && typed ? (suggested.data ?? []).slice(0, 8) : [];

  const addRecent = useRecentSearchesStore((state) => state.add);
  const removeRecent = useRecentSearchesStore((state) => state.remove);
  const clearRecent = useRecentSearchesStore((state) => state.clear);
  // Every way a search is committed remembers the query for the Recent searches list.
  const remember = () => {
    if (typed) addRecent(typed);
  };
  const runSearch = (value: string) => {
    setQuery(value);
    setSuggesting(false);
    addRecent(value);
    Keyboard.dismiss();
  };
  const pickSuggestion = (s: string) => runSearch(s);

  const items = q ? results.items : [];
  const tracks = items.filter((i): i is TrackHit => i.kind === 'track');
  const artists = items.filter((i): i is ArtistHit => i.kind === 'artist');
  // The Albums and Playlists chips ask the server for that type, so a playlist hit that comes back
  // album-shaped still lands in the playlists list; on the All tab each kind goes to its section.
  const albumItems: AlbumHit[] = filter === 'playlists' ? [] : items.filter((i): i is AlbumHit => i.kind === 'album');
  const playlistItems =
    filter === 'playlists'
      ? items.filter(
          (i): i is Extract<SearchItem, { kind: 'playlist' }> | Extract<SearchItem, { kind: 'album' }> =>
            i.kind === 'playlist' || i.kind === 'album',
        )
      : items.filter((i): i is Extract<SearchItem, { kind: 'playlist' }> => i.kind === 'playlist');

  const firstAlbum: SearchItem | undefined = albumItems[0];
  const firstItem: SearchItem | undefined = items[0];
  const topResult = pickTopResult(firstAlbum, firstItem);
  // The All tab previews five songs; a chip shows every song loaded so far.
  const listedTracks = filter === 'all' ? tracks.slice(0, 5) : tracks;

  // The songs on the phone (downloads and music folders), searched with the same query while offline.
  const deviceTracks = usePhoneTracks();
  const localMatches = useMemo(() => (online ? [] : searchLocalTracks(deviceTracks, q)), [online, deviceTracks, q]);
  const localAlbumGroups = useMemo(() => groupLocalByAlbum(localMatches), [localMatches]);
  const localArtistGroups = useMemo(() => groupLocalByArtist(localMatches), [localMatches]);

  const savedPlaylists = useOfflinePlaylistsStore((state) => state.playlists);
  const localPlaylists = useMemo(() => {
    if (online || !q.trim()) return [];
    const query = foldForSearch(q);
    return savedPlaylists.filter(
      (pl) => foldForSearch(pl.name).includes(query) || (pl.owner && foldForSearch(pl.owner).includes(query)),
    );
  }, [online, savedPlaylists, q]);

  const phoneSongs = useLocalMusicStore((state) => state.songs);
  const hiddenFolders = useLocalMusicStore((state) => state.hidden);
  const allFolders = useMemo(
    () => musicFolders({ songs: phoneSongs, hidden: hiddenFolders }),
    [phoneSongs, hiddenFolders],
  );
  const matchingFolders = useMemo(() => {
    if (online || !q.trim()) return [];
    const query = foldForSearch(q);
    return allFolders.filter((f) => {
      const displayName = folderLabel(f);
      if (foldForSearch(displayName).includes(query) || foldForSearch(f.path).includes(query)) return true;
      return phoneSongs.some(
        (s) =>
          (s.folder || 'Internal storage') === f.path &&
          matchesLocalQuery({ title: s.title, artist: s.artist ?? '', album: s.album }, q),
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the folder labels follow the language
  }, [online, allFolders, phoneSongs, q, t]);

  const playLocal = (track: Track, queue: Track[]) => playTrack(track, queue, { kind: 'Search', name: q });

  return (
    <Screen scrollable={false}>
      {/* Search Header */}
      <Header
        titleAlign="start"
        title={online ? t('pageTitle') : t('deviceTitle')}
        left={
          <IconButton
            icon={<Icon name="back" size={20} color="#FFFFFF" />}
            size={40}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('common:actions.back')}
          />
        }
        right={
          online ? (
            <View className="flex-row items-center gap-1.5 h-[26px] px-2.5 rounded-full bg-accbg">
              <View className="w-1.5 h-1.5 rounded-full bg-acc" />
              <Text className="text-ls font-semibold text-acc">{t('common:connection.online')}</Text>
            </View>
          ) : modeOnline ? (
            // Online mode with no connection: the same words as Settings and the web build. It
            // read OFFLINE here (`online` already includes the connection), beside an "Online" toggle.
            <View className="flex-row items-center gap-1.5 h-[26px] px-2.5 rounded-full bg-goldbg">
              <View className="w-1.5 h-1.5 rounded-full bg-gold" />
              <Text className="text-ls font-semibold text-gold">{t('common:connection.noInternet')}</Text>
            </View>
          ) : (
            <View className="flex-row items-center gap-1.5 h-[26px] px-2.5 rounded-full bg-goldbg">
              <View className="w-1.5 h-1.5 rounded-full bg-gold" />
              <Text className="text-ls font-semibold text-gold">{t('common:connection.chipOffline')}</Text>
            </View>
          )
        }
      />

      <View className="flex-1 pt-2">
        {/* Search Field */}
        <View className="px-5">
          <Field
            icon={<Icon name="search" size={18} color="#7E7E8C" />}
            placeholder={online ? t('placeholderOnline') : t('placeholderDevice')}
            value={query}
            maxLength={SEARCH_MAX_LENGTH}
            onChangeText={(v) => {
              setQuery(v);
              setSuggesting(true);
            }}
            onSubmitEditing={() => {
              setSuggesting(false);
              remember();
            }}
            onBlur={() => setSuggesting(false)}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel={online ? t('placeholderOnline') : t('placeholderDevice')}
            clearButton={query.length > 0}
            onClear={() => setQuery('')}
          />
        </View>

        {/* Scope Chips - hidden for pasted YouTube links */}
        {!parsedLink && (
          <View className="my-3">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
            >
              {(online ? ONLINE_FILTERS : OFFLINE_FILTERS).map((f) => (
                <Chip
                  key={f}
                  label={t(`chips.${f}`)}
                  onPress={() => setFilter(f)}
                  active={filter === f}
                  variant={online ? 'default' : 'gold'}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {suggestions.length > 0 ? (
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: bottom }}
            keyboardShouldPersistTaps="handled"
            accessibilityLabel={t('field.suggestions')}
          >
            {suggestions.map((s) => (
              <Pressable
                key={s}
                onPress={() => pickSuggestion(s)}
                className="flex-row items-center gap-3 h-12 px-2 rounded-md active:bg-s2"
                accessibilityRole="button"
                accessibilityLabel={s}
              >
                <Icon name="search" size={16} color="#7E7E8C" />
                <Text className="flex-1 text-bm text-t2" numberOfLines={1}>
                  {s.toLowerCase().startsWith(typed.toLowerCase()) ? (
                    <>
                      {s.slice(0, typed.length)}
                      <Text className="text-bm font-semibold text-t1">{s.slice(typed.length)}</Text>
                    </>
                  ) : (
                    s
                  )}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : online ? (
          /* ONLINE SEARCH RESULTS (M03) */
          <ScrollView
            className="flex-1"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: bottom,
              gap: 16,
            }}
            keyboardShouldPersistTaps="handled"
          >
            {addMode && (
              <View className="bg-s1 border border-ln rounded-md p-3.5 flex-row items-center gap-3">
                <View className="flex-1 gap-0.5 min-w-0">
                  <Text className="text-acc text-ll" numberOfLines={1}>
                    {addToName ? t('addingTo', { name: addToName }) : t('addingToPlaylist')}
                  </Text>
                  <Text className="text-t3 text-bs">
                    {added.size > 0 ? t('addedMore', { count: added.size }) : t('searchForMore')}
                  </Text>
                </View>
                <Button variant="accent" size="sm" onPress={doneAdding}>
                  {t('done')}
                </Button>
              </View>
            )}

            {!q && recent.length > 0 && (
              <RecentSearches searches={recent} onPick={runSearch} onRemove={removeRecent} onClear={clearRecent} />
            )}

            {q.length > 0 && !showGenres && !parsedLink && (
              <View className="flex-row items-center gap-2">
                <Icon name="cloud" size={14} color="#7E7E8C" />
                <Text className="text-t3 text-bs">
                  {results.loading && items.length === 0 ? t('searching') : t('resultCount', { count: items.length })}
                </Text>
              </View>
            )}

            {/* On demand: the AI turns the query into a few searches (components/ai) */}
            {online && q.length > 0 && !showGenres && !parsedLink && (filter === 'all' || filter === 'songs') && (
              <AiSearchPicks key={q} query={q} />
            )}

            {parsedLink ? (
              linkResult.loading ? (
                <StateView loading empty={t('openingLink')} />
              ) : linkResult.error || !linkResult.data ? (
                <StateView
                  error={new Error(t('couldntOpenLink'))}
                  message={t('couldntOpenLink')}
                  onRetry={linkResult.refetch}
                />
              ) : linkResult.data.kind === 'song' ? (
                (() => {
                  const track = linkResult.data.track;
                  return (
                    <View className="-mx-2.5 gap-0.5">
                      <SongRow
                        track={track}
                        isActive={currentTrack?.id === track.id}
                        onPress={() => {
                          // Links aren't kept as recent searches (desktop does the same).
                          playTrack(track, [track], {
                            kind: 'Search',
                            name: track.title,
                          });
                        }}
                        trailing={addMode ? addButton(track) : undefined}
                      />
                    </View>
                  );
                })()
              ) : (
                (() => {
                  const pl = linkResult.data.playlist;
                  const title = playlistTitle(pl);
                  const subtitle = playlistSubtitle(pl);

                  return (
                    <View className="-mx-2.5 gap-0.5">
                      <ResultRow
                        uri={pl.thumbnail || artworkUrl(pl, 64)}
                        title={title}
                        subtitle={subtitle}
                        accessibilityLabel={t('playlistAria', { title })}
                        onPress={() => {
                          navigation.navigate('Playlist', { id: parsedLink.id });
                        }}
                        trailing={
                          <IconButton
                            icon={<Icon name="more" size={16} color="#7E7E8C" />}
                            size={32}
                            onPress={() => useCollectionMenuStore.getState().open({ kind: 'playlist', item: pl })}
                            accessibilityLabel={t('moreOptions', { title })}
                          />
                        }
                      />
                    </View>
                  );
                })()
              )
            ) : showGenres ? (
              <View className="gap-3">
                <Text className="text-h2 font-semibold text-t1">{t('browseCategories')}</Text>
                {chunk(genres.data ?? DEFAULT_GENRES, 2).map((row, r) => (
                  <View key={r} className="flex-row gap-2.5">
                    {row.map((g, i) => (
                      <GenreCard key={g.id} genre={g} index={r * 2 + i} onPress={() => openGenre(g)} />
                    ))}
                    {row.length === 1 && <View className="flex-1" />}
                  </View>
                ))}
              </View>
            ) : !q ? (
              <StateView empty={t('emptyOnline')} emptyIcon="search" />
            ) : results.loading && items.length === 0 ? (
              <StateView loading variant="rows" empty={t('searching')} emptyIcon="search" />
            ) : items.length === 0 ? (
              <StateView
                error={results.error}
                onRetry={results.refetch}
                empty={t('noResultsFor', { query: q })}
                emptyIcon="search"
              />
            ) : (
              <>
                {/* Top result card */}
                {topResult && (
                  <View className="gap-2.5">
                    <Text className="text-ov font-semibold text-t3 uppercase">{t('topResult')}</Text>
                    <Pressable
                      onPress={() => {
                        remember();
                        if (topResult.kind === 'album') navigation.navigate('Album', { id: topResult.id });
                        else if (topResult.kind === 'artist') navigation.navigate('Artist', { id: topResult.id });
                        else if (topResult.kind === 'track')
                          playTrack(topResult, tracks, { kind: 'Search', name: t('queueName', { query: q }) });
                        else if (topResult.kind === 'playlist') navigation.navigate('Playlist', { id: topResult.id });
                      }}
                      className="bg-s1 border border-ln rounded-lg p-3 flex-row items-center gap-3.5"
                      accessibilityRole="button"
                    >
                      <Artwork
                        uri={artworkUrl(topResult, 140)}
                        size={76}
                        rings
                        className={topResult.kind === 'artist' ? 'rounded-full' : 'rounded-sm'}
                      />
                      <View className="flex-1 gap-1 justify-center min-w-0">
                        <Text className="text-tl font-semibold text-t1 truncate" numberOfLines={1}>
                          {playlistTitle(topResult)}
                        </Text>
                        <Text className="text-t2 text-bs truncate" numberOfLines={1}>
                          {topResult.kind === 'album'
                            ? topResult.year
                              ? t('sub.albumByYear', { artist: topResult.artist, year: topResult.year })
                              : t('sub.albumBy', { artist: topResult.artist })
                            : topResult.kind === 'artist'
                              ? t('sub.artist')
                              : topResult.kind === 'track'
                                ? t('sub.trackAlbum', {
                                    artist: topResult.artist,
                                    album: topResult.album || t('sub.single'),
                                  })
                                : t('sub.playlist')}
                        </Text>
                        <View className="flex-row items-center gap-1.5 mt-0.5">
                          <Badge
                            label={
                              'source' in topResult && topResult.source === 'local'
                                ? t('onThisDevice')
                                : t('needsInternet')
                            }
                            variant={'source' in topResult && topResult.source === 'local' ? 'local' : 'cloud'}
                            icon={
                              <Icon
                                name={'source' in topResult && topResult.source === 'local' ? 'smartphone' : 'cloud'}
                                size={10}
                                color={'source' in topResult && topResult.source === 'local' ? '#FFC24D' : '#00E28A'}
                              />
                            }
                          />
                          {'trackCount' in topResult && topResult.trackCount ? (
                            <Badge label={t('trackCount', { count: topResult.trackCount })} variant="neutral" />
                          ) : null}
                        </View>
                      </View>
                      <View className="w-[52px] h-[52px] rounded-full items-center justify-center bg-acc shadow-glow-acc flex-none">
                        <Icon name="play" size={22} color="#000000" />
                      </View>
                      {addMode && topResult.kind === 'track' && addButton(topResult)}
                      {(topResult.kind === 'album' || topResult.kind === 'playlist') && (
                        <IconButton
                          icon={<Icon name="more" size={16} color="#7E7E8C" />}
                          size={32}
                          onPress={() =>
                            useCollectionMenuStore
                              .getState()
                              .open(
                                topResult.kind === 'album'
                                  ? { kind: 'album', item: topResult }
                                  : { kind: 'playlist', item: topResult },
                              )
                          }
                          accessibilityLabel={t('moreOptions', { title: playlistTitle(topResult) })}
                        />
                      )}
                    </Pressable>
                  </View>
                )}

                {/* Songs section */}
                {tracks.length > 0 && (
                  <View className="gap-2.5">
                    <View className="flex-row items-baseline justify-between">
                      <Text className="text-h2 font-semibold text-t1">{t('chips.songs')}</Text>
                      <Pressable
                        onPress={() => setFilter('songs')}
                        className="flex-row items-center gap-0.5 min-h-[48px] justify-center px-2"
                        hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                        accessibilityRole="button"
                        accessibilityLabel={t('seeAll.songs')}
                      >
                        <Text className="text-t2 text-ll">{t('chips.all')}</Text>
                        <Icon name="chevron-right" size={14} color="#9A9AA8" />
                      </Pressable>
                    </View>
                    <View className="-mx-2.5 gap-0.5">
                      {listedTracks.map((item, index) => (
                        <SongRow
                          key={item.id}
                          track={item}
                          index={index}
                          isActive={currentTrack?.id === item.id}
                          onPress={() => {
                            remember();
                            playTrack(item, tracks, { kind: 'Search', name: t('queueName', { query: q }) });
                          }}
                          trailing={addMode ? addButton(item) : undefined}
                        />
                      ))}
                    </View>
                  </View>
                )}

                {/* Artists section */}
                {artists.length > 0 && (
                  <View className="gap-2.5">
                    <Text className="text-h2 font-semibold text-t1">{t('chips.artists')}</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      className="-mx-5"
                      contentContainerStyle={{ gap: 16, paddingHorizontal: 20 }}
                    >
                      {artists.map((item) => (
                        <Pressable
                          key={item.id}
                          onPress={() => {
                            remember();
                            navigation.navigate('Artist', { id: item.id });
                          }}
                          className="w-[84px] items-center gap-1.5"
                          accessibilityRole="button"
                          accessibilityLabel={item.name}
                        >
                          <Artwork uri={artworkUrl(item, 140)} size={84} rings className="rounded-full" />
                          <Text className="text-tm font-medium text-t1 text-center truncate w-full" numberOfLines={1}>
                            {item.name}
                          </Text>
                          <Text className="text-bs text-t3 text-center">
                            {t('common:count.albums', { count: item.albumCount })}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                )}

                {/* Albums section */}
                {albumItems.length > 0 && (
                  <View className="gap-1">
                    <Text className="text-h2 font-semibold text-t1">{t('chips.albums')}</Text>
                    <View className="-mx-2.5 gap-0.5">
                      {albumItems.map((item) => (
                        <ResultRow
                          key={item.id}
                          uri={artworkUrl(item, 64)}
                          title={item.title}
                          subtitle={t('sub.albumBy', { artist: item.artist })}
                          accessibilityLabel={t('albumAria', { title: item.title, artist: item.artist })}
                          onPress={() => {
                            remember();
                            navigation.navigate('Album', { id: item.id });
                          }}
                          trailing={
                            <IconButton
                              icon={<Icon name="more" size={16} color="#7E7E8C" />}
                              size={32}
                              onPress={() => useCollectionMenuStore.getState().open({ kind: 'album', item })}
                              accessibilityLabel={t('moreOptions', { title: item.title })}
                            />
                          }
                        />
                      ))}
                    </View>
                  </View>
                )}

                {/* Playlists section */}
                {playlistItems.length > 0 && (
                  <View className="gap-1">
                    <Text className="text-h2 font-semibold text-t1">{t('chips.playlists')}</Text>
                    <View className="-mx-2.5 gap-0.5">
                      {playlistItems.map((item) => {
                        const owner = playlistOwner(item);
                        const title = playlistTitle(item);
                        return (
                          <ResultRow
                            key={item.id}
                            uri={artworkUrl(item, 64)}
                            title={title}
                            subtitle={owner ? t('sub.playlistBy', { owner }) : t('sub.playlist')}
                            accessibilityLabel={t('playlistAria', { title })}
                            onPress={() => {
                              remember();
                              navigation.navigate('Playlist', { id: item.id });
                            }}
                            trailing={
                              <IconButton
                                icon={<Icon name="more" size={16} color="#7E7E8C" />}
                                size={32}
                                // The row opens the Playlist page, so its menu is the playlist's too,
                                // also for a hit that came back album-shaped.
                                onPress={() =>
                                  useCollectionMenuStore
                                    .getState()
                                    .open({ kind: 'playlist', item: asPlaylistHit(item) })
                                }
                                accessibilityLabel={t('moreOptions', { title })}
                              />
                            }
                          />
                        );
                      })}
                    </View>
                  </View>
                )}

                {/* Offline search has no pages; a chip's list can ask for the next one. */}
                {filter !== 'all' && results.hasMore && (
                  <LoadMore loading={results.loadingMore} failed={!!results.loadMoreError} onPress={results.loadMore} />
                )}
              </>
            )}
          </ScrollView>
        ) : !online && parsedLink ? (
          /* Pasted link while offline */
          <ScrollView
            className="flex-1"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: bottom,
              gap: 16,
            }}
            keyboardShouldPersistTaps="handled"
          >
            <StateView error={new Error(t('couldntOpenLink'))} message={t('couldntOpenLink')} />
          </ScrollView>
        ) : (
          /* OFFLINE SEARCH RESULTS (M04) */
          <ScrollView
            className="flex-1"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: bottom,
              gap: 16,
            }}
            keyboardShouldPersistTaps="handled"
          >
            {/* Offline info strip */}
            <View className="flex-row items-center gap-2.5 p-2.5 px-3.5 bg-goldbg border border-[rgba(255,194,77,0.22)] rounded-md">
              <Icon name="smartphone" size={16} color="#FFC24D" />
              <Text className="text-t2 text-bs flex-1">
                {modeOnline ? t('offlineNoNetwork') : t('offlineLocalOnly')}
              </Text>
            </View>

            {!q ? (
              recent.length > 0 ? (
                <RecentSearches searches={recent} onPick={runSearch} onRemove={removeRecent} onClear={clearRecent} />
              ) : (
                <StateView empty={t('emptyDevice')} emptyIcon="search" />
              )
            ) : filter === 'playlists' ? (
              localPlaylists.length === 0 ? (
                <StateView empty={t('nothingOnPhone', { query: q })} emptyIcon="search" />
              ) : (
                <View className="-mx-2.5 gap-0.5">
                  {localPlaylists.map((pl) => (
                    <ResultRow
                      key={pl.id}
                      uri={artworkUrl(pl, 64)}
                      title={pl.name}
                      subtitle={playlistSubtitle(pl)}
                      accessibilityLabel={t('playlistAria', { title: pl.name })}
                      onPress={() => navigation.navigate('Playlist', { id: pl.id })}
                    />
                  ))}
                </View>
              )
            ) : filter === 'folders' ? (
              matchingFolders.length === 0 ? (
                <StateView empty={t('nothingOnPhone', { query: q })} emptyIcon="search" />
              ) : (
                <View className="-mx-2.5 gap-0.5">
                  {matchingFolders.map((folder) => {
                    const folderName = folderLabel(folder);
                    return (
                      <ResultRow
                        key={folder.path}
                        title={folderName}
                        subtitle={t('common:count.songs', { count: folder.songCount })}
                        accessibilityLabel={t('folderAria', { name: folderName })}
                        onPress={() =>
                          navigation.navigate('TrackList', {
                            kind: 'folder',
                            folder: folder.path,
                            title: folderName,
                          })
                        }
                      />
                    );
                  })}
                </View>
              )
            ) : localMatches.length === 0 ? (
              <StateView empty={t('nothingOnPhone', { query: q })} emptyIcon="search" />
            ) : filter === 'albums' ? (
              <View className="-mx-2.5 gap-0.5">
                {localAlbumGroups.map((group) => (
                  <ResultRow
                    key={group.id}
                    uri={artworkUrl(group.tracks[0], 64)}
                    title={group.title}
                    subtitle={t('sub.albumBy', { artist: group.artist })}
                    accessibilityLabel={t('playAlbumAria', { title: group.title })}
                    onPress={() => playLocal(group.tracks[0], group.tracks)}
                  />
                ))}
              </View>
            ) : filter === 'artists' ? (
              <View className="-mx-2.5 gap-0.5">
                {localArtistGroups.map((group) => (
                  <ResultRow
                    key={group.id}
                    uri={artworkUrl(group.tracks[0], 64)}
                    title={group.name}
                    subtitle={t('common:count.songs', { count: group.tracks.length })}
                    accessibilityLabel={t('playTrack', { title: group.name })}
                    round
                    onPress={() => playLocal(group.tracks[0], group.tracks)}
                  />
                ))}
              </View>
            ) : (
              <View className="-mx-2.5 gap-0.5">
                {localMatches.map((track, index) => (
                  <SongRow
                    key={`${track.id}:${index}`}
                    track={track}
                    index={index}
                    isActive={currentTrack?.id === track.id}
                    onPress={() => playLocal(track, localMatches)}
                  />
                ))}
              </View>
            )}

            {/* Separated 'Not on this device' block */}
            {!modeOnline && (
              <View className="gap-2.5 pt-2">
                <Text className="text-ov font-semibold text-t3 uppercase">{t('notOnThisDevice')}</Text>
                <View className="bg-s1 border border-ln rounded-lg p-3.5 flex-row items-center gap-3 opacity-75">
                  <View className="w-9 h-9 rounded-sm bg-s3 items-center justify-center flex-none">
                    <Icon name="cloud" size={18} color="#9A9AA8" />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <Text className="text-tm font-medium text-t2">{t('onlineSearch')}</Text>
                    <Text className="text-bs text-t3">{t('goOnlineFullCatalog')}</Text>
                  </View>
                  <Button variant="outline" size="sm" onPress={() => setMode('online')}>
                    {t('goOnline')}
                  </Button>
                </View>
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </Screen>
  );
};
