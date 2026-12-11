import React, { useCallback, useState } from 'react';
import { View, type LayoutChangeEvent, StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../../components/ui/Text';
import { Pressable } from '../../components/ui/Pressable';
import { useSettingsStore } from '../../data/settings';
import { useAuthStore } from '../../data/auth';
import { DEFAULT_THEME, THEME_IDS, type ThemeId } from '../../../../shared/theme/ids';
import { THEMES } from '../../../../shared/theme/tokens';
import { cn } from '../../lib/cn';
import { useThemeColors } from '../../theme';
import { useTranslation } from 'react-i18next';
import type { SettingsSectionId } from './sections';

/** The picker is the design canvas's: three tiles a row, each a small home screen in its theme. */
const PREVIEW_HEIGHT = 92;
const COLS = 3;
const COL_GAP = 8;
const ROW_GAP = 14;

/** Each preview's sample cover (top-left to bottom-right), as in the canvas. */
const coverStops = (id: ThemeId): [string, string] => {
  switch (id) {
    case 'dark':
    case 'glass':
      return ['#3b5bd9', '#1c2a6b'];
    case 'adaptive':
      return ['#a86b25', '#5c3812'];
    case 'vinyl':
      return ['#a8472a', '#5c2115'];
    case 'brutal':
      return ['#a8365a', '#5a1a30'];
  }
};

/**
 * A preview's wallpaper glows, as in the canvas: centre and radii are fractions of the box, colour
 * fades from `opacity` at `from` to nothing. Pixel geometry (userSpaceOnUse) because Android draws
 * nothing for a percentage RadialGradient, and no 'transparent' stops (Android paints those black).
 */
type Glow = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rgb: string;
  opacity: number;
  from?: number;
  invert?: boolean;
};
const WALLPAPER: Partial<Record<ThemeId, Glow[]>> = {
  glass: [
    { cx: 0.15, cy: 0.1, rx: 0.6, ry: 0.5, rgb: 'rgb(90,110,255)', opacity: 0.45 },
    { cx: 0.85, cy: 0.2, rx: 0.5, ry: 0.45, rgb: 'rgb(200,80,220)', opacity: 0.35 },
    { cx: 0.7, cy: 0.9, rx: 0.55, ry: 0.5, rgb: 'rgb(40,200,170)', opacity: 0.3 },
    { cx: 0.1, cy: 0.85, rx: 0.45, ry: 0.4, rgb: 'rgb(255,170,80)', opacity: 0.22 },
  ],
  adaptive: [{ cx: 0.25, cy: -0.05, rx: 0.7, ry: 0.55, rgb: 'rgb(168,107,37)', opacity: 0.5 }],
  // Vinyl: a faint brown vignette at the edges, clear in the middle.
  vinyl: [{ cx: 0.5, cy: 0.4, rx: 1.2, ry: 0.9, rgb: 'rgb(120,80,40)', opacity: 0.14, from: 0.55, invert: true }],
};

/** Wallpaper layer for a preview (CSS radial-gradient `rx% ry% at cx% cy%`, fading out by 70%). */
const Wallpaper = ({ id, width, height }: { id: ThemeId; width: number; height: number }) => {
  const glows = WALLPAPER[id];
  if (!glows || width <= 0) return null;
  const stops = (g: Glow) =>
    g.invert
      ? [
          <Stop key="a" offset={g.from ?? 0} stopColor={g.rgb} stopOpacity={0} />,
          <Stop key="b" offset={1} stopColor={g.rgb} stopOpacity={g.opacity} />,
        ]
      : [
          <Stop key="a" offset={0} stopColor={g.rgb} stopOpacity={g.opacity} />,
          <Stop key="b" offset={0.7} stopColor={g.rgb} stopOpacity={0} />,
        ];
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        {glows.map((g, i) => (
          <RadialGradient
            key={i}
            id={`wp-${id}-${i}`}
            gradientUnits="userSpaceOnUse"
            cx={g.cx * width}
            cy={g.cy * height}
            fx={g.cx * width}
            fy={g.cy * height}
            rx={g.rx * width}
            ry={g.ry * height}
          >
            {stops(g)}
          </RadialGradient>
        ))}
      </Defs>
      {glows.map((_, i) => (
        <Rect key={i} width={width} height={height} fill={`url(#wp-${id}-${i})`} />
      ))}
    </Svg>
  );
};

/**
 * A small home screen drawn in the tile theme's own tokens (never the active theme's): a cover, two
 * lines of text and a mini player, as in the canvas.
 */
