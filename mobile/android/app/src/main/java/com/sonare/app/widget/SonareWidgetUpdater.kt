package com.sonare.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.View
import android.widget.RemoteViews
import com.sonare.app.MainActivity
import com.sonare.app.R
import com.sonare.app.i18n.NativeLabels
import com.sonare.app.player.SonarePlaybackService

/**
 * Renders RemoteViews and binds pending intents for Sonare's home-screen widgets: the 2 x 1 small
 * one and the resizable player widget with the queue (design: "Sonare home-screen widget").
 */
object SonareWidgetUpdater {
  const val ACTION_PLAY_PAUSE = "com.sonare.app.widget.PLAY_PAUSE"
  const val ACTION_NEXT = "com.sonare.app.widget.NEXT"
  const val ACTION_PREVIOUS = "com.sonare.app.widget.PREVIOUS"
  const val ACTION_LIKE = "com.sonare.app.widget.LIKE"
  const val ACTION_REWIND = "com.sonare.app.widget.REWIND"
  const val ACTION_FORWARD = "com.sonare.app.widget.FORWARD"
  const val ACTION_SHUFFLE = "com.sonare.app.widget.SHUFFLE"
  const val ACTION_REPEAT = "com.sonare.app.widget.REPEAT"

  /** A queue row tapped; carries [EXTRA_QUEUE_INDEX] and [EXTRA_TRACK_ID]. */
  const val ACTION_PLAY_AT = "com.sonare.app.widget.PLAY_AT"
  const val EXTRA_QUEUE_INDEX = "com.sonare.app.widget.QUEUE_INDEX"
  const val EXTRA_TRACK_ID = "com.sonare.app.widget.TRACK_ID"

  val WIDGET_ACTIONS =
    setOf(
      ACTION_PLAY_PAUSE,
      ACTION_NEXT,
      ACTION_PREVIOUS,
      ACTION_LIKE,
      ACTION_REWIND,
      ACTION_FORWARD,
      ACTION_SHUFFLE,
      ACTION_REPEAT,
      ACTION_PLAY_AT,
    )

  /** The playing song's queue position the queue lists were last scrolled to the top for. */
  private var scrolledFor: Int? = null

  fun updateAll(context: Context, state: WidgetState) {
    val manager = AppWidgetManager.getInstance(context) ?: return
    val smallIds = manager.getAppWidgetIds(ComponentName(context, SonareWidgetSmall::class.java))
    if (smallIds != null && smallIds.isNotEmpty()) {
      updateSmall(context, manager, smallIds, state)
    }
    val largeIds = manager.getAppWidgetIds(ComponentName(context, SonareWidgetLarge::class.java))
    if (largeIds != null && largeIds.isNotEmpty()) {
      updateLarge(context, manager, largeIds, state)
    }
  }

  /** JS sent a new queue ([WidgetStorage.saveQueue]): redraw the widgets and reload the queue lists. */
  fun queueChanged(context: Context) {
    val manager = AppWidgetManager.getInstance(context) ?: return
    updateAll(context, currentState(context))
    val largeIds = manager.getAppWidgetIds(ComponentName(context, SonareWidgetLarge::class.java))
    if (largeIds != null && largeIds.isNotEmpty()) {
      @Suppress("DEPRECATION")
      manager.notifyAppWidgetViewDataChanged(largeIds, R.id.widget_large_queue)
    }
  }

  fun updateSmallWidgets(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
    updateSmall(context, manager, appWidgetIds, currentState(context))
  }

  fun updateLargeWidgets(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
    updateLarge(context, manager, appWidgetIds, currentState(context))
  }

  private fun currentState(context: Context): WidgetState =
    SonarePlaybackService.currentWidgetState ?: WidgetStorage.loadState(context)

