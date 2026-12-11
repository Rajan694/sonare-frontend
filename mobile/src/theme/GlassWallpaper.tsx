import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from './ThemeProvider';

/**
 * The Glass theme's wallpaper: the dark base the theme's translucent surfaces sit on, plus four
 * soft colour glows (blue, magenta, teal, amber). There is no real blur on mobile, so the glass
 * bars are tinted instead and these glows give them something to tint. Nothing renders for any
 * other theme.
 */
// Centre (x, y) as fractions of the screen; radius as a fraction of its longer side.
const GLOWS = [
  { id: 'glass-blue', color: '#5a6eff', opacity: 0.45, x: 0.15, y: 0.1, r: 0.6 },
  { id: 'glass-magenta', color: '#c850dc', opacity: 0.35, x: 0.85, y: 0.2, r: 0.52 },
  { id: 'glass-teal', color: '#28c8aa', opacity: 0.3, x: 0.7, y: 0.9, r: 0.55 },
  { id: 'glass-amber', color: '#ffaa50', opacity: 0.22, x: 0.1, y: 0.85, r: 0.45 },
] as const;

export const GlassWallpaper = () => {
  const { id } = useTheme();
  const { width, height } = useWindowDimensions();
  if (id !== 'glass') return null;
  // Pixel geometry in user space: Android's react-native-svg drew nothing for "100%" sizes with
  // a percentage `r`, so the glows were invisible on the emulator.
  const side = Math.max(width, height);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.base]} testID="glass-wallpaper">
      <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
        <Defs>
          {GLOWS.map((glow) => (
            <RadialGradient
              key={glow.id}
              id={glow.id}
              gradientUnits="userSpaceOnUse"
              cx={glow.x * width}
              cy={glow.y * height}
              fx={glow.x * width}
              fy={glow.y * height}
              rx={glow.r * side}
              ry={glow.r * side}
            >
              <Stop offset="0" stopColor={glow.color} stopOpacity={glow.opacity} />
              <Stop offset="1" stopColor={glow.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {GLOWS.map((glow) => (
          <Rect key={glow.id} width={width} height={height} fill={`url(#${glow.id})`} />
        ))}
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  base: { backgroundColor: '#0a0c18' },
});
