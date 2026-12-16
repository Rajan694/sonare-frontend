/**
 * The "Send error reports" setting as both apps' error reporting sees it. Until the app knows
 * the setting (the phone reads it from storage, the Windows app first checks what its setup
 * chose), reports wait here, a few at most; once it is known they go out, or are dropped if
 * reports are off. Nothing is sent while the setting is off.
 */
export interface ErrorReportGate {
  /** The setting, once known; sends or drops what waited. */
  set: (on: boolean) => void;
  /** True or false once known; null until then. */
  enabled: () => boolean | null;
  /** Runs `send` now if reports are on, later if the setting isn't known yet, never if off. */
  run: (send: () => void) => void;
}

export const createErrorReportGate = (maxWaiting = 5): ErrorReportGate => {
  let on: boolean | null = null;
  let waiting: (() => void)[] = [];
  return {
    set: (value) => {
      on = value;
      const queued = waiting;
      waiting = [];
      if (value) for (const send of queued) send();
    },
    enabled: () => on,
    run: (send) => {
      if (on === true) send();
      else if (on === null && waiting.length < maxWaiting) waiting.push(send);
    },
  };
};
