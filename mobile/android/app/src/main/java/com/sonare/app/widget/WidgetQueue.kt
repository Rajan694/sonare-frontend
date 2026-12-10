package com.sonare.app.widget

import java.util.Locale

/** One song in the player widget's queue list. */
data class WidgetQueueItem(
  val id: String,
  val title: String,
  val artist: String,
  val durationMs: Long,
)

/**
 * The queue as the player widget lists it. The queue lives in JS, which sends this whenever it
 * changes (SonarePlayer.setWidgetQueue): a window of it starting one song before the playing one,
 * plus what the queue header and the buttons show.
 */
data class WidgetQueue(
  val items: List<WidgetQueueItem> = emptyList(),
  /** Queue position (0-based) of items[0]. */
  val offset: Int = 0,
  /** Queue position of the playing song. */
  val index: Int = 0,
  /** Songs in the whole queue. */
  val total: Int = 0,
  /** "3 h 40 min left": how long the songs after the playing one run; empty when there are none. */
  val timeLeft: String = "",
  /** An offline queue or a song on the phone: gold instead of green, as in the app. */
  val gold: Boolean = false,
  val shuffle: Boolean = false,
  /** "off", "all" or "one". */
  val repeat: String = "off",
  /** Seconds the rewind / fast-forward buttons jump (Settings → Playback); 0 hides them. */
  val seekStep: Int = 10,
) {
  /** The song after the playing one, when the window holds it. */
  val next: WidgetQueueItem? get() = items.getOrNull(index + 1 - offset)

  /** "62 / 293": the playing song's number in the queue. */
  val counter: String get() = if (total > 0) "${index + 1} / $total" else ""

  fun isCurrent(position: Int) = offset + position == index

  fun isPlayed(position: Int) = offset + position < index

  /** The 1-based number a row shows. */
  fun number(position: Int) = offset + position + 1

  /**
   * Items the list leaves out at the top: the played song before the playing one, when the list
   * is too short for both ([WidgetLayouts.showsPlayed]); the playing song then comes first.
   */
  fun skipped(showPlayed: Boolean): Int = if (showPlayed) 0 else (index - offset).coerceIn(0, items.size)
}

/** The design system's colours the widgets use (tailwind.config.js: acc, gold, t1, t2, t3). */
object WidgetColors {
  val GREEN = 0xFF00E28A.toInt()
  val GOLD = 0xFFFFC24D.toInt()
  val TEXT = 0xFFFFFFFF.toInt()
  val MUTED = 0xFF9A9AA8.toInt()
  val FAINT = 0xFF7E7E8C.toInt()
  val PLAYED_TITLE = 0x80FFFFFF.toInt()
  val PLAYED_MUTED = 0x809A9AA8.toInt()
  val PLAYED_FAINT = 0x807E7E8C.toInt()

  /** Icons on the green / gold play button. */
  val ON_ACCENT = 0xFF000000.toInt()

  fun accent(gold: Boolean) = if (gold) GOLD else GREEN
}

/** What the player widget shows at its size: the queue when tall, else the next song, else neither. */
enum class WidgetLayout { COMPACT, NEXT, QUEUE }

object WidgetLayouts {
  /** Tall enough for the queue header and about two rows under the controls. */
  const val QUEUE_MIN_HEIGHT_DP = 240

  /** Tall enough for the "Next" line under the controls. */
  const val NEXT_MIN_HEIGHT_DP = 150

  /** Tall enough for the played song above the playing one and most of the next (~2.5 rows). */
  const val PLAYED_ROW_MIN_HEIGHT_DP = 300

  /**
   * Wide enough for the 2 x 1 widget's artwork, play and next: 10 + 44 + 44 + 6 + 44 + 10 dp.
   * A 2-cell widget on a 5-column home screen is narrower (~130 dp) and would squeeze out next.
   */
  const val SMALL_ARTWORK_MIN_WIDTH_DP = 158

  /** Wide enough for previous too, before play/pause: another 44 + 6 dp. */
  const val SMALL_PREVIOUS_MIN_WIDTH_DP = SMALL_ARTWORK_MIN_WIDTH_DP + 50

  /** [widthDp] is the 2 x 1 widget's portrait width; 0 (the launcher hasn't said yet) shows the artwork. */
  fun smallShowsArtwork(widthDp: Int): Boolean = widthDp <= 0 || widthDp >= SMALL_ARTWORK_MIN_WIDTH_DP

  /** Whether the widened 2 x 1 widget has room for previous; not until the launcher gives a width. */
  fun smallShowsPrevious(widthDp: Int): Boolean = widthDp >= SMALL_PREVIOUS_MIN_WIDTH_DP

  /** Whether the queue list starts with the played song or, when short, with the playing one. */
  fun showsPlayed(heightDp: Int): Boolean = heightDp >= PLAYED_ROW_MIN_HEIGHT_DP

  /** [heightDp] is the widget's portrait height; 0 (the launcher hasn't said yet) reads as 4 × 2. */
  fun forHeight(heightDp: Int): WidgetLayout =
    when {
      heightDp <= 0 -> WidgetLayout.NEXT
      heightDp >= QUEUE_MIN_HEIGHT_DP -> WidgetLayout.QUEUE
      heightDp >= NEXT_MIN_HEIGHT_DP -> WidgetLayout.NEXT
      else -> WidgetLayout.COMPACT
    }

  /** "4:28", "1:02:05"; empty for an unknown length. */
  fun duration(ms: Long): String {
    if (ms <= 0) return ""
    val total = ms / 1000
    val hours = total / 3600
    val minutes = (total % 3600) / 60
    val seconds = total % 60
    return if (hours > 0) {
      String.format(Locale.ROOT, "%d:%02d:%02d", hours, minutes, seconds)
    } else {
      String.format(Locale.ROOT, "%d:%02d", minutes, seconds)
    }
  }
}
