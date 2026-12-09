import { SonarePlayer } from '../src/native/SonarePlayer';
import { SonareDownloads } from '../src/native/SonareDownloads';

describe('Native Layer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('SonarePlayer.ts', () => {
    it('MOB-NAT-003 player events reach their own handlers until unsubscribed', () => {
      const emitter = new (require('react-native').NativeEventEmitter)();
      const state = jest.fn();
      const progress = jest.fn();
      const error = jest.fn();
      const remote = jest.fn();
      const stateSub = SonarePlayer.onState(state);
      SonarePlayer.onProgress(progress);
      SonarePlayer.onError(error);
      SonarePlayer.onRemote(remote);
      emitter.emit('SonarePlayer.state', { state: 'playing' });
      emitter.emit('SonarePlayer.progress', {
        positionMs: 1000,
        durationMs: 2000,
      });
      emitter.emit('SonarePlayer.error', { message: 'Source error' });
      emitter.emit('SonarePlayer.remote', { command: 'next' });
      // Another module's event with the same short name must not leak in.
      emitter.emit('SonareDownloads.progress', { id: 'x' });
      expect(state).toHaveBeenCalledWith({ state: 'playing' });
      expect(progress).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith({ message: 'Source error' });
      expect(remote).toHaveBeenCalledWith({ command: 'next' });
      stateSub.remove();
      emitter.emit('SonarePlayer.state', { state: 'paused' });
      expect(state).toHaveBeenCalledTimes(1);
    });
  });

  describe('SonareDownloads.ts', () => {
    it('MOB-NAT-006 download events reach their own handlers until unsubscribed', () => {
      const emitter = new (require('react-native').NativeEventEmitter)();
      const progress = jest.fn();
      const done = jest.fn();
      const error = jest.fn();
      const sub = SonareDownloads.onProgress(progress);
      SonareDownloads.onDone(done);
      SonareDownloads.onError(error);
      emitter.emit('SonareDownloads.progress', { id: 'yt:1', received: 10 });
      emitter.emit('SonareDownloads.done', { id: 'yt:1', uri: 'content://x' });
      emitter.emit('SonareDownloads.error', {
        id: 'yt:1',
        message: 'No space',
      });
      emitter.emit('SonarePlayer.progress', { positionMs: 1 });
      expect(progress).toHaveBeenCalledTimes(1);
      expect(progress).toHaveBeenCalledWith({ id: 'yt:1', received: 10 });
      expect(done).toHaveBeenCalledWith({ id: 'yt:1', uri: 'content://x' });
      expect(error).toHaveBeenCalledWith({ id: 'yt:1', message: 'No space' });
      sub.remove();
      emitter.emit('SonareDownloads.progress', { id: 'yt:1', received: 20 });
      expect(progress).toHaveBeenCalledTimes(1);
    });
  });
});
