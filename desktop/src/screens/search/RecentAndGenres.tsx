import React from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../../components/ui/Icon';
import { DEFAULT_GENRES, GenreCard, genreName, genreQuery, genreVariant } from '../../components/music/GenreCard';

export interface RecentAndGenresProps {
  recent: string[];
  genres: import('../../components/music/GenreCard').Genre[] | null | undefined;
  onClearRecent: () => void;
  onPickRecent: (entry: string) => void;
  onRemoveRecent: (entry: string) => void;
  onPickGenre: (query: string) => void;
}

export const RecentAndGenres = ({
  recent,
  genres,
  onClearRecent,
  onPickRecent,
  onRemoveRecent,
  onPickGenre,
}: RecentAndGenresProps) => {
  const { t } = useTranslation(['search', 'common', 'library']);
  return (
    <div className="flex flex-col gap-6">
      {recent.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <span className="text-title-l text-t1 font-semibold">{t('recentSearches')}</span>
            <button
              className="text-label-l text-t3 bg-transparent border-0 cursor-pointer hover:text-t1"
              onClick={onClearRecent}
            >
              {t('common:actions.clear')}
            </button>
          </div>
          <div className="flex flex-col gap-0.5">
            {recent.map((entry) => (
              <div key={entry} className="flex items-center gap-1">
                <button
                  className="flex items-center gap-3 grow min-w-0 h-11 px-3 rounded-lg bg-transparent border-0 cursor-pointer text-left hover:bg-s2"
                  aria-label={t('searchForEntry', { entry })}
                  onClick={() => onPickRecent(entry)}
                >
                  <Icon name="clock" size={15} className="text-t3 flex-none" />
                  <span className="grow min-w-0 text-body-m text-t2 truncate">{entry}</span>
                </button>
                <button
                  className="ib ib-28 flex-none"
                  aria-label={t('removeFromRecent', { entry })}
                  data-tip={t('common:actions.remove')}
                  onClick={() => onRemoveRecent(entry)}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <span className="text-title-l text-t1 font-semibold">{t('browseCategories')}</span>
      <div className="grid grid-cols-2 @md:grid-cols-4 gap-3">
        {(genres ?? DEFAULT_GENRES).map((g, i) => (
          <GenreCard
            key={g.id}
            id={g.id}
            name={genreName(g)}
            variant={genreVariant(i)}
            onClick={() => onPickGenre(genreQuery(g))}
          />
        ))}
      </div>
    </div>
  );
};
