package com.sonare.app.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle

/**
 * The resizable player widget: artwork, title, artist, previous / rewind / play / fast-forward /
 * next, the heart, and under them the queue (4 x 3 and up) or the next song (4 x 2).
 */
class SonareWidgetLarge : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    super.onUpdate(context, appWidgetManager, appWidgetIds)
    SonareWidgetUpdater.updateLargeWidgets(context, appWidgetManager, appWidgetIds)
  }

  /** Resized: draw it again, with the queue or the next song as the new size allows. */
  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: Bundle,
  ) {
    super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
    SonareWidgetUpdater.updateLargeWidgets(context, appWidgetManager, intArrayOf(appWidgetId))
  }
}
