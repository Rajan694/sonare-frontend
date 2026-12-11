import { makeMutable } from 'react-native-reanimated';
import { springs } from './motion';

/**
 * Now Playing opens as a sheet that follows the finger: swiping up on the mini player drags
 * it up, and dragging it down closes it. Both ends move this one value on the UI thread.
 *
 * `sheetOffset` is the distance from the top of the window to the sheet's top edge: 0 is
 * fully open, the window's height (or more) is closed. It rests at SHEET_CLOSED while Now
 * Playing isn't showing, so the screen knows to animate itself in when it opens from a tap.
 */
export const SHEET_CLOSED = 100_000;
export const sheetOffset = makeMutable(SHEET_CLOSED);

/**
 * True once the real Now Playing has settled open. Until then a stand-in drawn under the tabs
 * (components/music/NowPlayingStandIn) shows the sheet, so it follows the finger from the first
 * frame of a swipe instead of waiting for the screen to load. The two lie at the same place;
 * this flag only says which of them draws the dimmed backdrop and whether the stand-in can rest.
 */
export const sheetReady = makeMutable(false);

/** JS-side facts the mini player, the stand-in and the screen share. */
export const nowPlayingState = {
  /** The stand-in has the current song drawn, so a tap can start the sheet sliding at once. */
  standInDrawn: false,
  /** The Now Playing route is mounted. */
  screenMounted: false,
};

/** The spring the sheet settles with, open or closed. */
export const SHEET_SPRING = springs.sheet;

/** A release opens (or keeps open) the sheet when it's flung, or dragged this far. */
export const SHEET_FLING_VELOCITY = 500;
