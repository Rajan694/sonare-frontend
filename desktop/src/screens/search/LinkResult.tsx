import React from 'react';
import { useTranslation } from 'react-i18next';
import SongRow, { SongTableHeader } from '../../components/music/SongRow';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonRows } from '../../components/ui/Skeleton';
import Button from '../../components/ui/Button';
import type { Track } from '../../types';
import { playlistMenu, playlistSubtitle, playlistTitle } from './helpers';

export const LinkResult = ({
  loading,
  error,
  onRetry,
  linkItem,
  currentTrackId,
  onPlay,
  addTo,
  onAdd,
  added,
}: {
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  linkItem:
    { kind: 'song'; track: Track } | { kind: 'playlist'; playlist: import('../../types').Playlist } | null | undefined;
  currentTrackId: string | undefined;
  onPlay: (track: Track) => void;
  addTo: string | null;
  onAdd: (track: Track) => void;
  added: Set<string>;
}) => {
  const { t } = useTranslation(['search', 'common', 'library']);
  if (loading) return <SkeletonRows count={6} className="pt-2" />;
  if (error || !linkItem)
    return (
      <EmptyState
        icon="info"
        title={t('couldntOpenLink')}
        description={t('linkUnavailable')}
        action={
          <Button variant="out" size="sm" icon="sync" onClick={onRetry}>
            {t('common:actions.tryAgain')}
          </Button>
        }
      />
    );
  if (linkItem.kind === 'song')
    return (
      <div className="flex flex-col gap-2 pt-2">
        <SongTableHeader />
        <SongRow
          track={linkItem.track}
          index={1}
          isActive={currentTrackId === linkItem.track.id}
          onClick={() => onPlay(linkItem.track)}
          onAdd={addTo ? () => onAdd(linkItem.track) : undefined}
          added={added.has(linkItem.track.id)}
        />
      </div>
    );
  return (
    <div className="flex gap-4 flex-wrap pt-2">
      <Card
        title={playlistTitle(linkItem.playlist)}
        subtitle={
          linkItem.playlist.owner
            ? t('sub.playlistBy', { owner: linkItem.playlist.owner })
            : playlistSubtitle(linkItem.playlist)
        }
        artVariant="a1"
        thumbnail={linkItem.playlist.thumbnail || `/api/v1/albums/${linkItem.playlist.id}/artwork?size=140`}
        to={`/playlist/${linkItem.playlist.id}`}
        onMore={(e) => playlistMenu(linkItem.playlist)(e)}
      />
    </div>
  );
};
