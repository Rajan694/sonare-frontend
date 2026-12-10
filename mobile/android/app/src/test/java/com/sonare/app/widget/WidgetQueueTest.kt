package com.sonare.app.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetQueueTest {
  private fun item(n: Int) = WidgetQueueItem("yt:$n", "Song $n", "Singer $n", 240_000)

  // Queue positions 61..66 (0-based), the playing song at 62: the window starts one song before it.
  private val queue = WidgetQueue(items = (61..66).map(::item), offset = 61, index = 62, total = 293)

  @Test
  fun `rows know their number and whether they were played or are playing`() {
    assertEquals(62, queue.number(0))
    assertTrue(queue.isPlayed(0))
    assertTrue(queue.isCurrent(1))
    assertFalse(queue.isPlayed(1))
    assertFalse(queue.isCurrent(2))
    assertEquals("63 / 293", queue.counter)
  }

  @Test
  fun `next is the song after the playing one`() {
    assertEquals("yt:63", queue.next?.id)
    assertNull(queue.copy(index = 66).next)
    assertEquals("", WidgetQueue().counter)
  }

  @Test
  fun `the layout follows the widget's height`() {
    assertEquals(WidgetLayout.COMPACT, WidgetLayouts.forHeight(110))
    assertEquals(WidgetLayout.NEXT, WidgetLayouts.forHeight(180))
    assertEquals(WidgetLayout.QUEUE, WidgetLayouts.forHeight(240))
    assertEquals(WidgetLayout.QUEUE, WidgetLayouts.forHeight(420))
    // The launcher hasn't sent a size yet.
    assertEquals(WidgetLayout.NEXT, WidgetLayouts.forHeight(0))
  }

  @Test
  fun `a short list starts at the playing song, a tall one with the played song`() {
    assertTrue(WidgetLayouts.showsPlayed(385))
    assertFalse(WidgetLayouts.showsPlayed(250))
    assertEquals(0, queue.skipped(showPlayed = true))
    assertEquals(1, queue.skipped(showPlayed = false))
    // The first song of a queue has nothing played before it.
    assertEquals(0, queue.copy(offset = 62).skipped(showPlayed = false))
  }

  @Test
  fun `the 2 x 1 widget drops its artwork when two cells are too narrow`() {
    assertFalse(WidgetLayouts.smallShowsArtwork(130))
    assertTrue(WidgetLayouts.smallShowsArtwork(158))
    assertTrue(WidgetLayouts.smallShowsArtwork(180))
    // Not known yet: the artwork shows.
    assertTrue(WidgetLayouts.smallShowsArtwork(0))
  }

  @Test
  fun `the widened 2 x 1 widget gets previous too`() {
    assertFalse(WidgetLayouts.smallShowsPrevious(0))
    assertFalse(WidgetLayouts.smallShowsPrevious(158))
    assertTrue(WidgetLayouts.smallShowsPrevious(208))
    assertTrue(WidgetLayouts.smallShowsPrevious(310))
  }

  @Test
  fun `durations read as m ss or h mm ss`() {
    assertEquals("4:28", WidgetLayouts.duration(268_000))
    assertEquals("0:30", WidgetLayouts.duration(30_400))
    assertEquals("1:02:05", WidgetLayouts.duration(3_725_000))
    assertEquals("", WidgetLayouts.duration(0))
  }

  @Test
  fun `the accent is gold for offline and green otherwise`() {
    assertEquals(WidgetColors.GOLD, WidgetColors.accent(true))
    assertEquals(WidgetColors.GREEN, WidgetColors.accent(false))
  }
}
