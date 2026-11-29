import React from 'react';
import { NativeModules } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { AudioEngine } from '../src/components/music/AudioEngine';
import { usePlayerStore } from '../src/store/player';
import { useModeStore } from '../src/store/mode';
import { useDevicePrefsStore } from '../src/store/devicePrefs';
import { api } from '../src/data/api';
import { WIDGET_UPCOMING, widgetQueue, widgetRowIndex } from '../src/lib/widgetQueue';
import { makeTrack } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const native = NativeModules.SonarePlayer as Record<string, jest.Mock>;
const { mockEventEmitter } = require('../jest.setup');

const tracks = Array.from({ length: 6 }, (_, i) =>
  makeTrack({ id: `yt:w${i}`, title: `Song ${i}`, artist: `Singer ${i}`, durationMs: 240_000 }),
);
const lastSent = () => native.setWidgetQueue.mock.calls.at(-1)?.[0];

describe('widgetQueue', () => {
  const base = { gold: false, shuffle: false, repeat: 'off' as const, seekStep: 10 };

  it('starts one played song before the playing one and counts the time left', () => {
    const q = widgetQueue({ ...base, queue: tracks, index: 2, currentTrack: tracks[2] });
    expect(q.offset).toBe(1);
    expect(q.index).toBe(2);
    expect(q.total).toBe(6);
    expect(q.items.map((i) => i.id)).toEqual(['yt:w1', 'yt:w2', 'yt:w3', 'yt:w4', 'yt:w5']);
    expect(q.items[0]).toEqual({ id: 'yt:w1', title: 'Song 1', artist: 'Singer 1', durationMs: 240_000 });
    // Three songs of 4 min after the playing one.
    expect(q.timeLeft).toBe('12 min left');
  });

  it('starts at the top for the first song and says nothing is left at the end', () => {
    expect(widgetQueue({ ...base, queue: tracks, index: 0, currentTrack: tracks[0] }).offset).toBe(0);
    expect(widgetQueue({ ...base, queue: tracks, index: 5, currentTrack: tracks[5] }).timeLeft).toBe('');
  });

  it('lists at most WIDGET_UPCOMING songs after the playing one', () => {
    const long = Array.from({ length: WIDGET_UPCOMING + 50 }, () => makeTrack());
    const q = widgetQueue({ ...base, queue: long, index: 10, currentTrack: long[10] });
    expect(q.items).toHaveLength(WIDGET_UPCOMING + 2);
    expect(q.total).toBe(WIDGET_UPCOMING + 50);
  });

  it('is empty with nothing playing, keeping the button settings', () => {
    const q = widgetQueue({ ...base, seekStep: 0, queue: [], index: 0, currentTrack: null });
    expect(q).toMatchObject({ items: [], total: 0, timeLeft: '', seekStep: 0 });
  });

  it('finds a tapped row by its song when the queue moved since the widget drew it', () => {
    expect(widgetRowIndex(tracks, 3, 'yt:w3')).toBe(3);
    const moved = [tracks[5], ...tracks.slice(0, 5)];
    expect(widgetRowIndex(moved, 3, 'yt:w3')).toBe(4);
    const twice = [tracks[3], tracks[0], tracks[1], tracks[2], tracks[4], tracks[3]];
    expect(widgetRowIndex(twice, 4, 'yt:w3')).toBe(5);
    expect(widgetRowIndex(tracks, 2, 'yt:gone')).toBe(-1);
  });
});

describe('Player widget wiring', () => {
  beforeAll(() => {
    jest.spyOn(api, 'stream').mockImplementation(async (id: string) => ({ url: `/api/v1/stream/${id}` }) as never);
    render(<AudioEngine />);
  });

  beforeEach(() => {
    act(() => {
      useModeStore.setState({ mode: 'online' });
      useDevicePrefsStore.setState({ seekStep: 10 });
      usePlayerStore.setState({
        currentTrack: tracks[1],
        queue: tracks,
        index: 1,
        playId: 1,
        isPlaying: false,
        positionMs: 30_000,
        durationMs: 240_000,
        shuffle: false,
        repeat: 'off',
      });
    });
  });

  it('sends the queue to the widget when the song, mode, repeat or seek step changes', () => {
    expect(lastSent()).toMatchObject({ offset: 0, index: 1, total: 6, gold: false, seekStep: 10 });

    act(() => usePlayerStore.getState().playAt(3));
    expect(lastSent()).toMatchObject({ offset: 2, index: 3 });

    act(() => useModeStore.setState({ mode: 'offline' }));
    expect(lastSent().gold).toBe(true);

    act(() => usePlayerStore.getState().cycleRepeat());
    expect(lastSent().repeat).toBe('all');

    act(() => useDevicePrefsStore.setState({ seekStep: 0 }));
    expect(lastSent().seekStep).toBe(0);
  });

  it('does not send again when nothing the widget shows changed', () => {
    const before = native.setWidgetQueue.mock.calls.length;
    act(() => usePlayerStore.setState({ positionMs: 31_000 }));
    expect(native.setWidgetQueue.mock.calls.length).toBe(before);
  });

  it('plays a tapped queue row, even while paused', () => {
    act(() => {
      mockEventEmitter.emit('SonarePlayer.remote', { command: 'playAt', index: 4, id: 'yt:w4' });
    });
    expect(usePlayerStore.getState().index).toBe(4);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('yt:w4');
    expect(usePlayerStore.getState().isPlaying).toBe(true);
  });

  it('ignores a row whose song has left the queue', () => {
    act(() => {
      mockEventEmitter.emit('SonarePlayer.remote', { command: 'playAt', index: 4, id: 'yt:gone' });
    });
    expect(usePlayerStore.getState().index).toBe(1);
  });

  it('rewinds and fast-forwards by the seek step, and toggles shuffle and repeat', () => {
    act(() => {
      mockEventEmitter.emit('SonarePlayer.remote', { command: 'forward' });
    });
    expect(usePlayerStore.getState().positionMs).toBe(40_000);
    act(() => {
      mockEventEmitter.emit('SonarePlayer.remote', { command: 'rewind' });
      mockEventEmitter.emit('SonarePlayer.remote', { command: 'rewind' });
    });
    expect(usePlayerStore.getState().positionMs).toBe(20_000);

    act(() => {
      mockEventEmitter.emit('SonarePlayer.remote', { command: 'shuffle' });
      mockEventEmitter.emit('SonarePlayer.remote', { command: 'repeat' });
    });
    expect(usePlayerStore.getState().shuffle).toBe(true);
    expect(usePlayerStore.getState().repeat).toBe('all');
  });
});
