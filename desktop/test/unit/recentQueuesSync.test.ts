import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../shared/api/client';
import type { RecentQueue } from '../../../shared/apiTypes';
import { createRecentQueuesSync } from '../../../shared/sync/recentQueuesSync';
import { addRecentQueue, removeRecentQueue, type DeviceQueue } from '../../../shared/player/recentQueues';
import { makeTrack } from '../helpers/fixtures';

const queue = (id: string, lastPlayedAt: number, over: Partial<DeviceQueue> = {}): DeviceQueue => ({
  id,
  sourceKey: null,
  playingFrom: null,
  tracks: [makeTrack({ id: `yt:${id}` })],
  trackCount: 1,
  position: 0,
  positionMs: 0,
  shuffle: false,
  repeat: 'off',
  name: id,
  nameState: 'pending',
  lastPlayedAt,
  ...over,
});

const setup = (items: DeviceQueue[] = [], removed: string[] = []) => {
  const h = { state: { items, removed }, online: true, user: 'u1' as string | null };
  const list = vi.fn(async (): Promise<{ items: RecentQueue[] }> => ({ items: [] }));
  const save = vi.fn(async (_id: string, _queue: object): Promise<unknown> => undefined);
  const remove = vi.fn(async (_id: string): Promise<unknown> => undefined);
  const sync = createRecentQueuesSync({
    canSync: () => h.online && !!h.user,
    networkDown: () => !h.online,
    userId: () => h.user,
    get: () => h.state,
    set: (next) => (h.state = next),
    api: { list, save, remove },
  });
  return { h, list, save, remove, sync };
};
const settle = () => vi.advanceTimersByTimeAsync(1);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('recent queues sync', () => {
  it('WEB-RQSYNC-001 removals go first, then waiting queues oldest first; sent ones no longer wait', async () => {
    const { h, save, remove, sync } = setup(
      [queue('b', 2, { sync: 'waiting' }), queue('a', 1, { sync: 'waiting' }), queue('old', 0)],
      ['x'],
    );
    sync.requestSync();
    await settle();
    expect(remove.mock.calls).toEqual([['x']]);
    expect(save.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
    expect(save.mock.calls[0][1]).not.toHaveProperty('sync');
    expect(h.state.removed).toEqual([]);
    expect(h.state.items.every((q) => !q.sync)).toBe(true);
  });

  it('WEB-RQSYNC-002 offline nothing is sent; back online it is', async () => {
    const { h, save, sync } = setup([queue('a', 1, { sync: 'waiting' })]);
    h.online = false;
    sync.requestSync();
    await settle();
    expect(save).not.toHaveBeenCalled();
    h.online = true;
    sync.requestSync();
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('WEB-RQSYNC-003 a server error is tried again; a queue the server refuses stays on the device', async () => {
    const { h, save, sync } = setup([queue('a', 1, { sync: 'waiting' })]);
    save.mockRejectedValueOnce(new ApiError('down', 503));
    sync.requestSync();
    await settle();
    expect(h.state.items[0].sync).toBe('waiting');
    save.mockRejectedValueOnce(new ApiError('bad', 400));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(h.state.items[0].sync).toBe('refused');
  });

  it('WEB-RQSYNC-004 refresh takes over the account list, with its AI names and without queues removed elsewhere', async () => {
    const { h, list, sync } = setup([queue('a', 2), queue('gone', 1)]);
    list.mockResolvedValue({ items: [queue('phone', 3), queue('a', 2, { name: 'Night drive', nameState: 'ai' })] });
    sync.refresh();
    await settle();
    expect(h.state.items.map((q) => q.name)).toEqual(['phone', 'Night drive']);
  });

  it('WEB-RQSYNC-005 a list read while a queue was being sent is read again, so the queue is not lost', async () => {
    const { h, list, sync } = setup();
    let answer!: (v: { items: RecentQueue[] }) => void;
    list.mockReturnValueOnce(new Promise((r) => (answer = r)));
    list.mockResolvedValueOnce({ items: [queue('a', 1)] });
    sync.refresh();
    await settle();
    h.state = addRecentQueue(h.state, queue('a', 1, { sync: 'waiting' }));
    sync.requestSync();
    await settle();
    answer({ items: [] });
    await settle();
    expect(list).toHaveBeenCalledTimes(2);
    expect(h.state.items.map((q) => q.id)).toEqual(['a']);
  });

  it('WEB-RQSYNC-006 answers that arrive after another account signed in are dropped', async () => {
    const { h, list, sync } = setup();
    let answer!: (v: { items: RecentQueue[] }) => void;
    list.mockReturnValueOnce(new Promise((r) => (answer = r)));
    sync.refresh();
    await settle();
    h.user = 'u2';
    answer({ items: [queue('a', 1)] });
    await settle();
    expect(h.state.items).toEqual([]);
  });

  it('WEB-RQSYNC-007 a queue removed while it was being sent is removed from the account too', async () => {
    const { h, save, remove, sync } = setup([queue('a', 1, { sync: 'waiting' })]);
    let sent!: () => void;
    save.mockReturnValueOnce(new Promise((r) => (sent = () => r(undefined))));
    sync.requestSync();
    await settle();
    h.state = removeRecentQueue(h.state, 'a');
    sync.requestSync();
    sent();
    await settle();
    expect(remove.mock.calls).toEqual([['a']]);
    expect(h.state).toEqual({ items: [], removed: [] });
  });
});
