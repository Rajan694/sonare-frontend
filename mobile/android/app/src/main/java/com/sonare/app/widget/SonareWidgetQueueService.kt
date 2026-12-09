package com.sonare.app.widget

import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import com.sonare.app.R
import com.sonare.app.i18n.NativeLabels

/**
 * The rows of the player widget's queue list. The launcher binds this whenever it draws the list,
 * also while the app is closed; the rows come from the last queue JS sent ([WidgetStorage.queue]).
 */
class SonareWidgetQueueService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
    QueueRows(applicationContext, intent.getBooleanExtra(EXTRA_SHOW_PLAYED, true))

  companion object {
    /** Whether the list starts with the played song (a tall widget) or the playing one. */
    const val EXTRA_SHOW_PLAYED = "com.sonare.app.widget.SHOW_PLAYED"
  }
}

private class QueueRows(private val context: Context, private val showPlayed: Boolean) :
  RemoteViewsService.RemoteViewsFactory {
  private var queue = WidgetQueue()
  private var skipped = 0

  override fun onCreate() {}

  override fun onDataSetChanged() {
    queue = WidgetStorage.queue(context)
    skipped = queue.skipped(showPlayed)
  }

  override fun onDestroy() {}

  override fun getCount(): Int = queue.items.size - skipped

  override fun getViewAt(row: Int): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_queue_row)
    val position = row + skipped
    val item = queue.items.getOrNull(position) ?: return views
    val current = queue.isCurrent(position)
    val played = queue.isPlayed(position)
    val accent = WidgetColors.accent(queue.gold)

    views.setTextViewText(R.id.widget_row_title, item.title)
    views.setTextViewText(R.id.widget_row_artist, item.artist)
    views.setTextViewText(R.id.widget_row_duration, WidgetLayouts.duration(item.durationMs))
    views.setTextViewText(R.id.widget_row_number, queue.number(position).toString())

    views.setViewVisibility(R.id.widget_row_number, if (current) View.GONE else View.VISIBLE)
    views.setViewVisibility(R.id.widget_row_bars, if (current) View.VISIBLE else View.GONE)
    views.setInt(R.id.widget_row_bars, "setColorFilter", accent)

    // Songs already played stay in the list, dimmed, so the one before is a tap away.
    views.setTextColor(
      R.id.widget_row_title,
      when {
        current -> accent
        played -> WidgetColors.PLAYED_TITLE
        else -> WidgetColors.TEXT
      },
    )
    views.setTextColor(R.id.widget_row_artist, if (played) WidgetColors.PLAYED_MUTED else WidgetColors.MUTED)
    val faint = if (played) WidgetColors.PLAYED_FAINT else WidgetColors.FAINT
    views.setTextColor(R.id.widget_row_number, faint)
    views.setTextColor(R.id.widget_row_duration, faint)

    views.setInt(
      R.id.widget_row_root,
      "setBackgroundResource",
      when {
        !current -> 0
        queue.gold -> R.drawable.widget_row_current_gold
        else -> R.drawable.widget_row_current_green
      },
    )
    views.setContentDescription(R.id.widget_row_root, NativeLabels.text("playTrack", context, mapOf("title" to item.title)))

    // The row's place and song: if the queue changed since this row was drawn, JS finds the song.
    val fillIn =
      Intent()
        .putExtra(SonareWidgetUpdater.EXTRA_QUEUE_INDEX, queue.offset + position)
        .putExtra(SonareWidgetUpdater.EXTRA_TRACK_ID, item.id)
    views.setOnClickFillInIntent(R.id.widget_row_root, fillIn)
    return views
  }

  override fun getLoadingView(): RemoteViews? = null

  override fun getViewTypeCount(): Int = 1

  override fun getItemId(position: Int): Long = position.toLong()

  override fun hasStableIds(): Boolean = false
}
