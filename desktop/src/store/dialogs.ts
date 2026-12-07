import { useSyncExternalStore } from 'react';
import type { Track } from '../types';
import type { AppRelease } from '../../../shared/apiTypes';

/**
 * Themed replacements for window.prompt / window.confirm. The native ones block the page
 * (WebKitGTK stops feeding the audio graph while they are open, so playback stalls) and
 * don't match the app. One dialog at a time; `<DialogHost />` renders it.
 */

export interface PromptOptions {
  title: string;
  description?: string;
  label?: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  maxLength?: number;
  /**
   * Saves the text while the dialog stays open. A message it returns (or an error it throws) is
   * shown under the field and the text is kept; null closes the dialog.
   */
  submit?: (text: string) => Promise<string | null>;
}

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export type OpenDialog =
  | { id: number; kind: 'prompt'; options: PromptOptions; resolve: (value: string | null) => void }
  | { id: number; kind: 'confirm'; options: ConfirmOptions; resolve: (ok: boolean) => void }
  | { id: number; kind: 'addToPlaylist'; tracks: Track[]; resolve: () => void }
  | {
      id: number;
      kind: 'releaseNotes';
      release: AppRelease;
      action: string | null;
      /** Instead of "What's new in Sonare 1.2.0". */
      title?: string;
      resolve: (act: boolean) => void;
    };

let current: OpenDialog | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

/** What had focus when a dialog opened: it gets focus back when the dialog closes. */
let returnFocus: HTMLElement | null = null;

const set = (next: OpenDialog | null) => {
  if (!current && next && typeof document !== 'undefined') {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  current = next;
  for (const l of listeners) l();
  if (!next && returnFocus) {
    const el = returnFocus;
    returnFocus = null;
    // After the dialog's own focus handling; skipped when that control is gone (the page changed).
    setTimeout(() => {
      if (el.isConnected) el.focus();
    }, 0);
  }
};

/** Close whatever is open as cancelled, so its caller doesn't wait forever. */
const cancelCurrent = () => {
  if (!current) return;
  if (current.kind === 'prompt') current.resolve(null);
  else if (current.kind === 'confirm' || current.kind === 'releaseNotes') current.resolve(false);
  else current.resolve();
};

/** Closes the open dialog, if any, as cancelled. */
export const cancelOpenDialog = (): void => {
  cancelCurrent();
};

/** Resolves with the trimmed text, or null when cancelled or left empty. */
export const promptDialog = (options: PromptOptions): Promise<string | null> => {
  cancelCurrent();
  return new Promise((resolve) => {
    let done = false;
    set({
      id: nextId++,
      kind: 'prompt',
      options,
      // Once only: a save that finishes after the dialog was cancelled mustn't close the next one.
      resolve: (value) => {
        if (done) return;
        done = true;
        set(null);
        const text = value?.trim();
        resolve(text ? text : null);
      },
    });
  });
};

export const confirmDialog = (options: ConfirmOptions): Promise<boolean> => {
  cancelCurrent();
  return new Promise((resolve) => {
    set({
      id: nextId++,
      kind: 'confirm',
      options,
      resolve: (ok) => {
        set(null);
        resolve(ok);
      },
    });
  });
};

/** The playlist picker on its own (bottom player, Now Playing, after a guest signs in). */
export const addToPlaylistDialog = (tracks: Track[]): Promise<void> => {
  cancelCurrent();
  return new Promise((resolve) => {
    set({
      id: nextId++,
      kind: 'addToPlaylist',
      tracks,
      resolve: () => {
        set(null);
        resolve();
      },
    });
  });
};

/** A release's changes; `action` (e.g. its download) resolves true, null leaves only Close. */
export const releaseNotesDialog = (
  release: AppRelease,
  action: string | null = null,
  title?: string,
): Promise<boolean> => {
  cancelCurrent();
  return new Promise((resolve) => {
    set({
      id: nextId++,
      kind: 'releaseNotes',
      release,
      action,
      title,
      resolve: (act) => {
        set(null);
        resolve(act);
      },
    });
  });
};

export const useOpenDialog = (): OpenDialog | null => {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
};
