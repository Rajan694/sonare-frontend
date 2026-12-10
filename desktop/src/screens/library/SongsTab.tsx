import React from 'react';
import type { TFunction } from 'i18next';
import type { LibrarySongs } from '../../api/hooks';
import { loadErrorMessage } from '../../api/api';
import SongRow from '../../components/music/SongRow';
import { Card } from '../../components/ui/Card';
import { trackArtwork, artVariantAt } from '../../components/music/Artwork';
import Button from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import LoadMore from '../../components/ui/LoadMore';
import type { VirtualRows } from '../../lib/useVirtualRows';
import type { PlayingFrom, Track } from '../../types';

type LibT = TFunction<['library', 'common']>;

export interface SongsTabProps {
  t: LibT;
  tracks: Track[];
  view: 'list' | 'grid';
  virtual: VirtualRows;
  currentTrack: Track | null;
  playTrack: (track: Track, newQueue?: Track[], from?: PlayingFrom) => void;
  from: PlayingFrom;
  isSelecting: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string, index: number, e: React.MouseEvent) => void;
  isMostPlayedView: boolean;
  isLikedView: boolean;
  songsFailed: boolean;
  librarySongs: LibrarySongs;
  isSongsTab: boolean;
  isOffline: boolean;
  sourceFilter: 'all' | 'local' | 'server';
  downloadedOnly: boolean;
  activeTab: string;
}

export const SongsTab = ({
  t,
  tracks,
  view,
  virtual,
  currentTrack,
  playTrack,
  from,
  isSelecting,
  selectedIds,
  onToggleSelect,
  isMostPlayedView,
  isLikedView,
  songsFailed,
  librarySongs,
  isSongsTab,
  isOffline,
  sourceFilter,
  downloadedOnly,
  activeTab,
}: SongsTabProps) => (
  <>
    {songsFailed && tracks.length === 0 ? (
      <EmptyState
        icon="wifi-off"
        title={t('library:error.couldNotLoadLibrary')}
        description={loadErrorMessage(librarySongs.error)}
        action={
          <Button variant="out" size="sm" icon="sync" onClick={librarySongs.refetch}>
            {t('common:actions.tryAgain')}
          </Button>
        }
      />
    ) : tracks.length === 0 && !librarySongs.loading ? (
      <EmptyState
        icon="music"
        title={t('library:empty.songs')}
        description={
          activeTab === 'Songs' && !isLikedView
            ? t('library:empty.songsDesc')
            : isLikedView
              ? t('library:empty.liked')
              : t('library:empty.goOnline')
        }
      />
    ) : (
      <>
        {view === 'grid' ? (
          <div className="flex gap-4 flex-wrap">
            {tracks.map((track, i) => (
              <Card
                key={track.id}
                title={track.title}
                subtitle={track.artist}
                artVariant={artVariantAt(i)}
                thumbnail={trackArtwork(track, 140)}
                to={track.albumId ? `/album/${track.albumId}` : undefined}
                onPlay={() => playTrack(track, tracks, from)}
              />
            ))}
          </div>
        ) : (
          <div data-virtual-rows className="flex flex-col gap-0.5 shrink-0" style={virtual.style}>
            {tracks.slice(virtual.start, virtual.end).map((track, i) => {
              const absoluteIndex = virtual.start + i;
              return (
                <SongRow
                  key={track.id}
                  track={track}
                  index={absoluteIndex + 1}
                  isActive={currentTrack?.id === track.id}
                  onClick={() => playTrack(track, tracks, from)}
                  showPlays
                  showPlaysSubtitle={isMostPlayedView}
                  selected={isSelecting ? selectedIds.has(track.id) : undefined}
                  onToggleSelect={isSelecting ? (e) => onToggleSelect(track.id, absoluteIndex, e) : undefined}
                />
              );
            })}
          </div>
        )}
        {/* Load more: only for server-paged views when not filtered to device-only */}
        {(isSongsTab || isLikedView) &&
          !isOffline &&
          sourceFilter !== 'local' &&
          !downloadedOnly &&
          librarySongs.hasMore && (
            <LoadMore
              loading={librarySongs.loadingMore}
              error={librarySongs.moreError}
              onClick={librarySongs.loadMore}
            />
          )}
      </>
    )}
  </>
);
