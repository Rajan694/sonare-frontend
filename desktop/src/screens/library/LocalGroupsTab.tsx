import React from 'react';
import type { TFunction } from 'i18next';
import { Card } from '../../components/ui/Card';
import { artVariantAt } from '../../components/music/Artwork';
import { EmptyState } from '../../components/ui/EmptyState';
import type { PlayingFrom, Track } from '../../types';

type LibT = TFunction<['library', 'common']>;

export interface LocalGroupsTabProps {
  t: LibT;
  hasLocalTracks: boolean;
  groups: [string, Track[]][];
  playTrack: (track: Track, newQueue?: Track[], from?: PlayingFrom) => void;
  from: PlayingFrom;
}

export const LocalGroupsTab = ({ t, hasLocalTracks, groups, playTrack, from }: LocalGroupsTabProps) => {
  if (!hasLocalTracks) {
    return <EmptyState icon="folder" title={t('library:empty.device')} description={t('library:empty.deviceDesc')} />;
  }
  return (
    <div className="flex gap-4 flex-wrap">
      {groups.map(([name, group], i) => (
        <Card
          key={name}
          title={name}
          subtitle={t('library:library.songs', { count: group.length })}
          artVariant={artVariantAt(i)}
          thumbnail={group.find((track) => track.thumbnail)?.thumbnail}
          onPlay={() => playTrack(group[0], group, from)}
        />
      ))}
    </div>
  );
};
