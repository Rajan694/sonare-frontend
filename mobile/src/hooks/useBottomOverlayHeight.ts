import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayerStore } from '../store/player';

const TAB_BAR_HEIGHT = 64;
const MINI_PLAYER_HEIGHT = 64;
// Gap between the bottom overlay (mini player / tab bar) and the content above it.
const GAP = 16;

/** Height the bottom overlay (tab bar + optional mini player) takes, so screens pad their content to clear it. */
export const useBottomOverlayHeight = (): number => {
  const insets = useSafeAreaInsets();
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  return TAB_BAR_HEIGHT + insets.bottom + (currentTrack ? MINI_PLAYER_HEIGHT : 0) + GAP;
};
