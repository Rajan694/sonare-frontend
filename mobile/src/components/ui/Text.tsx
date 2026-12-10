import React from 'react';
import { Text as RNText, type TextProps } from 'react-native';

/** Devanagari through Sinhala: Hindi, Bengali, Punjabi (Gurmukhi) and the other Indic scripts. */
const INDIC = /[ऀ-෿]/;

const hasIndic = (node: React.ReactNode): boolean =>
  typeof node === 'string' ? INDIC.test(node) : Array.isArray(node) ? node.some(hasIndic) : false;

/**
 * react-native's Text, set in Geist (the design's UI face). NativeWind only applies a font
 * family when a class asks for one, and React 19 dropped Text.defaultProps, so every screen
 * imports this instead. `font-mono` classes keep JetBrains Mono.
 *
 * Indic text drops the type scale's line height and letter-spacing. With a line height set,
 * Android lays Devanagari out a hair wider than it measured it, so a label in a content-sized
 * box wraps its last word onto a clipped second line. The scripts also need the taller
 * natural line, and joined letters aren't meant to be tracked.
 */
export const Text = React.forwardRef<React.ComponentRef<typeof RNText>, TextProps>(function GeistText(
  { className, style, children, ...props },
  ref,
) {
  const family = className && /\bfont-mono\b/.test(className) ? '' : 'font-sans ';
  const indicStyle = hasIndic(children) ? [style, { letterSpacing: 0, lineHeight: undefined }] : style;
  return (
    <RNText
      ref={ref}
      className={`${family}${className ?? ''}`}
      style={indicStyle}
      maxFontSizeMultiplier={props.maxFontSizeMultiplier ?? 1.35}
      {...props}
    >
      {children}
    </RNText>
  );
});
