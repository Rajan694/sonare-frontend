package com.sonare.app.player

import android.content.Context
import android.graphics.Color
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaNotification
import androidx.media3.session.MediaSession
import com.google.common.collect.ImmutableList

/**
 * The app theme's accent, for the notifications Android lets an app colour: the small-icon circle,
 * the header and the download progress bar. JS sends it whenever the theme changes; it is kept so
 * a notification shown before the app's JS runs (a restarted service) still has it.
 *
 * The media notification's body is Android's own: since Android 8 it takes its colours from the
 * cover art, and on 13+ the shade's media player ignores the app's colours altogether.
 */
object NotificationTheme {
  private const val PREFS = "sonare_notification_theme"
  private const val KEY_ACCENT = "accent"
  /** Sonare Dark's accent, until JS says otherwise. */
  private const val DEFAULT_ACCENT = 0xFF00E28A.toInt()

  @Volatile private var cached: Int? = null

  fun accent(context: Context): Int =
    cached
      ?: context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(KEY_ACCENT, DEFAULT_ACCENT).also {
        cached = it
      }

  /** `hex`: #rrggbb or #aarrggbb. Returns whether it changed (an unparsable value never does). */
  fun setAccent(context: Context, hex: String): Boolean {
    val color = runCatching { Color.parseColor(hex) }.getOrNull() ?: return false
    if (color == accent(context)) return false
    cached = color
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putInt(KEY_ACCENT, color).apply()
    return true
  }
}

/**
 * Media3's own notification, with the theme accent set on it. A wrapper because the default
 * provider's createNotification is final; the callback is wrapped too, since the artwork arrives
 * later as a second notification.
 */
@OptIn(UnstableApi::class)
class ThemedNotificationProvider(private val context: Context) : MediaNotification.Provider {
  private val base = DefaultMediaNotificationProvider.Builder(context).build()

  private fun themed(notification: MediaNotification): MediaNotification {
    notification.notification.color = NotificationTheme.accent(context)
    return notification
  }

  override fun createNotification(
    mediaSession: MediaSession,
    mediaButtonPreferences: ImmutableList<CommandButton>,
    actionFactory: MediaNotification.ActionFactory,
    onNotificationChangedCallback: MediaNotification.Provider.Callback,
  ): MediaNotification =
    themed(
      base.createNotification(mediaSession, mediaButtonPreferences, actionFactory) {
        onNotificationChangedCallback.onNotificationChanged(themed(it))
      },
    )

  override fun handleCustomCommand(session: MediaSession, action: String, extras: Bundle): Boolean =
    base.handleCustomCommand(session, action, extras)
}
