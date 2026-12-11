import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SongRow } from '../src/components/music/SongRow';
import { StateView, DetailHeaderSkeleton } from '../src/components/ui/StateView';
import { EmptyState } from '../src/components/ui/EmptyState';
import type { Track } from '../src/data/types';

const track: Track = {
  id: 't-p4f-1',
  title: 'Polish Song',
  artist: 'Polish Artist',
  artistId: 'a-p4f',
  album: 'Polish Album',
  albumId: 'alb-p4f',
  durationMs: 180000,
  source: 'server',
  playCount: 3,
  favourite: false,
  addedAt: Date.now(),
};

const RIPPLE = { color: 'rgba(0, 226, 138, 0.12)', borderless: false };

describe('press feedback, skeletons, empty states (Phase 4f)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('MOB-P4-022 SongRow presses through the shared Pressable (ripple, a11y, long-press)', () => {
    const onPress = jest.fn();
    const view = render(<SongRow track={track} index={0} showIndex onPress={onPress} />);
    const node = view.UNSAFE_getByType('Pressable' as never) as unknown as { props: Record<string, unknown> };
    expect(node.props.android_ripple).toEqual(RIPPLE);
    expect(node.props.accessibilityRole).toBe('button');
    expect(node.props.accessibilityHint).toBeTruthy();
    fireEvent.press(view.getByText('Polish Song'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('MOB-P4-023 StateView rows variant shows skeleton rows, no spinner', () => {
    const view = render(<StateView loading variant="rows" />);
    expect(view.UNSAFE_queryByType('ActivityIndicator' as never)).toBeNull();
    expect(view.toJSON()).toBeTruthy();
  });

  it('MOB-P4-024 StateView grid variant shows card blocks, no spinner', () => {
    const view = render(<StateView loading variant="grid" />);
    expect(view.UNSAFE_queryByType('ActivityIndicator' as never)).toBeNull();
    expect(view.toJSON()).toBeTruthy();
  });

  it('MOB-P4-025 DetailHeaderSkeleton square variant shows a cover beside title lines, no spinner', () => {
    const view = render(<DetailHeaderSkeleton label="Loading…" />);
    expect(view.getByLabelText('Loading…')).toBeTruthy();
    expect(view.UNSAFE_queryByType('ActivityIndicator' as never)).toBeNull();
  });

  it('MOB-P4-026 StateView spinner variant still shows the indicator', () => {
    const view = render(<StateView loading />);
    expect(view.UNSAFE_getByType('ActivityIndicator' as never)).toBeTruthy();
  });

  it('MOB-P4-027 StateView empty renders the shared EmptyState with icon and action', () => {
    const onPress = jest.fn();
    const view = render(
      <StateView empty="No playlists yet." emptyIcon="playlist" emptyAction={{ label: 'New playlist', onPress }} />,
    );
    expect(view.getByTestId('icon-playlist')).toBeTruthy();
    expect(view.getByText('No playlists yet.')).toBeTruthy();
    fireEvent.press(view.getByLabelText('New playlist'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('MOB-P4-028 DetailHeaderSkeleton round variant shows a circle and lines', () => {
    const view = render(<DetailHeaderSkeleton round label="Loading…" />);
    expect(view.getByLabelText('Loading…')).toBeTruthy();
    expect(view.UNSAFE_getAllByType('View' as never).length).toBeGreaterThan(1);
  });

  it('MOB-P4-029 EmptyState compact renders smaller (sheet-friendly)', () => {
    const view = render(<EmptyState icon="playlist" title="No playlists yet" compact />);
    expect(view.getByTestId('icon-playlist')).toBeTruthy();
    const json = view.toJSON() as unknown as { props: { className: string } };
    expect(json.props.className).toContain('py-8');
    expect(json.props.className).not.toContain('py-16');
  });
});
