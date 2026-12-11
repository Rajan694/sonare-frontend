import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme';

/**
 * The design's ambient light behind the player: the cover, shrunk and blurred into soft colour,
 * or an ambient colour glow, fading into the theme's ground before the controls. The theme's
 * `ambient` scales how strong the light is (1 on dark; light themes keep it subtle).
 */
/** How far down the cover light reaches; the blurred cover ends here, under the solid ground. */
const LIGHT_HEIGHT = 560;
const GLASS_TAIL = 320;

export const Ambient = ({ uri, color }: { uri?: string; color?: string | null }) => {
  const { width } = useWindowDimensions();
  const { colors, ambient, id } = useTheme();
  // Glass has a wallpaper instead of a solid ground: past the light, the fade lets go of the
  // ground colour again over GLASS_TAIL px, or the solid band would end in a hard edge.
  const tail = id === 'glass' ? GLASS_TAIL : 0;
  const height = LIGHT_HEIGHT + tail;
  const at = (offset: number) => (offset * LIGHT_HEIGHT) / height;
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
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height }]}>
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
      <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
        <Defs>
          <LinearGradient id="ambient-fade" x1="0" y1="0" x2="0" y2="1">
            {/* One flat array: the gradient clones every child (so no null), and its children type
                won't take single Stops mixed with an array. */}
            {[
              <Stop key="top" offset="0" stopColor={colors.bg} stopOpacity={0.25} />,
              <Stop key="mid" offset={at(0.55)} stopColor={colors.bg} stopOpacity={0.5} />,
              <Stop key="end" offset={at(0.92)} stopColor={colors.bg} stopOpacity={1} />,
              ...(tail
                ? [
                    <Stop key="solid" offset={at(1)} stopColor={colors.bg} stopOpacity={1} />,
                    <Stop key="clear" offset="1" stopColor={colors.bg} stopOpacity={0} />,
                  ]
                : []),
            ]}
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#ambient-fade)" />
      </Svg>
    </View>
  );
};