  private fun updateSmall(
    context: Context,
    manager: AppWidgetManager,
    appWidgetIds: IntArray,
    state: WidgetState,
  ) {
    val views = RemoteViews(context.packageName, R.layout.widget_small)
    val queue = WidgetStorage.queue(context)
    val openApp = activityIntent(context, 100)
    val live = state.hasTrack && SonarePlaybackService.instance != null
    NativeLabels.load(context)

    views.setOnClickPendingIntent(R.id.widget_small_root, openApp)
    views.setOnClickPendingIntent(R.id.widget_small_artwork, openApp)
    views.setContentDescription(R.id.widget_small_artwork, NativeLabels.text("openApp", context))
    views.setContentDescription(R.id.widget_small_next, NativeLabels.text("next", context))
    views.setContentDescription(R.id.widget_small_previous, NativeLabels.text("previous", context))
    views.setInt(R.id.widget_small_play_pause, "setBackgroundResource", playBackground(queue.gold))
    views.setInt(R.id.widget_small_play_pause, "setColorFilter", WidgetColors.ON_ACCENT)

    val playing = live && state.isPlaying
    views.setImageViewResource(
      R.id.widget_small_play_pause,
      if (playing) R.drawable.ic_widget_pause else R.drawable.ic_widget_play,
    )
    views.setContentDescription(
      R.id.widget_small_play_pause,
      if (playing) NativeLabels.text("pause", context) else NativeLabels.text("play", context),
    )

    if (live) {
      views.setOnClickPendingIntent(R.id.widget_small_play_pause, buttonIntent(context, ACTION_PLAY_PAUSE, 101))
      views.setOnClickPendingIntent(R.id.widget_small_next, buttonIntent(context, ACTION_NEXT, 102))
      views.setOnClickPendingIntent(R.id.widget_small_previous, buttonIntent(context, ACTION_PREVIOUS, 103))
    } else {
      views.setOnClickPendingIntent(R.id.widget_small_play_pause, openApp)
      views.setOnClickPendingIntent(R.id.widget_small_next, openApp)
      views.setOnClickPendingIntent(R.id.widget_small_previous, openApp)
    }

    setArtwork(context, views, R.id.widget_small_artwork, state, 10f)
    for (id in appWidgetIds) {
      // The portrait width: too narrow for the artwork, only play/pause and next show; widened,
      // previous joins them.
      val widthDp = manager.getAppWidgetOptions(id)?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
      val full = WidgetLayouts.smallShowsArtwork(widthDp)
      views.setViewVisibility(R.id.widget_small_artwork, if (full) View.VISIBLE else View.GONE)
      views.setViewVisibility(R.id.widget_small_spacer, if (full) View.VISIBLE else View.GONE)
      val previous = WidgetLayouts.smallShowsPrevious(widthDp)
      views.setViewVisibility(R.id.widget_small_previous, if (previous) View.VISIBLE else View.GONE)
      manager.updateAppWidget(id, views)
    }
  }

  private fun updateLarge(
    context: Context,
    manager: AppWidgetManager,
    appWidgetIds: IntArray,
    state: WidgetState,
  ) {
    val queue = WidgetStorage.queue(context)
    // A new song: the lists go back to the top, where it sits (one played song above it).
    val scroll = queue.index != scrolledFor
    scrolledFor = queue.index
    for (id in appWidgetIds) {
      // The portrait height; the launcher sends it when the widget is placed or resized.
      val heightDp = manager.getAppWidgetOptions(id)?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
      val layout = WidgetLayouts.forHeight(heightDp)
      val showPlayed = WidgetLayouts.showsPlayed(heightDp)
      manager.updateAppWidget(id, largeViews(context, id, state, queue, layout, showPlayed, scroll))
    }
  }

  private fun largeViews(
    context: Context,
    appWidgetId: Int,
    state: WidgetState,
    queue: WidgetQueue,
    layout: WidgetLayout,
    showPlayed: Boolean,
    scroll: Boolean,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_large)
    val openApp = activityIntent(context, 200)
    // The last song stays on show after the player is gone (or a reboot); its buttons then open the app.
    val live = state.hasTrack && SonarePlaybackService.instance != null
    val accent = WidgetColors.accent(queue.gold)
    NativeLabels.load(context)

    views.setOnClickPendingIntent(R.id.widget_large_root, openApp)
    views.setOnClickPendingIntent(R.id.widget_large_artwork, openApp)
    views.setContentDescription(R.id.widget_large_artwork, NativeLabels.text("openApp", context))

