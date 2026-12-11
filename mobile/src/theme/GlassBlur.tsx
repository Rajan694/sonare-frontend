import React from 'react';
import { StyleSheet } from 'react-native';
import { BlurView } from '@sbaiahmed1/react-native-blur';

/** Glass's bar tints, a light wash over the dark blur material, which already keeps labels readable. */
export const GLASS_BAR_TINT = 'rgba(40,30,90,0.18)';
export const GLASS_MINI_TINT = 'rgba(48,38,100,0.18)';

/**
 * The frosted ground of Glass's bars (tab bar, rail, mini player): a native blur of whatever
 * scrolls under them, with a tint on top. Fills its parent, which should have no background
 * of its own. Android 12+ blurs on the GPU; 11 and older on the CPU (QmBlurView).
 */
export const GlassBlur = ({ tint, testID }: { tint: string; testID?: string }) => (
  <BlurView
    testID={testID}
    pointerEvents="none"
    blurType="dark"
    blurAmount={100}
    overlayColor={tint}
    style={StyleSheet.absoluteFill}
  />
);
