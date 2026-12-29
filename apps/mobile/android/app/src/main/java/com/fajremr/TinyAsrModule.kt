package com.fajremr

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.HandlerThread
import android.os.Process
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.zip.GZIPInputStream
import kotlin.math.min
import kotlin.math.sqrt

/** JNI entry points (cpp/tinyasr_jni.c). `loaded` is false where the library is missing. */
object TinyAsrNative {
  val loaded: Boolean =
      try {
        System.loadLibrary("tinyasr_jni")
        true
      } catch (e: Throwable) {
        Log.w("NativeTinyAsr", "tinyasr library not available on this phone: ${e.message}")
        false
      }

  @JvmStatic external fun version(): Int
  @JvmStatic external fun lastError(): String
  @JvmStatic external fun pinBigCores(): Int
  @JvmStatic external fun load(asrPath: String, vadPath: String, threads: Int): Long
  @JvmStatic external fun free(models: Long)
  @JvmStatic external fun sessionNew(models: Long, lang: String): Long
  @JvmStatic external fun setContext(session: Long, description: String, score: Float)
  @JvmStatic external fun push(session: Long, pcm: FloatArray, n: Int): String?
  @JvmStatic external fun finish(session: Long): String?
  @JvmStatic external fun sessionFree(session: Long)
}

/**
 * Offline dictation with TinyASR: the same contract and events as the iPhone's
 * NativeSpeechRecognition (onPartialResult, onAudioLevel, onError, onSessionEnded), so the
 * dictation hooks don't know which engine heard them (docs/features/voice-tinyasr-plan.md D1-D4).
 *
 * The mic is read here (AudioRecord, 16 kHz mono float), every tinyasr call runs on one worker
 * thread pinned to the big cores, and nothing leaves the phone. Text shown = committed words +
 * the partial's open and tail words, sent at most every 100 ms. Silence ends the session after
 * 3 s (7 s before the first word). The model is freed 2 minutes after the last session.
 *
 * Development only: in a debug build, files/tinyasr-debug.wav (16 kHz mono 16-bit) is played
 * into the session instead of the mic, at real-time pace (emulators have no usable mic).
 */
class TinyAsrModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private val worker = HandlerThread("tinyasr", Process.THREAD_PRIORITY_URGENT_DISPLAY).apply { start() }
  private val handler = Handler(worker.looper)
  private val fileExecutor = Executors.newSingleThreadExecutor()

  // Worker-thread state
  private var pinnedCores = -1
  private var models = 0L
  private var modelKey: String? = null
  private var session = 0L
  private var listening = false
  private val committed = mutableListOf<JSONObject>()
  private var open: List<JSONObject> = emptyList()
  private var tail: List<JSONObject> = emptyList()
  private var shownText = ""
  private var sentText = ""
  private var startedAt = 0L
  private var lastChange = 0L
  private var heardWords = false
  @Volatile private var level = 0f
  private var idleGeneration = 0

  // Capture
  @Volatile private var capturing = false
  private var recorder: AudioRecord? = null
  private var captureThread: Thread? = null
  private var debugPcm: FloatArray? = null
  private var debugOffset = 0

  override fun getName(): String = NAME

  override fun invalidate() {
    handler.post {
      stopCapture()
      if (session != 0L) TinyAsrNative.sessionFree(session)
      session = 0L
      freeModels()
      worker.quitSafely()
    }
    fileExecutor.shutdown()
    super.invalidate()
  }

  // NativeEventEmitter on Android calls these.
  @ReactMethod fun addListener(eventName: String) {}
  @ReactMethod fun removeListeners(count: Double) {}

  private fun emit(name: String, body: WritableMap) {
    val ctx = reactApplicationContext
    if (!ctx.hasActiveReactInstance()) return
    ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name, body)
  }

  @ReactMethod
  fun isAvailable(promise: Promise) {
    promise.resolve(TinyAsrNative.loaded && TinyAsrNative.version() == TINYASR_VERSION)
  }

  /** The JS side asks for RECORD_AUDIO (PermissionsAndroid); this reports the answer. */
  @ReactMethod
  fun requestPermission(promise: Promise) {
    val granted = ContextCompat.checkSelfPermission(reactApplicationContext, Manifest.permission.RECORD_AUDIO) ==
        PackageManager.PERMISSION_GRANTED
    promise.resolve(if (granted) "authorized" else "mic_denied")
  }

  // ---- Model files ------------------------------------------------------------------------

  /** Checks the .gz against its pinned SHA-256, then unpacks it. A failed file is deleted. */
  @ReactMethod
  fun prepareModel(gzPath: String, sha256: String, outPath: String, promise: Promise) {
    fileExecutor.execute {
      val gz = File(gzPath)
      if (!gz.exists()) {
        promise.reject("NOT_FOUND", "The downloaded file is missing.")
        return@execute
      }
      val actual = sha256Of(gz)
      if (!actual.equals(sha256, ignoreCase = true)) {
        gz.delete()
        promise.reject("CHECKSUM_MISMATCH", "The download was damaged or changed (checksum mismatch). It was deleted.")
        return@execute
      }
      val out = File(outPath)
      val part = File("$outPath.part")
      try {
        part.delete()
        GZIPInputStream(FileInputStream(gz), 1 shl 16).use { input ->
          FileOutputStream(part).use { output -> input.copyTo(output, 1 shl 20) }
        }
        out.delete()
        if (!part.renameTo(out)) throw IllegalStateException("Could not move the model into place.")
        gz.delete()
        promise.resolve(out.absolutePath)
      } catch (e: Throwable) {
        part.delete()
        promise.reject("UNPACK_FAILED", "The model could not be unpacked (is the phone full?).", e)
      }
    }
  }

  @ReactMethod
  fun releaseModel(promise: Promise) {
    handler.post {
      if (!listening) freeModels()
      promise.resolve(null)
    }
  }

  private fun sha256Of(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    FileInputStream(file).use { input ->
      val buf = ByteArray(1 shl 20)
      while (true) {
        val n = input.read(buf)
        if (n <= 0) break
        digest.update(buf, 0, n)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  private fun freeModels() {
    if (models != 0L) {
      TinyAsrNative.free(models)
      models = 0L
      modelKey = null
    }
  }

  private fun loadModel(modelPath: String, vadPath: String): String? {
    val key = "$modelPath|$vadPath"
    if (models != 0L && key == modelKey) return null
    freeModels()
    if (pinnedCores < 0) pinnedCores = TinyAsrNative.pinBigCores()
    val threads = if (pinnedCores > 0) min(pinnedCores, 4) else 1
    val loadedModels = TinyAsrNative.load(modelPath, vadPath, threads)
    if (loadedModels == 0L) return TinyAsrNative.lastError().ifEmpty { "The speech model could not be loaded." }
    models = loadedModels
    modelKey = key
    return null
  }

  // ---- Session ----------------------------------------------------------------------------

  @ReactMethod
  fun startListening(options: ReadableMap, promise: Promise) {
    if (!TinyAsrNative.loaded) {
      promise.reject("UNAVAILABLE", "Offline speech recognition is not available on this phone.")
      return
    }
    val language = if (options.hasKey("language")) options.getString("language") ?: "en" else "en"
    val modelPath = if (options.hasKey("modelPath")) options.getString("modelPath") else null
    val vadPath = if (options.hasKey("vadPath")) options.getString("vadPath") else null
    val hotwords = mutableListOf<String>()
    if (options.hasKey("contextualStrings")) {
      val arr = options.getArray("contextualStrings")
      if (arr != null) for (i in 0 until arr.size()) arr.getString(i)?.let { hotwords.add(it) }
    }
    if (modelPath == null || vadPath == null) {
      promise.reject("NO_MODEL", "No speech model is downloaded for this language.")
      return
    }
    handler.post {
      if (listening) {
        promise.reject("ALREADY_LISTENING", "Dictation is already running.")
        return@post
      }
      loadModel(modelPath, vadPath)?.let {
        promise.reject("LOAD_FAILED", it)
        return@post
      }
      val newSession = TinyAsrNative.sessionNew(models, language)
      if (newSession == 0L) {
        promise.reject("SESSION_FAILED", TinyAsrNative.lastError().ifEmpty { "Could not start the recognizer." })
        return@post
      }
      if (hotwords.isNotEmpty()) TinyAsrNative.setContext(newSession, hotwords.joinToString(", "), CONTEXT_SCORE)
      session = newSession
      committed.clear()
      open = emptyList()
      tail = emptyList()
      shownText = ""
      sentText = ""
      heardWords = false
      level = 0f
      startedAt = SystemClock.elapsedRealtime()
      lastChange = startedAt
      idleGeneration++
      val audioError = startCapture()
      if (audioError != null) {
        TinyAsrNative.sessionFree(session)
        session = 0L
        promise.reject("START_FAILED", audioError)
        return@post
      }
      listening = true
      handler.postDelayed(ticker, TICK_MS)
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun stopListening(promise: Promise) {
    handler.post {
      if (!listening) promise.resolve(shownText) else promise.resolve(finish("stopped"))
    }
  }

  @ReactMethod
  fun cancelListening(promise: Promise) {
    handler.post {
      if (listening) {
        stopCapture()
        handler.removeCallbacks(ticker)
        if (session != 0L) TinyAsrNative.sessionFree(session)
        session = 0L
        listening = false
        emit("onSessionEnded", Arguments.createMap().apply { putString("reason", "cancelled") })
        scheduleIdleFree()
      }
      committed.clear()
      open = emptyList()
      tail = emptyList()
      shownText = ""
      promise.resolve(null)
    }
  }

  /** Worker thread: ends the session, sends the final text, then onSessionEnded. */
  private fun finish(reason: String): String {
    stopCapture()
    handler.removeCallbacks(ticker)
    if (session != 0L) {
      applyEvents(TinyAsrNative.finish(session))
      // The partial's "..." for an unfinished thought is display only: the transcript is the words.
      open = emptyList()
      tail = emptyList()
      shownText = assembleText()
      TinyAsrNative.sessionFree(session)
      session = 0L
    }
    listening = false
    val text = shownText
    emit("onPartialResult", Arguments.createMap().apply {
      putString("text", text)
      putBoolean("isFinal", true)
    })
    emit("onSessionEnded", Arguments.createMap().apply { putString("reason", reason) })
    scheduleIdleFree()
    return text
  }

  private fun scheduleIdleFree() {
    val generation = ++idleGeneration
    handler.postDelayed({ if (!listening && idleGeneration == generation) freeModels() }, IDLE_FREE_MS)
  }

  private fun pushSamples(pcm: FloatArray, n: Int) {
    if (!listening || session == 0L || n <= 0) return
    applyEvents(TinyAsrNative.push(session, pcm, n))
  }

  // ---- Transcript -------------------------------------------------------------------------

  private fun words(array: JSONArray?): List<JSONObject> {
    if (array == null) return emptyList()
    val out = ArrayList<JSONObject>(array.length())
    for (i in 0 until array.length()) array.optJSONObject(i)?.let { out.add(it) }
    return out
  }

  private fun applyEvents(json: String?) {
    if (json.isNullOrEmpty()) return
    val events = try { JSONArray(json) } catch (e: Exception) { return }
    for (i in 0 until events.length()) {
      val event = events.optJSONObject(i) ?: continue
      when (event.optString("type")) {
        "commit" -> {
          committed.addAll(words(event.optJSONArray("words")))
          open = emptyList()
          tail = emptyList()
        }
        "replace" -> {
          committed.clear()
          committed.addAll(words(event.optJSONArray("words")))
          open = emptyList()
          tail = emptyList()
        }
        "partial" -> {
          open = words(event.optJSONArray("open"))
          tail = words(event.optJSONArray("tail"))
        }
      }
    }
    val text = assembleText()
    if (text != shownText) {
      shownText = text
      lastChange = SystemClock.elapsedRealtime()
      if (text.isNotEmpty()) heardWords = true
    }
  }

  private fun assembleText(): String {
    val out = StringBuilder()
    for (list in listOf(committed, open, tail)) {
      for (word in list) {
        val t = word.optString("text")
        if (t.isEmpty()) continue
        if (out.isNotEmpty() && !word.optBoolean("join", false)) out.append(' ')
        out.append(t)
      }
    }
    return out.toString().trim()
  }

  // ---- Ticker (partials, level, silence) --------------------------------------------------

  private val ticker = object : Runnable {
    override fun run() {
      if (!listening) return
      debugPcm?.let { feedDebugChunk(it) }
      if (!listening) return
      if (shownText != sentText) {
        sentText = shownText
        emit("onPartialResult", Arguments.createMap().apply {
          putString("text", shownText)
          putBoolean("isFinal", false)
        })
      }
      emit("onAudioLevel", Arguments.createMap().apply { putDouble("level", level.toDouble()) })
      val quiet = SystemClock.elapsedRealtime() - lastChange
      if ((heardWords && quiet >= SILENCE_MS) || (!heardWords && quiet >= NO_SPEECH_MS)) {
        finish("silence")
        return
      }
      handler.postDelayed(this, TICK_MS)
    }
  }

  private fun updateLevel(pcm: FloatArray, n: Int) {
    if (n <= 0) return
    var sum = 0f
    for (i in 0 until n) sum += pcm[i] * pcm[i]
    val normalized = min(sqrt(sum / n) * 5f, 1f)
    level = level * 0.7f + normalized * 0.3f
  }

  // ---- Audio ------------------------------------------------------------------------------

  /** Worker thread. Returns an error sentence, or null when capture started. */
  private fun startCapture(): String? {
    if (BuildConfig.DEBUG && startDebugFeed()) return null
    if (ContextCompat.checkSelfPermission(reactApplicationContext, Manifest.permission.RECORD_AUDIO) !=
        PackageManager.PERMISSION_GRANTED) {
      return "Microphone access denied. Enable it in Settings."
    }
    val minBytes = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_FLOAT)
    if (minBytes <= 0) return "The microphone does not support 16 kHz recording."
    val record = try {
      AudioRecord(
          MediaRecorder.AudioSource.VOICE_RECOGNITION,
          SAMPLE_RATE,
          AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_FLOAT,
          maxOf(minBytes, CHUNK * 4 * 4))
    } catch (e: Throwable) {
      return "The microphone could not be opened: ${e.message}"
    }
    if (record.state != AudioRecord.STATE_INITIALIZED) {
      record.release()
      return "The microphone could not be opened."
    }
    try {
      record.startRecording()
    } catch (e: Throwable) {
      record.release()
      return "The microphone could not be started: ${e.message}"
    }
    if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
      record.release()
      return "The microphone is in use by another app."
    }
    recorder = record
    capturing = true
    captureThread = Thread({
      Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
      while (capturing) {
        val buf = FloatArray(CHUNK)
        val n = record.read(buf, 0, CHUNK, AudioRecord.READ_BLOCKING)
        if (n < 0) {
          // The mic was taken (call, other app) or failed: end, keep what was heard.
          handler.post {
            if (listening) {
              emit("onError", Arguments.createMap().apply {
                putString("code", "MIC_LOST")
                putString("message", "The microphone stopped (code $n).")
              })
              finish("error")
            }
          }
          break
        }
        if (n > 0) handler.post {
          updateLevel(buf, n)
          pushSamples(buf, n)
        }
      }
    }, "tinyasr-mic").apply { start() }
    return null
  }

  private fun stopCapture() {
    debugPcm = null
    capturing = false
    recorder?.let {
      try { it.stop() } catch (_: Throwable) {}
      it.release()
    }
    recorder = null
    captureThread = null
  }

  // ---- Development feed (debug builds only) -----------------------------------------------

  private fun startDebugFeed(): Boolean {
    val file = File(reactApplicationContext.filesDir, "tinyasr-debug.wav")
    if (!file.exists() || file.length() < 44) return false
    val b = file.readBytes()
    var i = 12
    while (i + 8 <= b.size) {
      val size = (b[i + 4].toInt() and 0xff) or ((b[i + 5].toInt() and 0xff) shl 8) or
          ((b[i + 6].toInt() and 0xff) shl 16) or ((b[i + 7].toInt() and 0xff) shl 24)
      if (b[i] == 'd'.code.toByte() && b[i + 1] == 'a'.code.toByte() && b[i + 2] == 't'.code.toByte() &&
          b[i + 3] == 'a'.code.toByte()) {
        val samples = min(size, b.size - i - 8) / 2
        val pcm = FloatArray(samples)
        for (k in 0 until samples) {
          val lo = b[i + 8 + 2 * k].toInt() and 0xff
          val hi = b[i + 9 + 2 * k].toInt()
          pcm[k] = ((hi shl 8) or lo).toShort() / 32768f
        }
        debugPcm = pcm
        debugOffset = 0
        Log.i(NAME, "DEBUG: feeding ${file.name} ($samples samples) instead of the mic")
        return true
      }
      i += 8 + size + (size and 1)
    }
    return false
  }

  private fun feedDebugChunk(pcm: FloatArray) {
    if (debugOffset < pcm.size) {
      val count = min(CHUNK, pcm.size - debugOffset)
      val chunk = pcm.copyOfRange(debugOffset, debugOffset + count)
      debugOffset += count
      updateLevel(chunk, count)
      pushSamples(chunk, count)
    } else {
      level *= 0.7f
      pushSamples(FloatArray(CHUNK), CHUNK)
    }
  }

  companion object {
    const val NAME = "NativeTinyAsr"
    private const val TINYASR_VERSION = 10
    private const val SAMPLE_RATE = 16000
    private const val CHUNK = 1600 // 100 ms
    private const val TICK_MS = 100L
    private const val SILENCE_MS = 3000L
    private const val NO_SPEECH_MS = 7000L
    private const val IDLE_FREE_MS = 120_000L
    private const val CONTEXT_SCORE = 3.0f
  }
}

class TinyAsrPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == TinyAsrModule.NAME) TinyAsrModule(reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
        TinyAsrModule.NAME to
            ReactModuleInfo(
                TinyAsrModule.NAME,
                TinyAsrModule::class.java.name,
                false, // canOverrideExistingModule
                false, // needsEagerInit
                false, // isCxxModule
                false, // isTurboModule
            ),
    )
  }
}
