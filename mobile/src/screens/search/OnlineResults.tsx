import React from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { Text } from '../../components/ui/Text';
import { Badge } from '../../components/ui/Badge';
import { IconButton } from '../../components/ui/IconButton';
import { Button } from '../../components/ui/Button';
import { SongRow } from '../../components/music/SongRow';
import { Artwork } from '../../components/music/Artwork';
import { StateView } from '../../components/ui/StateView';
import { LoadMore } from '../../components/ui/LoadMore';
import { useCollectionMenuStore } from '../../store/collectionMenu';
import { artworkUrl } from '../../data/config';
import { AiSearchPicks } from '../../components/ai/AiSearchPicks';
import { DEFAULT_GENRES, GenreCard, type Genre } from '../../components/music/GenreCard';
import Icon from '../../components/ui/Icon';
import { ResultRow, RecentSearches } from './ResultRow';
import { useThemeColors, useHardShadows } from '../../theme';
import {
  asPlaylistHit,
  chunk,
  playlistOwner,
  playlistSubtitle,
  playlistTitle,
  type AlbumHit,
  type ArtistHit,
  type PlaylistHit,
  type TrackHit,
} from './helpers';
import type { SearchItem, Track } from '../../data/types';
import { useTranslation } from 'react-i18next';

export interface OnlineResultsProps {
  bottom: number;
  addMode: boolean;
  addToName?: string;
  added: Set<string>;
  doneAdding: () => void;
  recent: string[];
  runSearch: (value: string) => void;
  removeRecent: (query: string) => void;
  clearRecent: () => void;
  q: string;
  showGenres: boolean;
  parsedLink: { kind: 'song' | 'playlist'; id: string } | null;
  results: any;
  items: SearchItem[];
  tracks: TrackHit[];
  artists: ArtistHit[];
  albumItems: AlbumHit[];
  playlistItems: (PlaylistHit | AlbumHit)[];
  topResult: SearchItem | null;
  listedTracks: TrackHit[];
  filter: string;
  linkResult: any;
  genresData: Genre[] | null | undefined;
  openGenre: (g: Genre) => void;
  remember: () => void;
  navigation: any;
  currentTrack: Track | null;
  playTrack: (track: Track, queue: any, opts?: any) => void;
  addButton: (track: Track) => React.ReactNode;
  setFilter: (f: string) => void;
}

export const OnlineResults = ({
  bottom,
  addMode,
  addToName,
  added,
  doneAdding,
  recent,
  runSearch,
  removeRecent,
  clearRecent,
  q,
  showGenres,
  parsedLink,
  results,
  items,
  tracks,
  artists,
  albumItems,
  playlistItems,
  topResult,
  listedTracks,
  filter,
  linkResult,
  genresData,
  openGenre,
  remember,
  navigation,
  currentTrack,
  playTrack,
  addButton,
  setFilter,
}: OnlineResultsProps) => {
  const { t } = useTranslation(['search', 'common', 'library']);
  const colors = useThemeColors();
  const hard = useHardShadows();
  // The key goes along so Now Playing's "Playing from" follows a language switch.
  const searchFrom = {
    kind: 'Search',
    name: t('queueName', { query: q }),
    nameKey: 'search:queueName',
    nameArgs: { query: q },
  };
  return (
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
        <View className="bg-s1 border border-ln rounded-md p-3.5 flex-row items-center gap-3" style={hard.card}>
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
          <Icon name="cloud" size={14} color={colors.t3} />
          <Text className="text-t3 text-bs">
            {results.loading && items.length === 0 ? t('searching') : t('resultCount', { count: items.length })}
          </Text>
        </View>
      )}

      {/* On demand: the AI turns the query into a few searches (components/ai) */}
      {q.length > 0 && !showGenres && !parsedLink && (filter === 'all' || filter === 'songs') && (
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
                      icon={<Icon name="more" size={16} color={colors.t3} />}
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
          {chunk(genresData ?? DEFAULT_GENRES, 2).map((row, r) => (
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
                  else if (topResult.kind === 'track') playTrack(topResult, tracks, searchFrom);
                  else if (topResult.kind === 'playlist') navigation.navigate('Playlist', { id: topResult.id });
                }}
                className="bg-s1 border border-ln rounded-lg p-3 flex-row items-center gap-3.5"
                style={hard.card}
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
                        'source' in topResult && topResult.source === 'local' ? t('onThisDevice') : t('needsInternet')
                      }
                      variant={'source' in topResult && topResult.source === 'local' ? 'local' : 'cloud'}
                      icon={
                        <Icon
                          name={'source' in topResult && topResult.source === 'local' ? 'smartphone' : 'cloud'}
                          size={10}
                          color={'source' in topResult && topResult.source === 'local' ? colors.goldtx : colors.acc}
                        />
                      }
                    />
                    {'trackCount' in topResult && topResult.trackCount ? (
                      <Badge label={t('trackCount', { count: topResult.trackCount })} variant="neutral" />
                    ) : null}
                  </View>
                </View>
                <View
                  className="w-[52px] h-[52px] rounded-full items-center justify-center bg-acc border-btn border-ln shadow-glow-acc flex-none"
                  style={hard.play}
                >
                  <Icon name="play" size={22} color={colors.accink} />
                </View>
                {addMode && topResult.kind === 'track' && addButton(topResult)}
                {(topResult.kind === 'album' || topResult.kind === 'playlist') && (
                  <IconButton
                    icon={<Icon name="more" size={16} color={colors.t3} />}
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
                  <Icon name="chevron-right" size={14} color={colors.t2} />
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
                      playTrack(item, tracks, searchFrom);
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
                        icon={<Icon name="more" size={16} color={colors.t3} />}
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
                          icon={<Icon name="more" size={16} color={colors.t3} />}
                          size={32}
                          // The row opens the Playlist page, so its menu is the playlist's too,
                          // also for a hit that came back album-shaped.
                          onPress={() =>
                            useCollectionMenuStore.getState().open({ kind: 'playlist', item: asPlaylistHit(item) })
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
  );
};
