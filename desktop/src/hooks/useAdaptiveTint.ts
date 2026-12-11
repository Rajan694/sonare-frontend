import { useEffect } from 'react';
import { useArtColor } from '../lib/useArtColor';
import { trackArtwork } from '../components/music/Artwork';
import { usePlayerStore } from '../store/playerContext';
import { effectiveTheme, setAdaptiveTint } from '../lib/theme';
import { adaptiveColors } from '../../../shared/theme/tokens';
import { hexHue } from '../../../shared/color/artColor';
import { useSettings } from '../storage/settings';
import { useAuth } from '../api/hooks';

/**
 * The Adaptive theme's surfaces follow the playing cover's hue. No track or a colourless cover
 * keeps its resting colours; other themes never read the cover. Needs the player context, so it
 * is mounted inside App (AdaptiveTint) rather than next to useAppliedTheme in AppRoot.
 */
export const useAdaptiveTint = (): void => {
  const settings = useSettings();
  const { user } = useAuth();
  const { currentTrack } = usePlayerStore();
  const adaptive = effectiveTheme(!!user, settings.theme) === 'adaptive';
  const cover = adaptive && currentTrack ? (trackArtwork(currentTrack, 640) ?? null) : null;
  const hue = hexHue(useArtColor(cover));

  useEffect(() => {
    setAdaptiveTint(adaptive && hue !== null ? adaptiveColors(hue) : null);
  }, [adaptive, hue]);
};

export const AdaptiveTint = () => {
  useAdaptiveTint();
  return null;
};
