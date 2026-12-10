package com.sonare.app.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle

/**
 * 2x1 compact home-screen widget: artwork, play/pause and skip-forward (previous too when widened).
 */
class SonareWidgetSmall : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    super.onUpdate(context, appWidgetManager, appWidgetIds)
    SonareWidgetUpdater.updateSmallWidgets(context, appWidgetManager, appWidgetIds)
  }

  /** Placed or resized: the artwork shows only when there's room for it next to both buttons. */
  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: Bundle,
  ) {
    super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
    SonareWidgetUpdater.updateSmallWidgets(context, appWidgetManager, intArrayOf(appWidgetId))
  }
}
