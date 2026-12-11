import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Keyboard } from 'react-native';
import { Text } from '../components/ui/Text';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useNetInfo } from '@react-native-community/netinfo';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { Field } from '../components/ui/Field';
import { Chip } from '../components/ui/Chip';
import { StateView } from '../components/ui/StateView';
import { IconButton } from '../components/ui/IconButton';
import { useModeStore } from '../store/mode';
import { usePlayerStore } from '../store/player';
import { useLibraryStore } from '../store/library';
import { folderLabel, musicFolders, useLocalMusicStore } from '../store/localMusic';
import { useOfflineTracks } from '../store/streamCache';
import { useOfflinePlaylistsStore } from '../store/offlinePlaylists';
import { useRecentSearchesStore } from '../store/recentSearches';
import { SEARCH_MAX_LENGTH } from '../../../shared/search/recentSearches';
import { api } from '../data/api';
import { useAsync } from '../data/hooks';
import { usePagedList } from '../hooks/usePagedList';
import type { SearchItem, Track } from '../data/types';
import Icon from '../components/ui/Icon';
import { genreQuery, type Genre } from '../components/music/GenreCard';
import {
  foldForSearch,
  groupLocalByAlbum,
  groupLocalByArtist,
  matchesLocalQuery,
  searchLocalTracks,
} from '../lib/localSearch';
import { parseYouTubeLink } from '../../../shared/catalog/ids';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { useThemeColors } from '../theme';
import { useTranslation } from 'react-i18next';
import { showErrorSnackbar } from '../store/snackbar';
import {
  OFFLINE_FILTERS,
  ONLINE_FILTERS,
  pickTopResult,
  toSearchType,
  useDebounced,
  type AlbumHit,
  type ArtistHit,
  type Filter,
  type TrackHit,
} from './search/helpers';
import { OnlineResults } from './search/OnlineResults';
import { OfflineResults } from './search/OfflineResults';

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
  const colors = useThemeColors();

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
    } catch (e: unknown) {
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
        icon={<Icon name={isAdded ? 'check' : 'plus'} size={18} color={isAdded ? colors.acc : colors.t2} />}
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

  // The songs that play offline (downloads, music folders, streams saved whole), searched with the same query.
  const deviceTracks = useOfflineTracks();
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
            icon={<Icon name="back" size={20} color={colors.t1} />}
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
              <Text className="text-ls font-semibold text-goldtx">{t('common:connection.noInternet')}</Text>
            </View>
          ) : (
            <View className="flex-row items-center gap-1.5 h-[26px] px-2.5 rounded-full bg-goldbg">
              <View className="w-1.5 h-1.5 rounded-full bg-gold" />
              <Text className="text-ls font-semibold text-goldtx">{t('common:connection.chipOffline')}</Text>
            </View>
          )
        }
      />

      <View className="flex-1 pt-2">
        {/* Search Field */}
        <View className="px-5">
          <Field
            icon={<Icon name="search" size={18} color={colors.t3} />}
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
                <Icon name="search" size={16} color={colors.t3} />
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
          <OnlineResults
            bottom={bottom}
            addMode={addMode}
            addToName={addToName}
            added={added}
            doneAdding={doneAdding}
            recent={recent}
            runSearch={runSearch}
            removeRecent={removeRecent}
            clearRecent={clearRecent}
            q={q}
            showGenres={showGenres}
            parsedLink={parsedLink}
            results={results}
            items={items}
            tracks={tracks}
            artists={artists}
            albumItems={albumItems}
            playlistItems={playlistItems}
            topResult={topResult}
            listedTracks={listedTracks}
            filter={filter}
            linkResult={linkResult}
            genresData={genres.data}
            openGenre={openGenre}
            remember={remember}
            navigation={navigation}
            currentTrack={currentTrack}
            playTrack={playTrack}
            addButton={addButton}
            setFilter={setFilter}
          />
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
          <OfflineResults
            bottom={bottom}
            modeOnline={modeOnline}
            q={q}
            recent={recent}
            runSearch={runSearch}
            removeRecent={removeRecent}
            clearRecent={clearRecent}
            setMode={setMode}
            filter={filter}
            localPlaylists={localPlaylists}
            matchingFolders={matchingFolders}
            localMatches={localMatches}
            localAlbumGroups={localAlbumGroups}
            localArtistGroups={localArtistGroups}
            navigation={navigation}
            currentTrack={currentTrack}
            playLocal={playLocal}
          />
        )}
      </View>
    </Screen>
  );
};
