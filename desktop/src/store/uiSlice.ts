import { createSlice } from '@reduxjs/toolkit';

interface UIState {
  queueOpen: boolean;
  /** The queue panel shows Recent queues instead of the queue. */
  recentQueuesOpen: boolean;
  /** Desktop/web sidebar shrunk to its icon rail. Persisted in store/index.ts. */
  sidebarCollapsed: boolean;
}

const initialState: UIState = {
  queueOpen: false,
  recentQueuesOpen: false,
  sidebarCollapsed: false,
};

export const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    openQueue(state) {
      state.queueOpen = true;
    },
    closeQueue(state) {
      state.queueOpen = false;
      state.recentQueuesOpen = false;
    },
    toggleQueue(state) {
      state.queueOpen = !state.queueOpen;
      state.recentQueuesOpen = false;
    },
    /** Opens the panel too: a guest gets here after signing in, with the panel gone. */
    openRecentQueues(state) {
      state.queueOpen = true;
      state.recentQueuesOpen = true;
    },
    closeRecentQueues(state) {
      state.recentQueuesOpen = false;
    },
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
  },
});

export const { openQueue, closeQueue, toggleQueue, openRecentQueues, closeRecentQueues, toggleSidebar } =
  uiSlice.actions;
export default uiSlice.reducer;
