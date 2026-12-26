package com.sonare.app.player

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.KeyEvent
import androidx.annotation.OptIn
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.BitmapLoader
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSourceBitmapLoader
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.session.CacheBitmapLoader
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.sonare.app.MainActivity
import com.sonare.app.R
import com.sonare.app.i18n.NativeLabels
import com.sonare.app.widget.SonareWidgetUpdater
import com.sonare.app.widget.WidgetState
import com.sonare.app.widget.WidgetStorage

/**
 * Hosts the [PlaybackEngine] inside a media session. Media3 turns that into background
 * playback: a foreground service with the media notification, lock-screen and headset
 * controls, audio focus, and pausing when headphones are unplugged.
 *
 * The queue lives in JS; the engine only knows the current track and the next one.
 * Next/previous pressed outside the app are handed to JS through [RemoteCommands], and so is
 * the heart beside them in the notification and on the lock screen.
 */
@OptIn(UnstableApi::class)
class SonarePlaybackService : MediaSessionService() {
  private var session: MediaSession? = null
  private var engine: PlaybackEngine? = null
  private var bitmapLoader: BitmapLoader? = null
  private var observedPlayer: Player? = null
  private var currentArtworkBitmap: Bitmap? = null
  private var currentArtworkUri: Uri? = null
  /** The heart the notification shows (filled or not), to change it only when the song's liked state does. */
  private var heartShown: Boolean? = null

  private val widgetPlayerListener =
    object : Player.Listener {
      // The heart follows JS (setLiked), which knows the new song's liked state.
      override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        updateWidgets()
      }

      override fun onIsPlayingChanged(isPlaying: Boolean) {
        updateWidgets()
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        updateWidgets()
      }

