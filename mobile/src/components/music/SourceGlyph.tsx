import React from 'react';
import { View } from 'react-native';
import Icon from '../ui/Icon';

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
  if (source !== 'local') return null;
  return (
    <View
      className="items-center justify-center rounded-sm"
      accessible
      accessibilityLabel="On this device"
      style={{ width: size, height: size, backgroundColor: 'rgba(255, 194, 77, 0.15)' }}
    >
      <Icon name="smartphone" size={size - 8} color="#FFC24D" />
    </View>
  );
};
