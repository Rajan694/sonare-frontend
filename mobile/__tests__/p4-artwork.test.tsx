import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, render } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import { Artwork } from '../src/components/music/Artwork';
import { durations } from '../src/lib/motion';

const image = (view: ReturnType<typeof render>) => view.UNSAFE_queryAllByType('Image' as never)[0];

const load = (view: ReturnType<typeof render>, afterMs: number) => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() + afterMs);
  act(() => image(view).props.onLoad());
  jest.restoreAllMocks();
};

describe('Artwork fade-in (Phase 4b)', () => {
  let timing: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
    timing = jest.spyOn(Reanimated, 'withTiming');
  });
  afterEach(() => timing.mockRestore());

  it('MOB-P4-003 a slow load fades in with the fast duration token', async () => {
    const view = render(<Artwork uri="https://img/slow.jpg" size={84} />);
    await act(async () => {});
    expect(image(view).props.onLoad).toBeTruthy();
    load(view, 400);
    expect(timing).toHaveBeenCalledWith(1, { duration: durations.fast });
    expect(image(view).props.style[0]).toEqual({ width: 84, height: 84 });
  });

  it('MOB-P4-004 a near-instant (cached) load is shown at once, no fade', async () => {
    const view = render(<Artwork uri="https://img/cached.jpg" size={84} />);
    await act(async () => {});
    load(view, 10);
    expect(timing).not.toHaveBeenCalled();
    expect(image(view).props.style[0]).toEqual({ width: 84, height: 84 });
  });

  it('MOB-P4-005 reduce-motion shows the cover at once even after a slow load', async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    const view = render(<Artwork uri="https://img/slow-reduced.jpg" size={84} />);
    await act(async () => {});
    load(view, 400);
    expect(timing).not.toHaveBeenCalled();
  });

  it('MOB-P4-006 a failed first url fades the fallback in by the same rule', async () => {
    const view = render(<Artwork uri="https://img/gone.jpg" fallbackUri="https://img/small.jpg" size={84} />);
    await act(async () => {});
    act(() => image(view).props.onError());
    load(view, 400);
    expect(image(view).props.source).toEqual({ uri: 'https://img/small.jpg' });
    expect(timing).toHaveBeenCalledWith(1, { duration: durations.fast });
  });
  it('MOB-P4-051 a cover shown once already appears at once elsewhere, even when its load reports late', async () => {
    const first = render(<Artwork uri="https://img/again.jpg" size={84} />);
    await act(async () => {});
    load(first, 400);
    expect(timing).toHaveBeenCalledTimes(1);
    first.unmount();

    // Drawn again (Now Playing opening over its stand-in): visible from the first frame, no fade.
    const again = render(<Artwork uri="https://img/again.jpg" size={84} />);
    await act(async () => {});
    expect(image(again).props.style[1]).toEqual({ opacity: 1 });
    load(again, 400);
    expect(timing).toHaveBeenCalledTimes(1);
  });
});