      override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
        updateWidgets()
      }
    }

  override fun onCreate() {
    super.onCreate()
    instance = this
    // Media3's notification with the theme accent on it (NotificationTheme).
    setMediaNotificationProvider(ThemedNotificationProvider(this))
    // Artwork urls on our API redirect from http to https (i.ytimg.com); allow that hop.
    val http = DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true)
    // googlevideo sends a request without a Range header at ~35 KB/s; any Range gets full speed.
    // Media3 only sets one when it seeks, so add it to reads from the start. A url refused
    // mid-song goes to the fresh one JS fetched ([StreamUrls]).
    val resolvingHttp = ResolvingDataSource.Factory(http) { original ->
      val url = original.uri.toString()
      val fresh = StreamUrls.resolve(url)
      val dataSpec = if (fresh == url) original else original.withUri(Uri.parse(fresh))
      val host = dataSpec.uri.host
      if (host != null && host.endsWith(".googlevideo.com") && dataSpec.position == 0L) {
        val headers = dataSpec.httpRequestHeaders.toMutableMap()
        val hasRange = headers.keys.any { it.equals("Range", ignoreCase = true) }
        if (!hasRange) {
          headers["Range"] = "bytes=0-"
        }
        dataSpec.buildUpon().setHttpRequestHeaders(headers).build()
      } else {
        dataSpec
      }
    }
    // Streams go through the stream cache (files on the phone don't: DefaultDataSource only
    // uses this factory for http).
    val cachedHttp =
      CacheDataSource.Factory()
        .setCache(StreamCache.get(this))
        .setUpstreamDataSourceFactory(resolvingHttp)
        .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
    val dataSource = DefaultDataSource.Factory(this, cachedHttp)
    val artworkSource = DefaultDataSource.Factory(this, resolvingHttp)

    val engine = PlaybackEngine(this, dataSource)
    this.engine = engine
    PlaybackEngine.instance = engine

    val openApp =
      PendingIntent.getActivity(
        this,
        0,
        Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
      )

    val callback = HeadsetSessionCallback(engine)

    val cachedBitmapLoader =
      CacheBitmapLoader(DataSourceBitmapLoader(DataSourceBitmapLoader.DEFAULT_EXECUTOR_SERVICE.get(), artworkSource))
    this.bitmapLoader = cachedBitmapLoader

    session =
      MediaSession.Builder(this, QueueForwardingPlayer(engine.active, engine))
        .setSessionActivity(openApp)
        .setCallback(callback)
        // Cached: without it every notification and session update downloads the artwork again
        // (the default loader is wrapped the same way; a custom one isn't).
        .setBitmapLoader(cachedBitmapLoader)
        .setMediaButtonPreferences(listOf(heartButton(this, isLiked)))
        .build()
    heartShown = isLiked

    observedPlayer = engine.active
    observedPlayer?.addListener(widgetPlayerListener)

    // A crossfade hands playback to the other player; the session (notification, lock
    // screen, the app's controller) follows it.
    engine.onActiveChanged = { player ->
      session?.player = QueueForwardingPlayer(player, engine)
      observedPlayer?.removeListener(widgetPlayerListener)
      player.addListener(widgetPlayerListener)
      observedPlayer = player
      updateWidgets()
    }

    updateWidgets()
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

  /**
   * A widget button or queue row ([SonareWidgetReceiver]). Play/pause goes the forwarding player's
   * way, so fades apply; the rest go to JS, which owns the queue and the seek step.
   */
  fun handleWidgetAction(action: String, intent: Intent) {
    val eng = engine ?: return
    if (eng.active.mediaItemCount == 0) return

    when (action) {
      SonareWidgetUpdater.ACTION_PLAY_PAUSE -> {
        eng.finishFade()
        if (eng.active.playWhenReady) eng.pause() else eng.play()
      }
      SonareWidgetUpdater.ACTION_NEXT -> RemoteCommands.send("next")
      SonareWidgetUpdater.ACTION_PREVIOUS -> RemoteCommands.send("previous")
      SonareWidgetUpdater.ACTION_LIKE -> RemoteCommands.send("like")
      SonareWidgetUpdater.ACTION_REWIND -> RemoteCommands.send("rewind")
      SonareWidgetUpdater.ACTION_FORWARD -> RemoteCommands.send("forward")
      SonareWidgetUpdater.ACTION_SHUFFLE -> RemoteCommands.send("shuffle")
      SonareWidgetUpdater.ACTION_REPEAT -> RemoteCommands.send("repeat")
      SonareWidgetUpdater.ACTION_PLAY_AT -> {
        val index = intent.getIntExtra(SonareWidgetUpdater.EXTRA_QUEUE_INDEX, -1)
        val id = intent.getStringExtra(SonareWidgetUpdater.EXTRA_TRACK_ID)
        if (index >= 0 && id != null) RemoteCommands.send("playAt", index, id)
      }
    }
  }

  /** The notification / lock-screen heart follows the current song's liked state. */
  /** `force`: redraw even when the state is unchanged (the app language changed the label). */
  fun updateHeart(force: Boolean = false) {
    if (heartShown == isLiked && !force) return
    heartShown = isLiked
    session?.setMediaButtonPreferences(listOf(heartButton(this, isLiked)))
  }

  /** Redraws the media notification (a new theme accent); Media3 skips unchanged buttons, so ask it directly. */
  fun refreshNotification() {
    val session = session ?: return
    val player = session.player
    val playing = player.playWhenReady && player.playbackState != Player.STATE_IDLE && player.playbackState != Player.STATE_ENDED
    onUpdateNotification(session, playing)
  }

  fun updateWidgets() {
    val player = engine?.active
    val item = player?.currentMediaItem
    val metadata = item?.mediaMetadata
    val isPlaying = player?.isPlaying ?: false
    val hasTrack = item != null && player.playbackState != Player.STATE_IDLE && player.playbackState != Player.STATE_ENDED
    val title = metadata?.title?.toString()
    val artist = metadata?.artist?.toString()
    val artworkUri = metadata?.artworkUri

    if (!hasTrack) {
      currentArtworkBitmap = null
      currentArtworkUri = null
      val state =
        WidgetState(
          title = null,
          artist = null,
          artworkBitmap = null,
          isPlaying = false,
          liked = false,
          hasTrack = false,
        )
      currentWidgetState = state
      SonareWidgetUpdater.updateAll(this, state)
      WidgetStorage.saveState(this, state)
      return
    }

    val existingBitmap = if (artworkUri != null && artworkUri == currentArtworkUri) currentArtworkBitmap else null

    val state =
      WidgetState(
        title = title,
        artist = artist,
        artworkBitmap = existingBitmap,
        isPlaying = isPlaying,
        liked = isLiked,
        hasTrack = true,
      )
    currentWidgetState = state
    SonareWidgetUpdater.updateAll(this, state)
    WidgetStorage.saveState(this, state)

    if (artworkUri != null && artworkUri != currentArtworkUri) {
      currentArtworkUri = artworkUri
      val future = bitmapLoader?.loadBitmap(artworkUri)
      if (future != null) {
        future.addListener(
          {
            try {
              val raw = future.get()
              if (raw != null && currentArtworkUri == artworkUri) {
                val scaled = WidgetStorage.scaleArtwork(raw, 300)
                currentArtworkBitmap = scaled
                val updatedState = currentWidgetState?.copy(artworkBitmap = scaled) ?: state.copy(artworkBitmap = scaled)
                currentWidgetState = updatedState
                SonareWidgetUpdater.updateAll(this, updatedState)
                WidgetStorage.saveState(this, updatedState)
              }
            } catch (_: Exception) {}
          },
          ContextCompat.getMainExecutor(this),
        )
      }
    }
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // Swiping the app away from Recents closes it: the music stops (no fade) and the
    // notification goes with the service.
    engine?.let {
      it.finishFade()
      it.active.pause()
    }
    // The app's own controller keeps the service bound, so stopSelf() alone leaves it (and the
    // notification) up. Releasing the session disconnects every controller; the app hears it
    // (SonarePlayerModule's closedListener) and connects afresh when it plays again.
    session?.release()
    session = null
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    observedPlayer?.removeListener(widgetPlayerListener)
    observedPlayer = null
    bitmapLoader = null

    // Gone first, so the widgets are drawn with buttons that open the app.
    instance = null
    val lastState = currentWidgetState?.copy(isPlaying = false) ?: WidgetStorage.loadState(this).copy(isPlaying = false)
    currentWidgetState = lastState
    WidgetStorage.saveState(this, lastState)
    SonareWidgetUpdater.updateAll(this, lastState)

    session?.release()
    session = null
    engine?.release()
    engine = null
    PlaybackEngine.instance = null
    super.onDestroy()
  }

  companion object {
    /** Stored actions for headset button presses, set from JS; survives service restarts. */
    @Volatile var headsetActions: HeadsetActions = HeadsetActions.DEFAULT

    @Volatile var isLiked: Boolean = false

    /** The notification's heart; pressed, it goes to JS as the "like" remote command. */
    const val LIKE_COMMAND_ACTION = "com.sonare.app.LIKE"
    val LIKE_COMMAND = SessionCommand(LIKE_COMMAND_ACTION, Bundle.EMPTY)

    fun heartButton(context: Context, liked: Boolean): CommandButton =
      CommandButton.Builder(if (liked) CommandButton.ICON_HEART_FILLED else CommandButton.ICON_HEART_UNFILLED)
        // Our own drawing; the ICON_ constant still tells cars and watches it's a heart.
        .setCustomIconResId(if (liked) R.drawable.ic_player_heart_filled else R.drawable.ic_player_heart)
        .setDisplayName(NativeLabels.text(if (liked) "unlike" else "like", context))
        .setSessionCommand(LIKE_COMMAND)
        .setSlots(CommandButton.SLOT_FORWARD_SECONDARY, CommandButton.SLOT_OVERFLOW)
        .build()
    @Volatile var instance: SonarePlaybackService? = null
    @Volatile var currentWidgetState: WidgetState? = null

    fun setLiked(context: Context, liked: Boolean) {
      isLiked = liked
      val service = instance
      if (service != null) {
        Handler(Looper.getMainLooper()).post {
          service.updateHeart()
          service.updateWidgets()
        }
      } else {
        val saved = WidgetStorage.loadState(context)
        val updated = saved.copy(liked = liked)
        currentWidgetState = updated
        WidgetStorage.saveState(context, updated)
        SonareWidgetUpdater.updateAll(context, updated)
      }
    }
  }
}

