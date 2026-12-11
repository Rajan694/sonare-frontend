import React from 'react';
import { View, ScrollView } from 'react-native';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { SongRow } from '../../components/music/SongRow';
import { StateView } from '../../components/ui/StateView';
import { artworkUrl } from '../../data/config';
import { folderLabel, type MusicFolder } from '../../store/localMusic';
import Icon from '../../components/ui/Icon';
import { ResultRow, RecentSearches } from './ResultRow';
import { playlistSubtitle } from './helpers';
import type { Playlist, Track } from '../../data/types';
import { useTranslation } from 'react-i18next';
import { useThemeColors, useHardShadows } from '../../theme';

export interface OfflineResultsProps {
  bottom: number;
  modeOnline: boolean;
  q: string;
  recent: string[];
  runSearch: (value: string) => void;
  removeRecent: (query: string) => void;
  clearRecent: () => void;
  setMode: (m: 'online' | 'offline') => void;
  filter: string;
  localPlaylists: Playlist[];
  matchingFolders: MusicFolder[];
  localMatches: Track[];
  localAlbumGroups: { id: string; title: string; artist: string; tracks: Track[] }[];
  localArtistGroups: { id: string; name: string; tracks: Track[] }[];
  navigation: any;
  currentTrack: Track | null;
  playLocal: (track: Track, queue: Track[]) => void;
}

export const OfflineResults = ({
  bottom,
  modeOnline,
  q,
  recent,
  runSearch,
  removeRecent,
  clearRecent,
  setMode,
  filter,
  localPlaylists,
  matchingFolders,
  localMatches,
  localAlbumGroups,
  localArtistGroups,
  navigation,
  currentTrack,
  playLocal,
}: OfflineResultsProps) => {
  const hard = useHardShadows();
  const { t } = useTranslation(['search', 'common', 'library']);
  const colors = useThemeColors();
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
      {/* Offline info strip */}
      <View className="flex-row items-center gap-2.5 p-2.5 px-3.5 bg-goldbg border border-goldbg2 rounded-md">
        <Icon name="smartphone" size={16} color={colors.goldtx} />
        <Text className="text-t2 text-bs flex-1">{modeOnline ? t('offlineNoNetwork') : t('offlineLocalOnly')}</Text>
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
          <View
            className="bg-s1 border border-ln rounded-lg p-3.5 flex-row items-center gap-3 opacity-75"
            style={hard.card}
          >
            <View className="w-9 h-9 rounded-sm bg-s3 items-center justify-center flex-none">
              <Icon name="cloud" size={18} color={colors.t2} />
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
  );
};
