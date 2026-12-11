import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { useThemeColors } from '../../theme';

interface SourceGlyphProps {
  source: 'local' | 'server';
  size?: 18 | 20;
}

/**
 * Marks a song that is on this phone (a download or a music-folder file). Songs that need
 * internet get no mark: in a list only the exception is worth the eye's attention, and Now
 * Playing spells out "Needs internet" for the one that is playing.
 */
export const SourceGlyph = ({ source, size = 18 }: SourceGlyphProps) => {
  const { t } = useTranslation('common');
  const colors = useThemeColors();
  if (source !== 'local') return null;
  return (
    <View
      className="items-center justify-center rounded-sm"
      accessible
      accessibilityLabel={t('source.onThisDevice')}
      style={{ width: size, height: size, backgroundColor: colors.goldbg }}
    >
      <Icon name="smartphone" size={size - 8} color={colors.goldtx} />
    </View>
  );
};