/**
 * Handles media button events for headset hook and play/pause buttons.
 *
 * Counts rapid presses within 400 ms. When the window expires with no further presses,
 * runs the action assigned to 1, 2, or 3 presses (e.g. play/pause, next, previous, like).
 * Other buttons or long presses fall back to Media3 defaults.
 */
@OptIn(UnstableApi::class)
private class HeadsetSessionCallback(private val engine: PlaybackEngine) : MediaSession.Callback {
  private val handler = Handler(Looper.getMainLooper())
  private val detector = HeadsetButtonDetector(400L)

  // Every controller (notification, lock screen, the app) may send the heart's command.
  override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
    val commands =
      MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon().add(SonarePlaybackService.LIKE_COMMAND).build()
    return MediaSession.ConnectionResult.AcceptedResultBuilder(session).setAvailableSessionCommands(commands).build()
  }

  override fun onCustomCommand(
    session: MediaSession,
    controller: MediaSession.ControllerInfo,
    customCommand: SessionCommand,
    args: Bundle,
  ): ListenableFuture<SessionResult> {
    if (customCommand.customAction != SonarePlaybackService.LIKE_COMMAND_ACTION) {
      return super.onCustomCommand(session, controller, customCommand, args)
    }
    RemoteCommands.send("like")
    return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
  }

  private val commitTask = Runnable {
    val count = detector.takeCount()
    if (count <= 0) return@Runnable
    val action = SonarePlaybackService.headsetActions.actionForCount(count)
    executeAction(action)
  }

  override fun onMediaButtonEvent(
    session: MediaSession,
    controllerInfo: MediaSession.ControllerInfo,
    intent: Intent,
  ): Boolean {
    val keyEvent =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT) as? KeyEvent
      } ?: return super.onMediaButtonEvent(session, controllerInfo, intent)

    val keyCode = keyEvent.keyCode
    val isHeadsetButton = keyCode == KeyEvent.KEYCODE_HEADSETHOOK || keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE

    if (!isHeadsetButton) {
      return super.onMediaButtonEvent(session, controllerInfo, intent)
    }

    // Long presses have repeatCount > 0 or are left to the system; only count initial down.
    if (keyEvent.action != KeyEvent.ACTION_DOWN || keyEvent.repeatCount != 0) {
      return super.onMediaButtonEvent(session, controllerInfo, intent)
    }

    handler.removeCallbacks(commitTask)
    detector.recordPress(SystemClock.uptimeMillis())
    handler.postDelayed(commitTask, 400L)
    return true
  }

  private fun executeAction(action: HeadsetAction) {
    when (action) {
      HeadsetAction.PLAY_PAUSE -> {
        // Forwarding player path: finish fade then toggle play/pause so volume ramps apply.
        engine.finishFade()
        if (engine.active.playWhenReady) {
          engine.pause()
        } else {
          engine.play()
        }
      }
      HeadsetAction.NEXT -> RemoteCommands.send("next")
      HeadsetAction.PREVIOUS -> RemoteCommands.send("previous")
      HeadsetAction.LIKE -> RemoteCommands.send("like")
      HeadsetAction.NONE -> { /* do nothing */ }
    }
  }
}

