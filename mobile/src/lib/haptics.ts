import { NativeModules } from 'react-native';

/**
 * Small haptic nudges (android/app/src/main/java/com/sonare/app/haptics): a light tick for taps,
 * a stronger confirm for long presses, a middle click for toggles. Uses
 * View.performHapticFeedback, so no permission is needed and the system's haptic setting is
 * respected — with haptics off, these do nothing. A missing module (rebuilt app needed) is
 * likewise a no-op. No call sites yet.
 */

interface NativeSonareHaptics {
  tap(): void;
  longPress(): void;
  toggle(): void;
}

const native = NativeModules.SonareHaptics as NativeSonareHaptics | undefined;

/** A light tick, for ordinary taps. */
export const tap = (): void => native?.tap();

/** A stronger confirm, for long presses. */
export const longPress = (): void => native?.longPress();

/** A middle click, for switches and selections. */
export const toggle = (): void => native?.toggle();
