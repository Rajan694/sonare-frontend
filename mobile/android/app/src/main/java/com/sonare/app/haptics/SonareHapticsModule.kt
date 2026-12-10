package com.sonare.app.haptics

import android.view.HapticFeedbackConstants
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Tiny haptic nudges for JS (src/lib/haptics.ts), beside the player and downloads modules.
 *
 * Uses [android.view.View.performHapticFeedback] on the current activity's decor view: no
 * VIBRATE permission needed, and Android itself honours the system haptic setting — when the
 * user has turned haptics off, these calls simply do nothing. No call sites yet; wiring comes
 * with the later polish pass.
 *
 * JS:
 *  - `tap()`       -> a light tick (virtual key press)
 *  - `longPress()` -> a stronger confirm (long press)
 *  - `toggle()`    -> a middle click, for switches and selections
 */
class SonareHapticsModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = NAME

  @ReactMethod
  fun tap() = perform(HapticFeedbackConstants.VIRTUAL_KEY)

  @ReactMethod
  fun longPress() = perform(HapticFeedbackConstants.LONG_PRESS)

  @ReactMethod
  fun toggle() = perform(HapticFeedbackConstants.KEYBOARD_TAP)

  /** performHapticFeedback needs the UI thread; the module thread is not it. */
  private fun perform(feedbackConstant: Int) {
    val view = context.currentActivity?.window?.decorView ?: return
    view.post { view.performHapticFeedback(feedbackConstant) }
  }

  companion object {
    const val NAME = "SonareHaptics"
  }
}
