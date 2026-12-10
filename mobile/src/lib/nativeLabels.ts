import i18n from '../i18n';
import { SonarePlayer } from '../native/SonarePlayer';

/**
 * The texts the Android side shows but only JS knows the language of: the home-screen widgets'
 * buttons and headings, the media notification's heart, and the download notification.
 *
 * JS builds them here and pushes them to the native side (SonarePlayer.setLabels), which keeps
 * them in SharedPreferences, so the widget still shows the right language after a reboot, before
 * JS has run again.
 */

/** The name each label has on the native side. */
export const NATIVE_LABEL_NAMES = [
  'openApp',
  'nothingPlaying',
  'tapToOpen',
  'unknownTitle',
  'play',
  'pause',
  'previous',
  'next',
  'like',
  'unlike',
  'seekBack',
  'seekForward',
  'nextHeading',
  'queueHeading',
  'queueEmpty',
  'queuePanelEmpty',
  'queuePanelEnd',
  'shuffleOn',
  'shuffleOff',
  'repeatOff',
  'repeatAll',
  'repeatOne',
  'playTrack',
  'downloadsChannel',
] as const;

export type NativeLabelName = (typeof NATIVE_LABEL_NAMES)[number];

/** The labels as the native side gets them: a name and the text to show for it. */
export type NativeLabels = Record<string, string>;

/**
 * The texts for the app's current language. Kotlin fills in what only it knows when it draws:
 * the seek step (from the widget queue) and the song a queue row is for.
 */
export const nativeLabels = (): NativeLabels => ({
  openApp: i18n.t('player:widget.openApp'),
  nothingPlaying: i18n.t('common:tray.nothingPlaying'),
  tapToOpen: i18n.t('player:widget.tapToOpen'),
  unknownTitle: i18n.t('player:widget.unknownTitle'),
  play: i18n.t('common:actions.play'),
  pause: i18n.t('common:actions.pause'),
  previous: i18n.t('common:tray.previous'),
  next: i18n.t('common:tray.next'),
  like: i18n.t('player:widget.like'),
  unlike: i18n.t('player:widget.unlike'),
  seekBack: i18n.t('player:seekButton.back', { seekStep: '{{seekStep}}' }),
  seekForward: i18n.t('player:seekButton.forward', { seekStep: '{{seekStep}}' }),
  nextHeading: i18n.t('player:widget.nextHeading'),
  queueHeading: i18n.t('player:widget.queueHeading'),
  queueEmpty: i18n.t('player:widget.queueEmpty'),
  queuePanelEmpty: i18n.t('player:queuePanel.empty'),
  queuePanelEnd: i18n.t('player:queuePanel.endOfQueue'),
  shuffleOn: i18n.t('player:nowPlaying.shuffleOn'),
  shuffleOff: i18n.t('player:nowPlaying.shuffleOff'),
  repeatOff: i18n.t('player:nowPlaying.repeatOff'),
  repeatAll: i18n.t('player:nowPlaying.repeatAll'),
  repeatOne: i18n.t('player:nowPlaying.repeatOne'),
  playTrack: i18n.t('player:widget.playTrack', { title: '{{title}}' }),
  downloadsChannel: i18n.t('common:nav.downloads'),
});

let last: string | null = null;

/**
 * Sends the labels for the app's current language to the native side, which saves them and
 * redraws the widgets and the notification's heart. Does nothing when they haven't changed.
 * True when they went.
 */
export const pushNativeLabels = (): boolean => {
  const labels = nativeLabels();
  const key = JSON.stringify(labels);
  if (key === last) return false;
  last = key;
  SonarePlayer.setLabels(labels);
  return true;
};

/**
 * Pushes the labels now, at startup, and again whenever the app's language changes, then calls
 * [onLanguageChange] for native texts built elsewhere (the widget queue's "N min left").
 */
export const startNativeLabels = (onLanguageChange?: () => void) => {
  pushNativeLabels();
  i18n.on('languageChanged', () => {
    pushNativeLabels();
    onLanguageChange?.();
  });
};

/** The download notification's title: "Downloading 3 songs". */
export const downloadNotificationTitle = (count: number): string => i18n.t('library:download.notification', { count });
