import React from 'react';
import type { TFunction } from 'i18next';
import { loadErrorMessage } from '../../api/api';
import type { AsyncState } from '../../api/hooks';
import { Card } from '../../components/ui/Card';
import { artVariantAt } from '../../components/music/Artwork';
import Button from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonTiles } from '../../components/ui/Skeleton';
import type { Album, Page } from '../../types';

type LibT = TFunction<['library', 'common']>;

export interface AlbumsTabProps {
  t: LibT;
  albumsData: Page<Album> | null;
  albumsLoading: boolean;
  albumsError: Error | null;
  refetchAlbums: AsyncState<Page<Album>>['refetch'];
}

export const AlbumsTab = ({ t, albumsData, albumsLoading, albumsError, refetchAlbums }: AlbumsTabProps) => {
  if (albumsError) {
    return (
      <EmptyState
        icon="disc"
        title={t('library:error.couldNotLoadLibrary')}
        description={loadErrorMessage(albumsError)}
        action={
          <Button variant="out" size="sm" icon="sync" onClick={refetchAlbums}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex gap-4 flex-wrap">
      {albumsLoading ? (
        <SkeletonTiles count={4} />
      ) : (albumsData?.items || []).length === 0 ? (
        <EmptyState icon="disc" title={t('library:empty.albums')} description={t('library:empty.albumsDesc')} />
      ) : (
        albumsData?.items.map((album, i) => (
          <Card
            key={album.id}
            title={album.title}
            subtitle={album.artist}
            artVariant={artVariantAt(i)}
            thumbnail={album.thumbnail || `/api/v1/albums/${album.id}/artwork?size=140`}
            to={`/album/${album.id}`}
          />
        ))
      )}
    </div>
  );
};
