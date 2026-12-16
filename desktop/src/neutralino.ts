import { app, events, init, os } from '@neutralinojs/lib';
import type { TrayOptions } from '@neutralinojs/lib';
import { isNeutralino } from './lib/caps';
import { setupOptionsChecked } from './lib/errorReporting';
import { applySetupOptions } from './lib/setupOptions';
import i18n from './i18n';

export { isNeutralino };

/** What the tray menu's player items do; App binds them to the player once it mounts. */
export interface TrayActions {
  togglePlay: () => void;
  next: () => void;
  previous: () => void;
}

let initialised = false;
let trayActions: TrayActions | null = null;
let nowPlaying: { label: string; playing: boolean } | null = null;

/** i18n for tray labels; the tray has no React context so it reads i18n directly. */
/** The menu last sent, so a position tick or re-render doesn't rebuild the same tray. */
let shownTray = '';

/** A menu line for the track: "Title - Artist", cut short so the menu stays narrow. */
const trayLabel = (title: string, artist: string): string => {
  const label = artist ? `${title} - ${artist}` : title;
  return label.length > 60 ? `${label.slice(0, 59)}…` : label;
};

/**
 * Tray menus only exist in window mode, and are still broken on macOS.
 * https://github.com/neutralinojs/neutralinojs/issues/615
 */
const setTray = (): void => {
  if (window.NL_MODE !== 'window') {
    return;
  }
  if (window.NL_OS === 'Darwin') {
    return;
  }

  const idle = !nowPlaying;
  const tray: TrayOptions = {
    icon: '/resources/icons/trayIcon.png',
    menuItems: [
      {
        id: 'NOW',
        text: nowPlaying?.label ?? i18n.t('common:tray.nothingPlaying'),
        isDisabled: true,
      },
      { id: 'SEP1', text: '-' },
      {
        id: 'TOGGLE',
        text: nowPlaying?.playing ? i18n.t('common:tray.pause') : i18n.t('common:tray.play'),
        isDisabled: idle,
      },
      { id: 'NEXT', text: i18n.t('common:tray.next'), isDisabled: idle },
      { id: 'PREVIOUS', text: i18n.t('common:tray.previous'), isDisabled: idle },
      { id: 'SEP2', text: '-' },
      { id: 'QUIT', text: i18n.t('common:tray.quit') },
    ],
  };

  const key = JSON.stringify(tray.menuItems);
  if (key === shownTray) return;
  shownTray = key;
  void os.setTray(tray);
};

/** Rebuilds the tray when the language changes. */
const onLanguageChanged = (): void => {
  shownTray = '';
  if (initialised && isNeutralino() && window.NL_MODE === 'window') setTray();
};

/** Hands the tray's Play/Pause, Next and Previous to the player; returns the cleanup. */
export const bindTray = (actions: TrayActions): (() => void) => {
  trayActions = actions;
  i18n.on('languageChanged', onLanguageChanged);
  return () => {
    if (trayActions === actions) trayActions = null;
    i18n.off('languageChanged', onLanguageChanged);
  };
};

/** Shows the current track and Play or Pause in the tray menu (the window only). */
export const showInTray = (track: { title: string; artist: string } | null, playing: boolean): void => {
  nowPlaying = track ? { label: trayLabel(track.title, track.artist), playing } : null;
  if (initialised && isNeutralino() && window.NL_MODE === 'window') setTray();
};

const onTrayMenuItemClicked = (event: CustomEvent<{ id: string }>): void => {
  switch (event.detail.id) {
    case 'TOGGLE':
      trayActions?.togglePlay();
      break;
    case 'NEXT':
      trayActions?.next();
      break;
    case 'PREVIOUS':
      trayActions?.previous();
      break;
    case 'QUIT':
      void app.exit();
      break;
  }
};

const onWindowClose = (): void => {
  void app.exit();
};

/** Text fields keep WebKit's menu, for Cut, Copy, Paste and spelling. */
const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest('input, textarea, [contenteditable="true"]') !== null);

/**
 * WebKitGTK's own right-click menu offers Back, Forward, Stop and Reload, none of which
 * belong in an app window, and its Reload left the release window blank white (the
 * server then had no SPA fallback). Menus the app draws itself, such as a track row's,
 * call preventDefault first. Dev keeps the menu for Inspect Element.
 */
const onContextMenu = (event: MouseEvent): void => {
  if (event.defaultPrevented || isEditable(event.target)) return;
  event.preventDefault();
};

/** Safe to call more than once; React StrictMode double-invokes in dev. */
export const initNeutralino = (): void => {
  if (initialised) {
    return;
  }
  initialised = true;

  if (!isNeutralino()) {
    console.warn(
      'Neutralino globals are missing - running as a plain web page. ' +
        'Use `neu run` (or ../runFE.sh linux|web) for the native APIs.',
    );
    return;
  }

  // `./runFE.sh web` (browser mode) uses no native API (lib/caps.ts), and its token works for
  // one tab only: connecting a second one (a link from an email, a reload in a new tab) made
  // the client replace the page with NE_CL_IVCTOKN. So only the window connects.
  if (window.NL_MODE !== 'window') return;

  init();

  // What the Windows setup chose for error reports; they wait for this (lib/errorReporting.ts).
  void applySetupOptions().finally(setupOptionsChecked);

  void events.on('trayMenuItemClicked', onTrayMenuItemClicked as (ev: CustomEvent) => void);
  void events.on('windowClose', onWindowClose);
  if (!import.meta.env.DEV) document.addEventListener('contextmenu', onContextMenu);

  setTray();
};
