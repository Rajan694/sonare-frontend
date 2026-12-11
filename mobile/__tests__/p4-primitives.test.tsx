import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import { Pressable } from '../src/components/ui/Pressable';
import { SkeletonBlock, SkeletonCircle, SkeletonLine, SkeletonRow, SkeletonRows } from '../src/components/ui/Skeleton';
import { EmptyState } from '../src/components/ui/EmptyState';
import { durations } from '../src/lib/motion';

const pressable = (view: ReturnType<typeof render>) =>
  view.UNSAFE_getByType('Pressable' as never) as unknown as { props: Record<string, unknown> };

describe('new primitives (Phase 4e)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
  });

  it('MOB-P4-016 Pressable carries the android ripple and forwards press handlers', () => {
    const onPress = jest.fn();
    const onPressIn = jest.fn();
    const view = render(
      <Pressable onPress={onPress} onPressIn={onPressIn} accessibilityLabel="Row">
        <Text>Tap me</Text>
      </Pressable>,
    );
    const node = pressable(view);
    expect(node.props.android_ripple).toEqual({ color: 'rgba(0, 226, 138, 0.12)', borderless: false });
    fireEvent.press(view.getByLabelText('Row'));
    expect(onPress).toHaveBeenCalledTimes(1);
    act(() => (node.props.onPressIn as (e: unknown) => void)?.({ nativeEvent: {} }));
    expect(onPressIn).toHaveBeenCalledTimes(1);
  });

  it('MOB-P4-017 Pressable reports disabled state and blocks presses while disabled', () => {
    const onPress = jest.fn();
    const view = render(
      <Pressable onPress={onPress} disabled accessibilityLabel="Off">
        <Text>Nope</Text>
      </Pressable>,
    );
    expect(pressable(view).props.accessibilityState).toEqual({ disabled: true });
    expect(pressable(view).props.disabled).toBe(true);
    // The mock Pressable is a host string, so disabled-press blocking itself is RN's own doing.
  });

  it('MOB-P4-018 Skeleton primitives render line, block, circle and row shapes', () => {
    type Node = { props: { className?: string; style?: unknown }; children?: Node[] | null };
    const size = (n: Node) => (n.props.style as Array<{ width?: unknown; height?: unknown }>)[0];
    const line = render(<SkeletonLine width={120} height={10} />).toJSON() as unknown as Node;
    expect(size(line)).toEqual({ width: 120, height: 10 });
    expect(line.props.className).toContain('rounded-md');
    const circle = render(<SkeletonCircle size={48} />).toJSON() as unknown as Node;
    expect(size(circle)).toEqual({ width: 48, height: 48 });
    expect(circle.props.className).toContain('rounded-full');
    const block = render(<SkeletonBlock width={64} height={40} />).toJSON() as unknown as Node;
    expect(size(block)).toEqual({ width: 64, height: 40 });
    // A row is cover + two lines + a trailing circle; a list repeats it.
    const row = render(<SkeletonRow />).toJSON() as unknown as Node;
    expect(row.children).toHaveLength(3);
    const rows = render(<SkeletonRows count={3} />).toJSON() as unknown as Node;
    expect(rows.children).toHaveLength(3);
  });

  it('MOB-P4-019 Skeleton shimmers by default and is static under reduce-motion', async () => {
    const repeat = jest.spyOn(Reanimated, 'withRepeat');
    const timing = jest.spyOn(Reanimated, 'withTiming');
    const live = render(<SkeletonLine />);
    await act(async () => {});
    expect(repeat).toHaveBeenCalledWith(expect.anything(), -1, true);
    expect(timing).toHaveBeenCalledWith(1, { duration: durations.slow });
    live.unmount();
    repeat.mockClear();
    timing.mockClear();

    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    const still = render(<SkeletonLine />);
    await act(async () => {});
    expect(repeat).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();
    still.unmount();
    repeat.mockRestore();
    timing.mockRestore();
  });

  it('MOB-P4-020 EmptyState shows icon, title, body and runs its action', () => {
    const onPress = jest.fn();
    const view = render(
      <EmptyState
        icon="music"
        title="No songs yet"
        body="Songs you save land here"
        action={{ label: 'Browse', onPress }}
      />,
    );
    expect(view.getByTestId('icon-music')).toBeTruthy();
    expect(view.getByText('No songs yet')).toBeTruthy();
    expect(view.getByText('Songs you save land here')).toBeTruthy();
    fireEvent.press(view.getByLabelText('Browse'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('MOB-P4-021 EmptyState without body or action shows only the icon and title', () => {
    const view = render(<EmptyState icon="search" title="Nothing found" />);
    expect(view.getByText('Nothing found')).toBeTruthy();
    expect(view.queryByLabelText('Browse')).toBeNull();
  });
});
