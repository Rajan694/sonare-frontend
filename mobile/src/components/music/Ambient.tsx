import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme';

/**
 * The design's ambient light behind the player: the cover, shrunk and blurred into soft colour,
 * or an ambient colour glow, fading into the theme's ground before the controls. The theme's
 * `ambient` scales how strong the light is (1 on dark; light themes keep it subtle).
 */
export const Ambient = ({ uri, color }: { uri?: string; color?: string | null }) => {
  const { width } = useWindowDimensions();
  const { colors, ambient } = useTheme();
  const colorAnim = useRef(new Animated.Value(color ? 1 : 0)).current;
  const prevColorRef = useRef<string | null | undefined>(color);

  useEffect(() => {
    if (color !== prevColorRef.current) {
      prevColorRef.current = color;
      if (color) {
        colorAnim.setValue(0);
        Animated.timing(colorAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: false,
        }).start();
      }
    }
  }, [color, colorAnim]);

  if (!uri?.startsWith('http') && !uri?.startsWith('file://') && !color) return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height: 560 }]}>
      {color ? (
        <Animated.View
          style={{
            position: 'absolute',
            top: -80,
            left: -60,
            width: width + 120,
            height: 640,
            backgroundColor: color,
            opacity: colorAnim.interpolate({
              inputRange: [0, 1],
              outputRange: [0.15 * ambient, 0.45 * ambient],
            }),
          }}
        />
      ) : null}
      {uri?.startsWith('http') || uri?.startsWith('file://') ? (
        <Image
          source={{ uri }}
          blurRadius={18}
          resizeMode="cover"
          style={{
            position: 'absolute',
            top: -80,
            left: -60,
            width: width + 120,
            height: 640,
            opacity: 0.55 * ambient,
          }}
        />
      ) : null}
      <Svg style={StyleSheet.absoluteFill} width={width} height={560}>
        <Defs>
          <LinearGradient id="ambient-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.bg} stopOpacity={0.25} />
            <Stop offset="0.55" stopColor={colors.bg} stopOpacity={0.5} />
            <Stop offset="0.92" stopColor={colors.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={560} fill="url(#ambient-fade)" />
      </Svg>
    </View>
  );
};