/**
 * Advertises next/previous so the notification and lock screen show them, even though the
 * player itself holds a single item, and routes the presses to JS.
 */
@OptIn(UnstableApi::class)
private class QueueForwardingPlayer(player: Player, private val engine: PlaybackEngine) : ForwardingPlayer(player) {
  private val queueCommands =
    intArrayOf(
      Player.COMMAND_SEEK_TO_NEXT,
      Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
      Player.COMMAND_SEEK_TO_PREVIOUS,
      Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
    )

  override fun getAvailableCommands(): Player.Commands =
    super.getAvailableCommands().buildUpon().addAll(*queueCommands).build()

  override fun isCommandAvailable(command: Int): Boolean =
    command in queueCommands || super.isCommandAvailable(command)

  // Any command from the user ends a crossfade at once rather than fighting it.
  override fun play() {
    engine.finishFade()
    engine.play()
  }

  override fun pause() {
    engine.finishFade()
    engine.pause()
  }

  override fun setPlayWhenReady(playWhenReady: Boolean) {
    engine.finishFade()
    engine.setPlayWhenReady(playWhenReady)
  }

  override fun seekTo(positionMs: Long) {
    engine.finishFade()
    super.seekTo(positionMs)
  }

  override fun seekTo(mediaItemIndex: Int, positionMs: Long) {
    engine.finishFade()
    super.seekTo(mediaItemIndex, positionMs)
  }

  override fun stop() {
    engine.finishFade()
    super.stop()
  }

  override fun seekToNext() = RemoteCommands.send("next")

  override fun seekToNextMediaItem() = RemoteCommands.send("next")

  override fun seekToPrevious() = RemoteCommands.send("previous")

  override fun seekToPreviousMediaItem() = RemoteCommands.send("previous")
}

/**
 * Next/previous pressed outside the app, delivered to whoever is listening (the JS module). A
 * widget queue row ("playAt") also says which entry: its queue [index] and song [id].
 */
object RemoteCommands {
  @Volatile var listener: ((command: String, index: Int, id: String?) -> Unit)? = null

  fun send(command: String, index: Int = -1, id: String? = null) {
    listener?.invoke(command, index, id)
  }
}
