import { act, renderHook } from '@testing-library/react-native';
import { useBottomOverlayHeight } from '../src/hooks/useBottomOverlayHeight';
import { usePlayerStore } from '../src/store/player';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

jest.mock('react-native-safe-area-context', () => {
  const mockInset = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }: { children: any }) => children,
    useSafeAreaInsets: () => mockInset,
    __setInsets: (next: Partial<{ top: number; right: number; bottom: number; left: number }>) => {
      Object.assign(mockInset, next);
    },
  };
});

const { __setInsets } = require('react-native-safe-area-context');

describe('useBottomOverlayHeight', () => {
  beforeEach(() => {
    __setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
    usePlayerStore.setState({ currentTrack: null });
  });

  it('MOB-P3-001 returns tab bar plus home indicator; adds mini player when a track loads', () => {
    const { result, rerender } = renderHook(() => useBottomOverlayHeight());
    expect(result.current).toBe(64 + 16); // tab bar + gap

    __setInsets({ bottom: 34 });
    rerender({});
    expect(result.current).toBe(64 + 34 + 16); // + home indicator

    act(() => usePlayerStore.setState({ currentTrack: { id: 't1' } as any }));
    expect(result.current).toBe(64 + 34 + 64 + 16); // + mini player
  });
});
