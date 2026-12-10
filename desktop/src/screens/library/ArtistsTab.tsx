import React from 'react';
import { Link } from 'react-router-dom';
import type { TFunction } from 'i18next';
import { loadErrorMessage } from '../../api/api';
import type { AsyncState } from '../../api/hooks';
import Artwork, { artVariantAt } from '../../components/music/Artwork';
import Button from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonCircle } from '../../components/ui/Skeleton';
import type { Artist, Page } from '../../types';

type LibT = TFunction<['library', 'common']>;

export interface ArtistsTabProps {
  t: LibT;
  artistsData: Page<Artist> | null;
  artistsLoading: boolean;
  artistsError: Error | null;
  refetchArtists: AsyncState<Page<Artist>>['refetch'];
}

export const ArtistsTab = ({ t, artistsData, artistsLoading, artistsError, refetchArtists }: ArtistsTabProps) => {
  if (artistsError) {
    return (
      <EmptyState
        icon="mic"
        title={t('library:error.couldNotLoadLibrary')}
        description={loadErrorMessage(artistsError)}
        action={
          <Button variant="out" size="sm" icon="sync" onClick={refetchArtists}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex gap-4 flex-wrap">
      {artistsLoading ? (
        <div aria-busy="true" className="flex gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCircle key={i} className="w-[160px] h-[160px]" />
          ))}
        </div>
      ) : (artistsData?.items || []).length === 0 ? (
        <EmptyState icon="mic" title={t('library:empty.artists')} description={t('library:empty.artistsDesc')} />
      ) : (
        artistsData?.items.map((artist, i) => (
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
            <span className="text-label-s text-t3 truncate">
              {artist.following
                ? t('library:artist.following')
                : artist.songCount
                  ? t('library:library.songsInLibrary', { count: artist.songCount })
                  : t('library:artist.fallback')}
            </span>
          </Link>
        ))
      )}
    </div>
  );
};
