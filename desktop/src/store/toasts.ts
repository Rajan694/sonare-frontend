import { useSyncExternalStore } from 'react';
import type { IconName } from '../components/ui/Icon';

export interface ToastItem {
  id: number;
  title: string;
  description?: string;
  icon?: IconName;
  variant?: 'neutral' | 'acc' | 'gold';
  /**
   * A button for something the app just did by itself ("Undo", "Start over"); clicking it
   * also closes the toast.
   */
  action?: { label: string; onClick: () => void };
}

/** Long enough to read; one with a button stays longer, so there's time to click it. */
const SHOW_MS = 3200;
const SHOW_WITH_ACTION_MS = 6000;

/** A toast's dismiss timer: how long is left, and the handle while it runs. */
interface AutoDismiss {
  remainingMs: number;
  startedAt: number;
  handle: ReturnType<typeof setTimeout> | null;
}

let toasts: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const autoDismiss = new Map<number, AutoDismiss>();
/** How many toasts are held open by a pointer or focus; the timers run only at zero. */
let holds = 0;

const emit = () => {
  for (const l of listeners) l();
};

export const dismissToast = (id: number): void => {
  const timer = autoDismiss.get(id);
  if (timer?.handle) clearTimeout(timer.handle);
  autoDismiss.delete(id);
  toasts = toasts.filter((t) => t.id !== id);
  emit();
};

export const showToast = (
  toast: Omit<ToastItem, 'id'>,
  durationMs = toast.action ? SHOW_WITH_ACTION_MS : SHOW_MS,
): void => {
  const id = nextId++;
  // Keep the stack short; the newest message is the one that matters.
  toasts = [...toasts.slice(-2), { ...toast, id }];
  emit();
  const timer: AutoDismiss = { remainingMs: durationMs, startedAt: Date.now(), handle: null };
  autoDismiss.set(id, timer);
  // Shown while a toast is held open: it waits with the rest until the hold ends.
  if (holds === 0) timer.handle = setTimeout(() => dismissToast(id), durationMs);
};

/** Stops the dismiss timers (a toast is hovered or focused). Pairs with `resumeToasts`. */
export const pauseToasts = (): void => {
  holds += 1;
  if (holds > 1) return;
  const now = Date.now();
  for (const timer of autoDismiss.values()) {
    if (!timer.handle) continue;
    clearTimeout(timer.handle);
    timer.handle = null;
    timer.remainingMs = Math.max(0, timer.remainingMs - (now - timer.startedAt));
  }
};

/** Starts the dismiss timers again once nothing holds the toasts. Pairs with `pauseToasts`. */
export const resumeToasts = (): void => {
  if (holds === 0) return;
  holds -= 1;
  if (holds > 0) return;
  for (const [id, timer] of autoDismiss) {
    if (timer.handle) continue;
    timer.startedAt = Date.now();
    timer.handle = setTimeout(() => dismissToast(id), timer.remainingMs);
  }
};

export const useToasts = (): ToastItem[] => {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => toasts,
  );
};
