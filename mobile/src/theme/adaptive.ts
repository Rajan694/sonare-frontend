import { useEffect } from 'react';
import { create } from 'zustand';
import { hexHue } from '../../../shared/color/artColor';
import { useActiveThemeId } from './store';
import { useArtColor } from '../hooks/useArtColor';
import { usePlayerStore } from '../store/player';
import { useTrackArtwork } from '../store/deviceArt';

interface AdaptiveHueState {
  /** The current cover hue (0-360) tinting the adaptive theme's surfaces, or null at rest. */
  hue: number | null;
  setHue: (hue: number | null) => void;
}

/** The current cover hue driving the adaptive theme's tinted surfaces. */
export const useAdaptiveHueStore = create<AdaptiveHueState>((set) => ({
  hue: null,
  setHue: (hue: number | null) => set({ hue }),
}));

/**
 * Mounted once inside ThemeProvider. It does its work only while the active theme is
 * `adaptive`: it reads the current track's cover art URI (the same helper NowPlaying uses),
 * works the cover's colour out with `useArtColor`, turns it into a hue with `hexHue`, and
 * stores it, so `useTheme()` can tint the app's surfaces.
 *
 * `useArtColor` is called from this one place only, so the native module is asked once per
 * cover (it caches by uri).
 */
export const useAdaptiveHueSync = () => {
  const themeId = useActiveThemeId();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const setHue = useAdaptiveHueStore((s) => s.setHue);
  // No track while another theme is on: no cover is read, and the native module is left alone.
  const artUri = useTrackArtwork(themeId === 'adaptive' ? currentTrack : null, 640);
  const artColor = useArtColor(artUri);

  useEffect(() => {
    if (themeId !== 'adaptive') {
      setHue(null);
      return;
    }
    // A cover without a colour (or one still being read) leaves the app on the resting colours.
    setHue(artColor ? hexHue(artColor) : null);
  }, [themeId, artColor, setHue]);
};
