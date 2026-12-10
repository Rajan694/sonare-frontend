import { NativeModules } from 'react-native';
import { longPress, tap, toggle } from '../src/lib/haptics';

describe('haptics wrapper (Phase 4d)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('MOB-P4-014 each named effect calls its native method once', () => {
    tap();
    longPress();
    toggle();
    expect(NativeModules.SonareHaptics.tap).toHaveBeenCalledTimes(1);
    expect(NativeModules.SonareHaptics.longPress).toHaveBeenCalledTimes(1);
    expect(NativeModules.SonareHaptics.toggle).toHaveBeenCalledTimes(1);
  });

  it('MOB-P4-015 a missing native module is a no-op, not a crash', () => {
    const saved = NativeModules.SonareHaptics;
    (NativeModules as Record<string, unknown>).SonareHaptics = undefined;
    try {
      const fresh = () => {
        jest.resetModules();
        return require('../src/lib/haptics') as typeof import('../src/lib/haptics');
      };
      const h = fresh();
      expect(() => {
        h.tap();
        h.longPress();
        h.toggle();
      }).not.toThrow();
    } finally {
      (NativeModules as Record<string, unknown>).SonareHaptics = saved;
      jest.resetModules();
    }
  });
});
