import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { TFunction } from 'i18next';
import { CAPS } from '../../lib/caps';
import Button from '../../components/ui/Button';
import { transition } from '../../lib/motion';

type LibT = TFunction<['library', 'common']>;

export interface SelectionBarProps {
  t: LibT;
  isSelecting: boolean;
  selectedCount: number;
  onEnqueue: () => void;
  onAddToPlaylist: () => void;
  onDownload: () => void;
  downloadableCount: number;
  onRemoveLiked: () => void;
  likedSelectedCount: number;
  isOffline: boolean;
  onExit: () => void;
}

export const SelectionBar = ({
  t,
  isSelecting,
  selectedCount,
  onEnqueue,
  onAddToPlaylist,
  onDownload,
  downloadableCount,
  onRemoveLiked,
  likedSelectedCount,
  isOffline,
  onExit,
}: SelectionBarProps) => (
  <AnimatePresence>
    {isSelecting && selectedCount > 0 && (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        transition={transition.fast}
        className="absolute bottom-[16px] left-1/2 -translate-x-1/2 z-40 bg-s1/95 backdrop-blur-md border border-ln rounded-full shadow-2xl px-[16px] py-[8px] flex items-center gap-[8px] max-w-[calc(100%-32px)] overflow-x-auto"
        role="toolbar"
        aria-label={t('library:action.selectionActions')}
      >
        <span className="text-body-s font-semibold text-t1 whitespace-nowrap pl-[8px] pr-[4px] flex-none">
          {t('library:selection.count', { count: selectedCount })}
        </span>
        <div className="h-[16px] w-[1px] bg-ln flex-none" />
        <Button
          variant="out"
          size="sm"
          icon="list"
          onClick={onEnqueue}
          aria-label={t('common:actions.addToQueue')}
          data-tip={t('common:actions.addToQueue')}
          className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
        >
          <span className="hidden @[720px]:inline">{t('common:actions.addToQueue')}</span>
        </Button>
        <Button
          variant="out"
          size="sm"
          icon="plus"
          onClick={onAddToPlaylist}
          aria-label={t('library:action.addToPlaylist')}
          data-tip={t('library:action.addToPlaylist')}
          className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
        >
          <span className="hidden @[720px]:inline">{t('library:action.addToPlaylist')}</span>
        </Button>
        {CAPS.downloads && !isOffline && (
          <Button
            variant="out"
            size="sm"
            icon="download"
            onClick={onDownload}
            disabled={downloadableCount === 0}
            aria-label={t('common:actions.download')}
            data-tip={t('common:actions.download')}
            className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
          >
            <span className="hidden @[720px]:inline">{t('common:actions.download')}</span>
          </Button>
        )}
        <Button
          variant="out"
          size="sm"
          icon="heart"
          onClick={onRemoveLiked}
          disabled={likedSelectedCount === 0}
          aria-label={t('library:action.removeFromLiked')}
          data-tip={t('library:action.removeFromLiked')}
          className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
        >
          <span className="hidden @[720px]:inline">{t('library:action.removeFromLiked')}</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon="close"
          onClick={onExit}
          aria-label={t('common:actions.cancel')}
          data-tip={t('common:actions.cancel')}
          className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
        >
          <span className="hidden @[720px]:inline">{t('common:actions.cancel')}</span>
        </Button>
      </motion.div>
    )}
  </AnimatePresence>
);
