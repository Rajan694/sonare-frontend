import { useSyncExternalStore } from 'react';

/*
 * Whether this browser (or the desktop window, whose WebKit follows the system's network
 * monitor) has a network connection. It follows the window's online/offline events, so every
 * status label can say the same thing the moment the connection drops or comes back.
 */

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
};

/** True unless the browser says there is no network at all. */
export const networkUp = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

/** `networkUp()`, re-rendering the caller when it changes. */
export const useNetworkUp = (): boolean => useSyncExternalStore(subscribe, networkUp, () => true);
