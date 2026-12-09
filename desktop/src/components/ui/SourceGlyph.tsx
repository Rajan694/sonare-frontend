import React from 'react';
import { cn } from '../../lib/cn';
import { CAPS } from '../../lib/caps';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';

interface SourceGlyphProps {
  source: 'local' | 'server';
  className?: string;
}

/**
 * Marks a song that is on this device (a download or a file from a music folder). Songs that
 * need internet get no mark: in a list only the exception is worth the eye's attention, and
 * Now Playing spells out "Needs internet" for the one that is playing.
 */
export const SourceGlyph = ({ source, className }: SourceGlyphProps) => {
  const { t } = useTranslation('common');
  if (!(CAPS.localLibrary && source === 'local')) return null;
  return (
    <span
      className={cn('src src-local', className)}
      role="img"
      aria-label={t('source.onThisDevice')}
      data-tip={t('source.onThisDevice')}
    >
      <Icon name="smartphone" size={12} />
    </span>
  );
};