    // Song
    if (state.hasTrack) {
      views.setTextViewText(R.id.widget_large_title, state.title ?: NativeLabels.text("unknownTitle", context))
      views.setTextViewText(R.id.widget_large_artist, state.artist ?: "")
      views.setViewVisibility(R.id.widget_large_source, View.VISIBLE)
      views.setImageViewResource(
        R.id.widget_large_source,
        if (queue.gold) R.drawable.ic_widget_phone else R.drawable.ic_widget_cloud,
      )
      views.setInt(R.id.widget_large_source, "setColorFilter", accent)
      views.setViewVisibility(R.id.widget_large_heart, View.VISIBLE)
    } else {
      views.setTextViewText(R.id.widget_large_title, NativeLabels.text("nothingPlaying", context))
      views.setTextViewText(R.id.widget_large_artist, NativeLabels.text("tapToOpen", context))
      views.setViewVisibility(R.id.widget_large_source, View.GONE)
      views.setViewVisibility(R.id.widget_large_heart, View.INVISIBLE)
    }
    setArtwork(context, views, R.id.widget_large_artwork, state, 14f)

    // Buttons
    val playing = live && state.isPlaying
    views.setImageViewResource(
      R.id.widget_large_play_pause,
      if (playing) R.drawable.ic_widget_pause else R.drawable.ic_widget_play,
    )
    views.setContentDescription(
      R.id.widget_large_play_pause,
      if (playing) NativeLabels.text("pause", context) else NativeLabels.text("play", context),
    )
    views.setContentDescription(R.id.widget_large_previous, NativeLabels.text("previous", context))
    views.setContentDescription(R.id.widget_large_next, NativeLabels.text("next", context))
    views.setInt(R.id.widget_large_play_pause, "setBackgroundResource", playBackground(queue.gold))
    views.setInt(R.id.widget_large_play_pause, "setColorFilter", WidgetColors.ON_ACCENT)

    views.setImageViewResource(
      R.id.widget_large_heart,
      if (state.liked) R.drawable.ic_widget_heart_filled else R.drawable.ic_widget_heart,
    )
    views.setInt(R.id.widget_large_heart, "setColorFilter", if (state.liked) accent else WidgetColors.MUTED)
    views.setContentDescription(
      R.id.widget_large_heart,
      if (state.liked) NativeLabels.text("unlike", context) else NativeLabels.text("like", context),
    )

    val seek = if (queue.seekStep > 0) View.VISIBLE else View.GONE
    views.setViewVisibility(R.id.widget_large_rewind, seek)
    views.setViewVisibility(R.id.widget_large_forward, seek)
    val seekStep = mapOf("seekStep" to queue.seekStep.toString())
    views.setContentDescription(R.id.widget_large_rewind, NativeLabels.text("seekBack", context, seekStep))
    views.setContentDescription(R.id.widget_large_forward, NativeLabels.text("seekForward", context, seekStep))

    // Nothing to play: the song buttons fade back.
    val alpha = if (state.hasTrack) 255 else 90
    for (button in listOf(R.id.widget_large_previous, R.id.widget_large_rewind, R.id.widget_large_forward, R.id.widget_large_next)) {
      views.setInt(button, "setImageAlpha", alpha)
    }

    val buttons =
      listOf(
        R.id.widget_large_previous to ACTION_PREVIOUS,
        R.id.widget_large_rewind to ACTION_REWIND,
        R.id.widget_large_play_pause to ACTION_PLAY_PAUSE,
        R.id.widget_large_forward to ACTION_FORWARD,
        R.id.widget_large_next to ACTION_NEXT,
        R.id.widget_large_heart to ACTION_LIKE,
        R.id.widget_large_shuffle to ACTION_SHUFFLE,
        R.id.widget_large_repeat to ACTION_REPEAT,
        R.id.widget_large_next_row to ACTION_NEXT,
      )
    buttons.forEachIndexed { i, (view, action) ->
      views.setOnClickPendingIntent(view, if (live) buttonIntent(context, action, 201 + i) else openApp)
    }

    // What fits under the player
    views.setViewVisibility(R.id.widget_large_next_section, if (layout == WidgetLayout.NEXT) View.VISIBLE else View.GONE)
    views.setViewVisibility(R.id.widget_large_queue_section, if (layout == WidgetLayout.QUEUE) View.VISIBLE else View.GONE)
    views.setTextViewText(R.id.widget_large_next_heading, NativeLabels.text("nextHeading", context))
    views.setTextViewText(R.id.widget_large_queue_heading, NativeLabels.text("queueHeading", context))
    views.setTextViewText(R.id.widget_large_queue_empty, NativeLabels.text("queueEmpty", context))

