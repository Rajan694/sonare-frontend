package com.sonare.app.i18n

import android.content.Context
import android.content.SharedPreferences

/**
 * The widget and notification texts JS pushed through `SonarePlayer.setLabels`, kept here so a
 * widget redraw (or a reboot, before JS runs again) shows the app's language. Until the push
 * lands, the English texts are shown.
 */
object NativeLabels {
  private const val PREFS_NAME = "sonare_native_labels"
  private const val KEY_PREFIX = "label_"

  /** English fallback text, shown until JS pushes the app language's labels. */
  private val defaults: Map<String, String> = mapOf(
    "openApp" to "Open Sonare",
    "nothingPlaying" to "Nothing playing",
    "tapToOpen" to "Tap to open Sonare",
    "unknownTitle" to "Unknown title",
    "play" to "Play",
    "pause" to "Pause",
    "previous" to "Previous",
    "next" to "Next",
    "like" to "Add to Liked Songs",
    "unlike" to "Remove from Liked Songs",
    "seekBack" to "Back {{seekStep}} seconds",
    "seekForward" to "Forward {{seekStep}} seconds",
    "nextHeading" to "NEXT",
    "queueHeading" to "QUEUE",
    "queueEmpty" to "Queue is empty",
    "queuePanelEmpty" to "Your queue is empty",
    "queuePanelEnd" to "End of queue",
    "shuffleOn" to "Shuffle: on",
    "shuffleOff" to "Shuffle: off",
    "repeatOff" to "Repeat: off",
    "repeatAll" to "Repeat: all",
    "repeatOne" to "Repeat: one",
    "playTrack" to "Play {{title}}",
    "downloadsChannel" to "Downloads",
  )

  /** The labels in use: the saved ones over the English defaults; read from storage once per process. */
  @Volatile private var labels: Map<String, String>? = null

  private fun prefs(context: Context): SharedPreferences =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  /** The labels to draw with: what JS last pushed (also after a reboot), else English. */
  fun load(context: Context): Map<String, String> {
    labels?.let { return it }
    val saved = prefs(context)
    val loaded = defaults + defaults.keys.mapNotNull { name -> saved.getString(KEY_PREFIX + name, null)?.let { name to it } }
    labels = loaded
    return loaded
  }

  /** Saves the labels JS just pushed, so widgets keep the app's language across a reboot. */
  fun save(context: Context, pushed: Map<String, String>) {
    prefs(context).edit().apply {
      pushed.forEach { (name, text) -> putString(KEY_PREFIX + name, text) }
      apply()
    }
    labels = load(context) + pushed
  }

  /**
   * The text for [name] in the app's language. [placeholders] fills the {{...}} holes in it
   * (the song's title, the seek step).
   */
  fun text(name: String, context: Context, placeholders: Map<String, String> = emptyMap()): String {
    val text = load(context)[name] ?: ""
    return placeholders.entries.fold(text) { out, (key, value) -> out.replace("{{$key}}", value) }
  }
}
