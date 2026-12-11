import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { cn } from '../../lib/cn';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, LinearGradient, Stop, Rect, Circle } from 'react-native-svg';
import { artGradients } from '../../data/gradients';
import { durations } from '../../lib/motion';
import { useTheme } from '../../theme';

// An image already in cache is shown at once; only a load that actually took
// a while gets the fade, so scrolling a list of covers doesn't shimmer.
const INSTANT_LOAD_MS = 50;
const BRUTAL_BORDER = 2;
// Covers already shown this session appear at once wherever they're drawn again (the memory cache
// has them): Now Playing opening over its stand-in, say, takes long enough to draw that its cover's
// load looks slow and would fade in.
const shown = new Set<string>();
const SHOWN_LIMIT = 500;
const remember = (uri: string) => {
  if (shown.size >= SHOWN_LIMIT) shown.clear();
  shown.add(uri);
};

// cn() only joins classes, so a caller's rounded-* can't override a default one.
const radius = (className?: string) => (/\brounded-/.test(className ?? '') ? '' : 'rounded-md');

interface ArtworkProps {
  uri?: string;
  /** Tried when `uri` fails to load, e.g. a smaller size that always exists. */
  fallbackUri?: string;
  size: 30 | 40 | 42 | 44 | 48 | 52 | 56 | 64 | 68 | 76 | 84 | 96 | 124 | 132 | 160 | 200 | 240 | 306 | 314;
  gradient?: [string, string];
  className?: string;
  sharedTransitionTag?: string;
  rings?: boolean;
}

export const Artwork = ({
  uri: primaryUri,
  fallbackUri,
  size,
  gradient,
  className,
  sharedTransitionTag,
  rings,
}: ArtworkProps) => {
  const AnimatedImageComponent = Animated.Image as any;
  const AnimatedViewComponent = Animated.View as any;
  const [failed, setFailed] = React.useState<Record<string, true>>({});
  const uri =
    primaryUri && !failed[primaryUri] ? primaryUri : fallbackUri && !failed[fallbackUri] ? fallbackUri : undefined;

  const isHttp = uri?.startsWith('http') || uri?.startsWith('file://');
  const gradKey = uri && artGradients[uri] ? uri : null;
  const hasRings = rings || className?.includes('art-rings');

  const theme = useTheme();
  const brutal = theme.id === 'brutal';
  const brutalArtStyle = brutal ? { borderWidth: BRUTAL_BORDER, borderColor: theme.colors.ln } : {};
  // The generated art clips its own corners inside the Svg: Android draws nothing of an Svg whose
  // overflow-hidden parent has rounded corners (only Neo-brutalist's square ones showed it).
  const corner = /\brounded-(xs|sm|md|lg|xl|2xl|3xl|full)\b/.exec(className ?? '')?.[1] ?? 'md';
  const artRadius = corner === 'full' ? (brutal ? 0 : size / 2) : theme.radius[corner as keyof typeof theme.radius];
  // Inside Neo-brutalist's border: an Svg the full size would cover its right and bottom edges.
  const inner = brutal ? size - 2 * BRUTAL_BORDER : size;

  const opacity = useSharedValue(uri && shown.has(uri) ? 1 : 0);
  const reduceMotion = React.useRef(false);
  const requestedAt = React.useRef(0);
  const requestedUri = React.useRef<string | undefined>(undefined);
  const loadedUri = React.useRef<string | undefined>(undefined);
  if (requestedUri.current !== uri) {
    requestedUri.current = uri;
    requestedAt.current = Date.now();
  }
  React.useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (alive) reduceMotion.current = enabled ?? false;
    });
    return () => {
      alive = false;
    };
  }, []);
  // A new (or fallback) cover starts invisible unless it has been shown before; onLoad decides the
  // fade. A cover already in the memory cache can report onLoad before this effect runs, so don't
  // hide one that has loaded.
  React.useEffect(() => {
    if (loadedUri.current !== uri) opacity.value = uri && shown.has(uri) ? 1 : 0;
  }, [uri, opacity]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const onLoad = () => {
    loadedUri.current = uri;
    const again = !!uri && shown.has(uri);
    if (uri) remember(uri);
    if (reduceMotion.current || again || Date.now() - requestedAt.current < INSTANT_LOAD_MS) {
      opacity.value = 1;
    } else {
      opacity.value = withTiming(1, { duration: durations.fast });
    }
  };

  const imageBaseStyle = cn(radius(className), 'overflow-hidden bg-s3', className);

  if (isHttp && uri) {
    return (
      <AnimatedImageComponent
        source={{ uri }}
        onError={() => setFailed((f) => ({ ...f, [uri]: true }))}
        onLoad={onLoad}
        className={imageBaseStyle}
        style={[{ width: size, height: size }, fadeStyle, brutalArtStyle]}
        sharedTransitionTag={sharedTransitionTag}
        accessibilityIgnoresInvertColors
      />
    );
  }

  // Draw gradient matching the specific variant or a valid gradient; a cover that is missing or
  // can't load (offline, say) gets the design's generated artwork, the same one every time.
  const stops = gradKey ? artGradients[gradKey] : (gradient ?? generatedArt(primaryUri ?? fallbackUri ?? ''));
  if (stops) {
    // Two colours run corner to corner; a third adds a stop in the middle.
    const offsets = stops.length > 2 ? ['0%', '45%', '100%'] : ['0%', '100%'];

    return (
      <AnimatedViewComponent
        className={cn(radius(className), className)}
        style={{ width: size, height: size, ...brutalArtStyle }}
        sharedTransitionTag={sharedTransitionTag}
      >
        <Svg width={inner} height={inner}>
          <Defs>
            <LinearGradient id="grad" x1="0%" y1="0%" x2="82%" y2="100%">
              {offsets.map((offset, i) => (
                <Stop key={offset} offset={offset} stopColor={stops[i]} />
              ))}
            </LinearGradient>
            <ClipPath id="art-clip">
              <Rect width={inner} height={inner} rx={artRadius} ry={artRadius} />
            </ClipPath>
          </Defs>
          <G clipPath="url(#art-clip)">
            <Rect width="100%" height="100%" fill="url(#grad)" />

            {hasRings && (
              <>
                <Circle
                  cx={inner / 2}
                  cy={inner / 2}
                  r={size * 0.3}
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="1"
                  fill="none"
                />
                <Circle
                  cx={inner / 2}
                  cy={inner / 2}
                  r={size * 0.55}
                  stroke="rgba(255,255,255,0.04)"
                  strokeWidth="1"
                  fill="none"
                />
                <Circle
                  cx={inner / 2}
                  cy={inner / 2}
                  r={size * 0.8}
                  stroke="rgba(255,255,255,0.02)"
                  strokeWidth="1"
                  fill="none"
                />
              </>
            )}
          </G>
        </Svg>
      </AnimatedViewComponent>
    );
  }

  return (
    <AnimatedViewComponent
      className={cn(radius(className), 'bg-s3', className)}
      style={{ width: size, height: size, ...brutalArtStyle }}
      sharedTransitionTag={sharedTransitionTag}
    />
  );
};

const GENERATED = Object.values(artGradients);

/** One of the design's a1-a12 gradients, chosen by the cover's address so it doesn't change. */
const generatedArt = (seed: string) => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return GENERATED[Math.abs(h) % GENERATED.length];
};
