import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';
import Icon from '../../components/ui/Icon';
import { CHIPS, type ChipFilter } from './helpers';

export interface ChipsBarProps {
  activeChip: ChipFilter;
  onChip: (id: ChipFilter) => void;
  waitingForNetwork: boolean;
  searchError: string | null;
  isOnline: boolean;
  searchLoading: boolean;
  totalResultsCount: number;
}

export const ChipsBar = ({
  activeChip,
  onChip,
  waitingForNetwork,
  searchError,
  isOnline,
  searchLoading,
  totalResultsCount,
}: ChipsBarProps) => {
  const { t } = useTranslation(['search', 'common', 'library']);
  return (
    <div className="flex items-center justify-between px-4 @[480px]:px-8 pt-6 pb-2 flex-none gap-3">
      {/* Chips row: scrollable with fade mask on phone, inline on wider screens. */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar @[480px]:overflow-visible [mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)] [-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)] @[480px]:mask-none @[480px]:-webkit-mask-none">
        {CHIPS.map((chip) => (
          <button
            key={chip.id}
            aria-pressed={activeChip === chip.id}
            className={cn('chip', activeChip === chip.id && 'chip-on')}
            onClick={() => onChip(chip.id)}
          >
            {t(`chips.${chip.id}`)}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 text-body-s text-t3">
        {waitingForNetwork || searchError ? null : isOnline ? (
          <>
            <Icon name="cloud" size={15} />
            {/* No count until the answer is in: "0 results" mid-search reads as "not found". */}
            <span aria-live="polite">
              {searchLoading ? t('searching') : t('resultCount', { count: totalResultsCount })}
            </span>
          </>
        ) : (
          <>
            <Icon name="smartphone" size={15} />
            <span className="text-goldtx">{t('deviceOnlyMatches', { count: totalResultsCount })}</span>
          </>
        )}
      </div>
    </div>
  );
};
