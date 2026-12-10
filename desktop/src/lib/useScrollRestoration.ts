import { useCallback, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/** How long a restore keeps retrying while the page's content grows tall enough (~0.5 s). */
const RESTORE_FRAMES = 30;
/** Input that means the user is scrolling the container themselves. */
const USER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

interface Attached {
  el: HTMLElement;
  /** The history entry this container's scroll position belongs to; null once it is leaving. */
  key: string | null;
  pathname: string;
  stop: () => void;
}

/**
 * Per-history-entry scroll memory for one scroll container, keyed by `location.key`: going
 * back to an entry puts its screen where it was left; a new entry (or a first visit) starts
 * at the top.
 *
 * The returned callback ref restores whenever an element attaches, and the position is saved as
 * the user scrolls (not at the key change, when the old element may already be shrinking).
 *
 * Pass `remountsPerPath` when the container is keyed by pathname (AppShell's page wrapper inside
 * `<AnimatePresence mode="wait">`): a route change then leaves the fading-out element alone and
 * the new element restores itself when it mounts. Otherwise, and for a key change on the same
 * pathname, the element stays and is restored in place.
 */
export const useScrollRestoration = <T extends HTMLElement>(remountsPerPath = false) => {
  const { key, pathname } = useLocation();
  const saved = useRef(new Map<string, number>());
  const location = useRef({ key, pathname });
  const attached = useRef<Attached | null>(null);

  /** Sets the saved position, retrying while the content is still too short to reach it. */
  const restore = useCallback((at: Attached) => {
    at.stop();
    const entry = at.key;
    if (entry === null) return;
    const top = saved.current.get(entry) ?? 0;
    let frames = 0;
    let frame = 0;
    const step = () => {
      if (at.key !== entry) return;
      at.el.scrollTop = top;
      if (Math.abs(at.el.scrollTop - top) >= 1 && ++frames < RESTORE_FRAMES) {
        frame = window.requestAnimationFrame(step);
      }
    };
    frame = window.requestAnimationFrame(step);
    at.stop = () => window.cancelAnimationFrame(frame);
  }, []);

  // Read by the callback ref, which can run before this render's layout effects.
  location.current = { key, pathname };

  const ref = useCallback(
    (el: T | null) => {
      if (!el) return;
      const at: Attached = { el, key: location.current.key, pathname: location.current.pathname, stop: () => {} };
      const onScroll = () => {
        if (at.key !== null) saved.current.set(at.key, el.scrollTop);
      };
      // A user who scrolls while a restore is still retrying wins.
      const interrupt = () => at.stop();
      el.addEventListener('scroll', onScroll, { passive: true });
      for (const type of USER_INPUT) el.addEventListener(type, interrupt, { passive: true });
      attached.current = at;
      restore(at);
      // Per-element cleanup: the old element's detach must not clear the new one.
      return () => {
        at.stop();
        at.key = null;
        el.removeEventListener('scroll', onScroll);
        for (const type of USER_INPUT) el.removeEventListener(type, interrupt);
        if (attached.current === at) attached.current = null;
      };
    },
    [restore],
  );

  useLayoutEffect(() => {
    const at = attached.current;
    if (!at || at.key === key) return;
    if (remountsPerPath && at.pathname !== pathname) {
      // This element is fading out; the page's new element restores itself when it attaches.
      at.stop();
      at.key = null;
      return;
    }
    // The element stays (same screen, or an unkeyed container), so restore it here.
    at.key = key;
    at.pathname = pathname;
    restore(at);
  }, [key, pathname, remountsPerPath, restore]);

  return ref;
};
