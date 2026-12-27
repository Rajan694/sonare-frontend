import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { noRecentQueues, type RecentQueues } from '../../../shared/player/recentQueues';

// The queues played before the current one (shared/player/recentQueues.ts). Kept on the device by
// storage/recentQueues.ts, which is also what changes it.
const recentQueuesSlice = createSlice({
  name: 'recentQueues',
  initialState: noRecentQueues,
  reducers: {
    setRecentQueues: (_state, action: PayloadAction<RecentQueues>) => action.payload,
  },
});

export const { setRecentQueues } = recentQueuesSlice.actions;
export default recentQueuesSlice.reducer;