    if (layout == WidgetLayout.NEXT) {
      val next = queue.next
      val text: CharSequence =
        when {
          !state.hasTrack || queue.items.isEmpty() -> NativeLabels.text("queuePanelEmpty", context)
          next == null -> NativeLabels.text("queuePanelEnd", context)
          else ->
            SpannableStringBuilder(next.title).apply {
              if (next.artist.isNotEmpty()) {
                val start = length
                append(" · ").append(next.artist)
                setSpan(ForegroundColorSpan(WidgetColors.MUTED), start, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
              }
            }
        }
      views.setTextViewText(R.id.widget_large_next_title, text)
      views.setTextViewText(R.id.widget_large_next_duration, next?.let { WidgetLayouts.duration(it.durationMs) } ?: "")
    }

    if (layout == WidgetLayout.QUEUE) {
      views.setTextViewText(R.id.widget_large_counter, queue.counter)
      views.setTextViewText(
        R.id.widget_large_time_left,
        if (queue.timeLeft.isNotEmpty() && queue.counter.isNotEmpty()) " · ${queue.timeLeft}" else "",
      )
      views.setInt(R.id.widget_large_shuffle, "setColorFilter", if (queue.shuffle) accent else WidgetColors.MUTED)
      views.setContentDescription(
        R.id.widget_large_shuffle,
        if (queue.shuffle) NativeLabels.text("shuffleOn", context) else NativeLabels.text("shuffleOff", context),
      )
      views.setImageViewResource(
        R.id.widget_large_repeat,
        if (queue.repeat == "one") R.drawable.ic_widget_repeat_one else R.drawable.ic_widget_repeat,
      )
      views.setInt(R.id.widget_large_repeat, "setColorFilter", if (queue.repeat != "off") accent else WidgetColors.MUTED)
      views.setContentDescription(
        R.id.widget_large_repeat,
        when (queue.repeat) {
          "all" -> NativeLabels.text("repeatAll", context)
          "one" -> NativeLabels.text("repeatOne", context)
          else -> NativeLabels.text("repeatOff", context)
        },
      )

      val adapter =
        Intent(context, SonareWidgetQueueService::class.java).apply {
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
          putExtra(SonareWidgetQueueService.EXTRA_SHOW_PLAYED, showPlayed)
          // One list per widget and size: the launcher tells adapters apart by their intent's data.
          data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
        }
      @Suppress("DEPRECATION")
      views.setRemoteAdapter(R.id.widget_large_queue, adapter)
      views.setEmptyView(R.id.widget_large_queue, R.id.widget_large_queue_empty)
      views.setPendingIntentTemplate(R.id.widget_large_queue, rowTemplate(context, live))
      if (scroll) views.setScrollPosition(R.id.widget_large_queue, 0)
    }

    return views
  }

  private fun playBackground(gold: Boolean) =
    if (gold) R.drawable.widget_play_bg_gold else R.drawable.widget_play_bg_green

  private fun setArtwork(context: Context, views: RemoteViews, viewId: Int, state: WidgetState, radiusDp: Float) {
    if (state.artworkBitmap != null) {
      val density = context.resources.displayMetrics.density
      views.setImageViewBitmap(viewId, WidgetStorage.roundCorners(state.artworkBitmap, radiusDp * density))
    } else {
      views.setImageViewResource(viewId, R.drawable.widget_artwork_placeholder)
    }
  }

  /** A button press, delivered to [SonareWidgetReceiver]. */
  private fun buttonIntent(context: Context, action: String, requestCode: Int): PendingIntent {
    val intent = Intent(context, SonareWidgetReceiver::class.java).setAction(action)
    return PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  /**
   * What a queue row tap sends; each row fills in its index and song. Mutable so the fill-in can
   * add them. While the player is gone, a tap opens the app.
   */
  private fun rowTemplate(context: Context, live: Boolean): PendingIntent {
    val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or mutable
    return if (live) {
      val intent = Intent(context, SonareWidgetReceiver::class.java).setAction(ACTION_PLAY_AT)
      PendingIntent.getBroadcast(context, 230, intent, flags)
    } else {
      PendingIntent.getActivity(context, 231, appIntent(context), flags)
    }
  }

  private fun appIntent(context: Context) =
    Intent(context, MainActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NEW_TASK)
    }

  private fun activityIntent(context: Context, requestCode: Int): PendingIntent =
    PendingIntent.getActivity(
      context,
      requestCode,
      appIntent(context),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}