const ThemePreview = ({ id, width }: { id: ThemeId; width: number }) => {
  const { colors: c, radius } = THEMES[id];
  const brutal = id === 'brutal';
  const glass = id === 'glass';
  const [c1, c2] = coverStops(id);

  return (
    <View style={[styles.previewBox, { width, height: PREVIEW_HEIGHT, backgroundColor: c.bg }]} pointerEvents="none">
      <Wallpaper id={id} width={width} height={PREVIEW_HEIGHT} />
      <View style={[styles.cover, { borderRadius: radius.art }, brutal && { borderWidth: 2, borderColor: '#111111' }]}>
        <Svg width={28} height={28}>
          <Defs>
            <LinearGradient id={`cover-${id}`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={28} y2={28}>
              {[<Stop key="a" offset={0} stopColor={c1} />, <Stop key="b" offset={1} stopColor={c2} />]}
            </LinearGradient>
          </Defs>
          <Rect width={28} height={28} fill={`url(#cover-${id})`} />
        </Svg>
      </View>
      <View style={[styles.line, { top: 13, width: 46, height: 6, backgroundColor: c.t1 }]} />
      <View style={[styles.line, { top: 25, width: 30, height: 5, backgroundColor: c.t3 }]} />
      {/* The mini player: accent and offline pills, and the play button. */}
      <View
        style={[
          styles.bar,
          { borderRadius: radius.md, backgroundColor: brutal ? '#ffffff' : glass ? 'rgba(30,32,52,0.52)' : c.s3 },
          !glass && { borderWidth: brutal ? 2 : 1, borderColor: c.ln },
        ]}
      >
        <View style={[styles.pill, { top: 9, backgroundColor: c.acc }]} />
        <View style={[styles.pill, { top: 18, backgroundColor: c.gold }]} />
      </View>
      {/* Outside the bar so the brutal hard shadow isn't clipped. */}
      <View
        style={[
          styles.play,
          { backgroundColor: c.acc },
          brutal ? { borderWidth: 2, borderColor: '#111111', boxShadow: '3px 3px 0 #111111' } : { borderRadius: 11 },
        ]}
      >
        <Svg width={12} height={12} viewBox="0 0 24 24">
          <Path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill={c.accink} />
        </Svg>
      </View>
    </View>
  );
};

/** One picker tile: the preview (ringed in the accent when chosen), then the theme's name. */
const ThemeTile = ({ id, width, selected }: { id: ThemeId; width: number; selected: boolean }) => {
  const { t } = useTranslation(['settings']);
  const colors = useThemeColors();
  return (
    <View style={[styles.tile, { width }]} pointerEvents="box-none">
      <View>
        <ThemePreview id={id} width={width} />
        {selected && <View testID={`theme-ring-${id}`} style={[styles.ring, { borderColor: colors.acc }]} />}
      </View>
      <Text
        className={cn('text-[12px] leading-[16px] text-center', selected ? 'font-bold text-t1' : 'font-medium text-t2')}
        numberOfLines={1}
      >
        {t(`appearance.themes.${id}`)}
      </Text>
    </View>
  );
};

export const AppearanceSection = ({
  layout,
}: {
  layout: (id: SettingsSectionId) => (event: LayoutChangeEvent) => void;
}) => {
  const { t } = useTranslation(['settings', 'common', 'auth']);
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const theme = useSettingsStore((s) => s.theme);
  // Guests always get the default look, so that is the one shown as chosen.
  const current = signedIn ? theme : DEFAULT_THEME;
  const [rowWidth, setRowWidth] = useState(0);
  // 3 columns, column gap 8px: each tile gets an equal third of the row width (less the gaps).
  const tileWidth = rowWidth > 0 ? (rowWidth - (COLS - 1) * COL_GAP) / COLS : 0;

  const onRowLayout = useCallback((event: LayoutChangeEvent) => {
    setRowWidth(event.nativeEvent.layout.width);
  }, []);

  return (
    <View testID="settings-section-appearance" onLayout={layout('appearance')} className="gap-2">
      <Text className="text-ov font-semibold text-t3 uppercase pl-1">{t('appearance.section')}</Text>
      <View
        onLayout={onRowLayout}
        style={{ columnGap: COL_GAP, rowGap: ROW_GAP }}
        className="flex-row flex-wrap"
        accessibilityRole="radiogroup"
        accessibilityLabel={t('appearance.label')}
      >
        {THEME_IDS.map((themeId) => {
          const selected = current === themeId;
          const disabled = !signedIn;
          return (
            <Pressable
              key={themeId}
              testID={`theme-option-${themeId}`}
              onPress={() => {
                if (signedIn) useSettingsStore.getState().update({ theme: themeId });
              }}
              disabled={disabled}
              className={disabled ? 'opacity-50' : undefined}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled }}
              accessibilityLabel={t(`appearance.themes.${themeId}`)}
              accessibilityHint={t(`appearance.descriptions.${themeId}`)}
            >
              <ThemeTile id={themeId} width={tileWidth} selected={selected} />
            </Pressable>
          );
        })}
      </View>
      <Text className="text-bs text-t3 px-1">
        {signedIn ? t('appearance.sectionDescription') : t('appearance.guestHint')}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  tile: { gap: 6 },
  previewBox: { overflow: 'hidden', borderRadius: 14, boxShadow: 'inset 0 0 0 1px rgba(128,128,128,0.35)' },
  cover: { position: 'absolute', left: 10, top: 10, width: 28, height: 28, overflow: 'hidden' },
  line: { position: 'absolute', left: 46, borderRadius: 3 },
  bar: { position: 'absolute', left: 6, right: 6, bottom: 6, height: 32, overflow: 'hidden' },
  pill: { position: 'absolute', left: 8, width: 16, height: 6, borderRadius: 3 },
  play: {
    position: 'absolute',
    right: 11,
    bottom: 11,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The canvas's 2px accent outline, 2px clear of the preview.
  ring: { position: 'absolute', top: -4, left: -4, right: -4, bottom: -4, borderWidth: 2, borderRadius: 18 },
});
