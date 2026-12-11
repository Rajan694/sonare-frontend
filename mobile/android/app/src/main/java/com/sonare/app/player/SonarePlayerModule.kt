package com.sonare.app.player

import android.content.ComponentName
import android.content.Context
import android.media.AudioManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.google.common.util.concurrent.ListenableFuture
import com.sonare.app.player.dsp.AudioEffects
import com.sonare.app.player.dsp.DspSettings
import com.sonare.app.player.dsp.LevelMeter
import com.sonare.app.player.dsp.SpatialEffects
import com.sonare.app.widget.SonareWidgetUpdater
import com.sonare.app.widget.WidgetQueue
import com.sonare.app.widget.WidgetQueueItem
import com.sonare.app.widget.WidgetStorage
import com.sonare.app.i18n.NativeLabels

/**
 * JS face of [SonarePlaybackService]. Talks to the service through a MediaController, which
 * also starts it, so playback outlives the activity. Emits:
 *  - `SonarePlayer.state`    { playWhenReady, isPlaying, buffering, ended, mediaId }
 *  - `SonarePlayer.progress` { positionMs, durationMs, bufferedMs, level } every 500ms while playing;
 *                            level is the loudness (RMS, 0..1) of the audio decoded since the last one
 *  - `SonarePlayer.error`    { message, code, mediaId, positionMs }
 *  - `SonarePlayer.remote`   { command: "next" | "previous" } from notification / lock screen
 *  - `SonarePlayer.advance`  { mediaId } when the engine moved on to the next track by itself
 *                            (gapless or crossfade), sent before the state change it causes
 *  - `SonarePlayer.streamRefused` { mediaId, url } when the server refused a stream url (403) while
 *                            loading; JS answers with replaceUrl() and the retry carries on
 */
class SonarePlayerModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val main = Handler(Looper.getMainLooper())
  private var controller: MediaController? = null
  private var connecting: ListenableFuture<MediaController>? = null
  private val pending = mutableListOf<(MediaController) -> Unit>()

  override fun getName() = NAME

  /** Runs [block] on the main thread once a controller is connected (MediaController is main-thread only). */
  private fun withController(block: (MediaController) -> Unit) {
    main.post {
      val c = controller
      if (c != null) {
        block(c)
        return@post
      }
      pending += block
      if (connecting == null) connect()
    }
  }

  private fun connect() {
    val token = SessionToken(context, ComponentName(context, SonarePlaybackService::class.java))
    val future = MediaController.Builder(context, token).setListener(closedListener).buildAsync()
    connecting = future
    future.addListener(
      {
        connecting = null
        val c =
          try {
            future.get()
          } catch (e: Exception) {
            pending.clear()
            emit(EVENT_ERROR, Arguments.createMap().apply { putString("message", "Player unavailable: ${e.message}") })
            return@addListener
          }
        controller = c
        c.addListener(listener)
        RemoteCommands.listener = { command, index, id ->
          emit(
            EVENT_REMOTE,
            Arguments.createMap().apply {
              putString("command", command)
              if (index >= 0) putInt("index", index)
              if (id != null) putString("id", id)
            },
          )
        }
        EngineEvents.advanceListener = { mediaId ->
          emit(EVENT_ADVANCE, Arguments.createMap().apply { putString("mediaId", mediaId) })
        }
        EngineEvents.refusedListener = { mediaId, url ->
          emit(
            EVENT_REFUSED,
            Arguments.createMap().apply {
              putString("mediaId", mediaId)
              putString("url", url)
            },
          )
        }
        pending.forEach { it(c) }
        pending.clear()
      },
      ContextCompat.getMainExecutor(context),
    )
  }

  /**
   * The service went away under the app (swiped from Recents): drop the dead controller, so the
   * next call connects afresh, and tell JS the song it held is gone.
   */
  private val closedListener =
    object : MediaController.Listener {
      override fun onDisconnected(c: MediaController) {
        if (controller !== c) return // released by invalidate()
        c.removeListener(listener)
        controller = null
        stopProgress()
        emit(EVENT_CLOSED, Arguments.createMap())
      }
    }

  private val listener =
    object : Player.Listener {
      override fun onEvents(player: Player, events: Player.Events) {
        if (
          events.containsAny(
            Player.EVENT_PLAY_WHEN_READY_CHANGED,
            Player.EVENT_PLAYBACK_STATE_CHANGED,
            Player.EVENT_IS_PLAYING_CHANGED,
            Player.EVENT_MEDIA_ITEM_TRANSITION,
          )
        ) {
          emitState(player)
        }
        if (events.contains(Player.EVENT_IS_PLAYING_CHANGED)) {
          if (player.isPlaying) startProgress() else stopProgress()
          emitProgress(player)
        }
      }

      override fun onPlayerError(error: PlaybackException) {
        val player = controller
        emit(
          EVENT_ERROR,
          Arguments.createMap().apply {
            putString("message", "${error.errorCodeName}: ${error.message}")
            // ERROR_CODE_IO_BAD_HTTP_STATUS on a YouTube url: JS fetches a fresh one and resumes.
            putString("code", error.errorCodeName)
            putString("mediaId", player?.currentMediaItem?.mediaId)
            putDouble("positionMs", (player?.currentPosition ?: 0L).toDouble())
          },
        )
      }
    }

  private val progressTick =
    object : Runnable {
      override fun run() {
        controller?.let { emitProgress(it) }
        main.postDelayed(this, PROGRESS_INTERVAL_MS)
      }
    }

  private fun startProgress() {
    main.removeCallbacks(progressTick)
    main.post(progressTick)
  }

  private fun stopProgress() = main.removeCallbacks(progressTick)

  private fun emitState(player: Player) {
    emit(
      EVENT_STATE,
      Arguments.createMap().apply {
        // A pause that is still fading out counts as paused (see PlaybackEngine.isPausing).
        val pausing = PlaybackEngine.instance?.isPausing == true
        putBoolean("playWhenReady", player.playWhenReady && !pausing)
        putBoolean("isPlaying", player.isPlaying && !pausing)
        putBoolean("buffering", player.playbackState == Player.STATE_BUFFERING)
        putBoolean("ended", player.playbackState == Player.STATE_ENDED)
        putString("mediaId", player.currentMediaItem?.mediaId)
      },
    )
  }

  private fun emitProgress(player: Player) {
    val duration = player.duration.takeIf { it != C.TIME_UNSET } ?: 0L
    emit(
      EVENT_PROGRESS,
      Arguments.createMap().apply {
        putDouble("positionMs", player.currentPosition.toDouble())
        putDouble("durationMs", duration.toDouble())
        putDouble("bufferedMs", player.bufferedPosition.toDouble())
        // How loud the audio decoded since the last event was, for the waveform.
        putDouble("level", LevelMeter.take().toDouble())
      },
    )
  }

  private fun emit(event: String, payload: WritableMap?) {
    if (context.hasActiveReactInstance()) context.emitDeviceEvent(event, payload)
  }

  private fun mediaItem(options: ReadableMap): MediaItem? {
    val url = options.getString("url")
    if (url.isNullOrEmpty()) return null
    val metadata =
      MediaMetadata.Builder()
        .setTitle(options.getString("title"))
        .setArtist(options.getString("artist"))
        .setAlbumTitle(if (options.hasKey("album")) options.getString("album") else null)
        .setArtworkUri(if (options.hasKey("artworkUrl")) options.getString("artworkUrl")?.let(Uri::parse) else null)
        .build()
    return MediaItem.Builder()
      .setMediaId(if (options.hasKey("id")) options.getString("id") ?: url else url)
      .setUri(url)
      // The stream cache's key: the track and its format, since the url changes every time.
      .setCustomCacheKey(if (options.hasKey("cacheKey")) options.getString("cacheKey") else null)
      .setMediaMetadata(metadata)
      .build()
  }

  /** How much the stream cache holds, in bytes. */
  @ReactMethod
  fun streamCacheBytes(promise: Promise) {
    Thread { promise.resolve(StreamCache.bytes(context).toDouble()) }.start()
  }

  /** The stream cache's keys (the `cacheKey`s loads passed), each with whether the whole song is saved. */
  @ReactMethod
  fun streamCacheEntries(promise: Promise) {
    Thread {
      try {
        val list = Arguments.createArray()
        for ((key, complete) in StreamCache.entries(context)) {
          list.pushMap(
            Arguments.createMap().apply {
              putString("key", key)
              putBoolean("complete", complete)
            }
          )
        }
        promise.resolve(list)
      } catch (e: Exception) {
        promise.reject("E_STREAM_CACHE", e.message, e)
      }
    }.start()
  }

  /** Empties the stream cache (downloads are kept). */
  @ReactMethod
  fun clearStreamCache(promise: Promise) {
    Thread {
      StreamCache.clear(context)
      promise.resolve(StreamCache.bytes(context).toDouble())
    }.start()
  }

  /** Replace whatever is loaded with one track; the lock screen shows its metadata. */
  @ReactMethod
  fun load(options: ReadableMap, promise: Promise) {
    val item = mediaItem(options)
    if (item == null) {
      promise.reject("E_NO_URL", "load() needs a url")
      return
    }
    val startMs = if (options.hasKey("startMs")) options.getDouble("startMs").toLong() else 0L
    val autoplay = !options.hasKey("autoplay") || options.getBoolean("autoplay")

    withController {
      val engine = PlaybackEngine.instance
      if (engine == null) {
        promise.reject("E_NO_ENGINE", "The playback service is not running")
        return@withController
      }
      engine.load(item, startMs, autoplay)
      promise.resolve(null)
    }
  }

  /** Loads of the track loaded with `url` go to `fresh` from now on (see [StreamUrls]). */
  @ReactMethod
  fun replaceUrl(url: String, fresh: String) {
    StreamUrls.replace(url, fresh)
  }

  /** The track after the current one (null: none), for gapless playback and crossfades. */
  @ReactMethod
  fun setNext(options: ReadableMap?) {
    val item = options?.let(::mediaItem)
    withController { PlaybackEngine.instance?.setNext(item) }
  }

  /** `{ crossfadeMs, gapless }`; crossfadeMs 0 turns crossfading off. */
  @ReactMethod
  fun setTransitions(options: ReadableMap) {
    val value =
      Transitions(
        crossfadeMs = if (options.hasKey("crossfadeMs")) options.getDouble("crossfadeMs").toLong().coerceIn(0, 12_000) else 0,
        gapless = options.hasKey("gapless") && options.getBoolean("gapless"),
      )
    PlaybackEngine.pendingTransitions = value
    main.post { PlaybackEngine.instance?.setTransitions(value) }
  }

  /** Playback speed, 0.5..2; pitch is preserved. */
  @ReactMethod
  fun setSpeed(speed: Double) {
    val value = speed.toFloat().coerceIn(0.5f, 2f)
    PlaybackEngine.pendingSpeed = value
    main.post { PlaybackEngine.instance?.setSpeed(value) }
  }

  /** Pitch shift in semitones (-6..6), independent of speed. */
  @ReactMethod
  fun setPitch(semitones: Double) {
    val value = semitones.toFloat().coerceIn(-6f, 6f)
    PlaybackEngine.pendingPitch = value
    main.post { PlaybackEngine.instance?.setPitch(value) }
  }

  /** Short volume fades (~300 ms) on play, pause, and track load. */
  @ReactMethod
  fun setFades(enabled: Boolean) {
    PlaybackEngine.pendingFades = enabled
    main.post { PlaybackEngine.instance?.setFades(enabled) }
  }

  /** Headset button actions for 1, 2, and 3 clicks ({ single, double, triple }). */
  @ReactMethod
  fun setHeadsetActions(actions: ReadableMap) {
    SonarePlaybackService.headsetActions = HeadsetActions.fromReadableMap(actions)
  }

  /** Whether the current song is liked: the home-screen widget's heart shows it. */
  @ReactMethod
  fun setLiked(liked: Boolean) {
    SonarePlaybackService.setLiked(context, liked)
  }

  /** The theme's accent for the notifications (#rrggbb); a showing media notification redraws. */
  @ReactMethod
  fun setNotificationAccent(hex: String) {
    if (!NotificationTheme.setAccent(context, hex)) return
    main.post { SonarePlaybackService.instance?.refreshNotification() }
  }

  /** The queue the player widget lists (a window around the playing song) and its header and buttons. */
  @ReactMethod
  fun setWidgetQueue(options: ReadableMap) {
    val array = options.getArray("items")
    val items =
      (0 until (array?.size() ?: 0)).mapNotNull { i ->
        val item = array?.getMap(i) ?: return@mapNotNull null
        WidgetQueueItem(
          id = item.getString("id") ?: return@mapNotNull null,
          title = item.getString("title") ?: "",
          artist = item.getString("artist") ?: "",
          durationMs = if (item.hasKey("durationMs")) item.getDouble("durationMs").toLong() else 0L,
        )
      }
    fun int(key: String, fallback: Int) = if (options.hasKey(key)) options.getInt(key) else fallback
    fun bool(key: String) = options.hasKey(key) && options.getBoolean(key)
    val queue =
      WidgetQueue(
        items = items,
        offset = int("offset", 0),
        index = int("index", 0),
        total = int("total", items.size),
        timeLeft = if (options.hasKey("timeLeft")) options.getString("timeLeft") ?: "" else "",
        gold = bool("gold"),
        shuffle = bool("shuffle"),
        repeat = if (options.hasKey("repeat")) options.getString("repeat") ?: "off" else "off",
        seekStep = int("seekStep", 10),
      )
    main.post {
      WidgetStorage.saveQueue(context, queue)
      SonareWidgetUpdater.queueChanged(context)
    }
  }

  /**
   * The widget and notification texts in the app's language (built by src/lib/nativeLabels.ts).
   * Saves them, then redraws the widgets (queue rows too) and re-sends the heart's name.
   */
  @ReactMethod
  fun setLabels(labels: ReadableMap) {
    val texts = mutableMapOf<String, String>()
    val iterator = labels.keySetIterator()
    while (iterator.hasNextKey()) {
      val key = iterator.nextKey()
      labels.getString(key)?.let { texts[key] = it }
    }
    NativeLabels.save(context, texts)
    main.post {
      SonareWidgetUpdater.queueChanged(context)
      SonarePlaybackService.instance?.updateHeart(force = true)
    }
  }

  /** The phone's media volume (0 = silent), so the app can say why nothing is heard. */
  @ReactMethod
  fun mediaVolume(promise: Promise) {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    promise.resolve(audio.getStreamVolume(AudioManager.STREAM_MUSIC))
  }

  /** "Turn up": media volume to a third, with the system volume panel shown to fine-tune it. */
  @ReactMethod
  fun raiseVolume() {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
    val target = maxOf(1, max / 3)
    if (audio.getStreamVolume(AudioManager.STREAM_MUSIC) < target) {
      audio.setStreamVolume(AudioManager.STREAM_MUSIC, target, AudioManager.FLAG_SHOW_UI)
    }
  }

  /** `{ enabled, gains: number[8], bassBoost, virtualizer, normalization }` for the audio processor. */
  @ReactMethod
  fun setAudioEffects(options: ReadableMap) {
    val gains = options.getArray("gains")
    AudioEffects.update(
      DspSettings(
        enabled = !options.hasKey("enabled") || options.getBoolean("enabled"),
        gains = List(DspSettings.EQ_BANDS.size) { i -> if (gains != null && i < gains.size()) gains.getDouble(i) else 0.0 },
        bassBoost = if (options.hasKey("bassBoost")) options.getDouble("bassBoost") else 0.0,
        virtualizer = if (options.hasKey("virtualizer")) options.getDouble("virtualizer") else 0.0,
        normalization = options.hasKey("normalization") && options.getBoolean("normalization"),
      ),
    )
  }

  /** Spatial audio stage parameters for the audio processor. */
  @ReactMethod
  fun setSpatialAudio(options: ReadableMap) {
    val params = SpatialEffects.fromReadableMap(options)
    AudioEffects.updateSpatial(params)
  }

  @ReactMethod fun play() = withController { it.play() }

  @ReactMethod fun pause() = withController { it.pause() }

  @ReactMethod
  fun seekTo(positionMs: Double) = withController {
    it.seekTo(positionMs.toLong())
    emitProgress(it)
  }

  /**
   * Stop and unload; the notification goes away with it. Straight to the engine, like load():
   * through the controller it reached the player asynchronously, so the startup stop() could
   * land after a restored track had loaded and unload it again.
   */
  @ReactMethod
  fun stop() = withController { PlaybackEngine.instance?.stop() }

  // Required by NativeEventEmitter.
  @ReactMethod fun addListener(eventName: String) {}

  @ReactMethod fun removeListeners(count: Double) {}

  override fun invalidate() {
    main.post {
      stopProgress()
      RemoteCommands.listener = null
      EngineEvents.advanceListener = null
      EngineEvents.refusedListener = null
      // Cleared first: release() calls closedListener, which must not report this as closed.
      val c = controller
      controller = null
      c?.release()
    }
    super.invalidate()
  }

  companion object {
    const val NAME = "SonarePlayer"
    private const val PROGRESS_INTERVAL_MS = 500L
    private const val EVENT_STATE = "SonarePlayer.state"
    private const val EVENT_PROGRESS = "SonarePlayer.progress"
    private const val EVENT_ERROR = "SonarePlayer.error"
    private const val EVENT_REMOTE = "SonarePlayer.remote"
    private const val EVENT_ADVANCE = "SonarePlayer.advance"
    private const val EVENT_REFUSED = "SonarePlayer.streamRefused"
    private const val EVENT_CLOSED = "SonarePlayer.closed"
  }
}
