import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from '@sbaiahmed1/react-native-blur';

/** Glass's bar tints, a light wash over the dark blur material, which already keeps labels readable. */
export const GLASS_BAR_TINT = 'rgba(40,30,90,0.18)';
export const GLASS_MINI_TINT = 'rgba(48,38,100,0.18)';
/** Sheets: the lighter frosted pane of the canvas's menus and sheets (white 8% over the blur). */
export const GLASS_SHEET_TINT = 'rgba(255,255,255,0.08)';

/**
 * The frosted ground of Glass's bars (tab bar, rail, mini player) and sheets: a native blur of
 * whatever scrolls under them, with a tint on top. Fills its parent, which should have no
 * background of its own; `style` carries the parent's corner radii (the blur draws its own).
 * Android 12+ blurs on the GPU; 11 and older on the CPU (QmBlurView). In a Modal it blurs the
 * activity behind the Modal's window.
 */
export const GlassBlur = ({ tint, testID, style }: { tint: string; testID?: string; style?: StyleProp<ViewStyle> }) => (
  <BlurView
    testID={testID}
    pointerEvents="none"
    blurType="dark"
    blurAmount={100}
    overlayColor={tint}
    style={[StyleSheet.absoluteFill, style]}
  />
);
