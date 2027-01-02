package com.fajremr

// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// On-phone language models through Google's LiteRT-LM (JS: src/native/NativeOnDeviceLlm.ts,
// src/services/onDeviceLlm/). Generic on purpose: load one .litertlm file, run one job in a fresh
// conversation with a JSON schema the runtime enforces, unload. Today it carries the note model
// (Gemma 4 E2B, the dictation's Smart tab); MedGemma can call the same module later.
// Also: the phone's memory before a load, a streamed SHA-256 of a downloaded model, and in debug
// builds only, a test transcript read from a file (for emulator and test-phone checks).
// Started from the MedGemma spike's MgSpikeModule (branch docs/medgemma-on-device). iOS twin:
// ios/OnDeviceLlm/OnDeviceLlm.swift.

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.Debug
import android.os.SystemClock
import android.util.Log
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

class OnDeviceLlmModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  // One thread for the engine (load, run and unload never overlap), one for hashing.
  private val worker = Executors.newSingleThreadExecutor()
  private val io = Executors.newSingleThreadExecutor()
  @Volatile private var engine: Any? = null
  @Volatile private var loadedPath: String? = null

  override fun getName(): String = NAME

  override fun getConstants(): Map<String, Any> =
      mapOf(
          // LiteRT-LM needs Android 8.0 (API 26); the app itself still installs from API 24.
          "supported" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O),
          "debugBuild" to BuildConfig.DEBUG,
          "isEmulator" to isEmulator(),
      )

  /** Total and available memory (ActivityManager), the low-memory flag and the app's own PSS. */
  @ReactMethod
  fun memory(promise: Promise) {
    try {
      val am = reactApplicationContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val info = ActivityManager.MemoryInfo()
      am.getMemoryInfo(info)
      val mine = Debug.MemoryInfo()
      Debug.getMemoryInfo(mine)
      val out = Arguments.createMap()
      out.putDouble("totalBytes", info.totalMem.toDouble())
      out.putDouble("availableBytes", info.availMem.toDouble())
      out.putBoolean("lowMemory", info.lowMemory)
      out.putDouble("appBytes", mine.totalPss.toDouble() * 1024.0)
      promise.resolve(out)
    } catch (e: Exception) {
      promise.reject("E_MEMORY", e.message, e)
    }
  }

  /**
   * Opens the model (options: backend "auto" | "gpu" | "cpu", maxNumTokens). "auto" tries the GPU
   * and falls back to the CPU; emulators go straight to the CPU. Resolves {initMs, backend}.
   * The first GPU load on a phone writes LiteRT-LM's compiled cache into the app's cache folder.
   */
  @ReactMethod
  fun load(modelPath: String, options: ReadableMap, promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      promise.reject("E_UNSUPPORTED", "Needs Android 8.0 or newer")
      return
    }
    worker.execute {
      try {
        if (engine != null && loadedPath == modelPath) {
          val out = Arguments.createMap()
          out.putDouble("initMs", 0.0)
          out.putString("backend", "already_loaded")
          promise.resolve(out)
          return@execute
        }
        closeEngine()
        if (!File(modelPath).isFile) {
          promise.reject("E_NO_FILE", "The model file is not on the phone")
          return@execute
        }
        val wanted = if (options.hasKey("backend")) options.getString("backend") ?: "auto" else "auto"
        val maxTokens = if (options.hasKey("maxNumTokens")) options.getInt("maxNumTokens") else 4096
        val order =
            when {
              wanted == "cpu" || isEmulator() -> listOf("cpu")
              wanted == "gpu" -> listOf("gpu")
              else -> listOf("gpu", "cpu")
            }
        var lastError: Throwable? = null
        for (backend in order) {
          val t0 = SystemClock.elapsedRealtime()
          try {
            engine = LiteRtLm.open(modelPath, backend, maxTokens, reactApplicationContext.cacheDir.path)
            loadedPath = modelPath
            val out = Arguments.createMap()
            out.putDouble("initMs", (SystemClock.elapsedRealtime() - t0).toDouble())
            out.putString("backend", backend)
            promise.resolve(out)
            return@execute
          } catch (t: Throwable) {
            Log.w(TAG, "load on $backend failed: $t")
            lastError = t
          }
        }
        promise.reject("E_LOAD", lastError?.toString() ?: "load failed", lastError)
      } catch (t: Throwable) {
        Log.e(TAG, "load failed", t)
        promise.reject("E_LOAD", t.toString(), t)
      }
    }
  }

  /**
   * One job in a fresh conversation: an optional system message, one user message and a JSON
   * schema the runtime enforces; greedy, thinking off. Resolves {text, totalMs, firstTokenMs,
   * prefillTokens, decodeTokens, decodeTokensPerSecond}.
   */
  @ReactMethod
  fun run(system: String, user: String, schemaJson: String, maxOutputTokens: Int, promise: Promise) {
    worker.execute {
      val e = engine
      if (e == null) {
        promise.reject("E_NOT_LOADED", "No model is loaded")
        return@execute
      }
      try {
        promise.resolve(LiteRtLm.run(e, system, user, schemaJson, maxOutputTokens))
      } catch (t: Throwable) {
        Log.e(TAG, "run failed", t)
        promise.reject("E_RUN", t.toString(), t)
      }
    }
  }

  @ReactMethod
  fun unload(promise: Promise) {
    worker.execute {
      closeEngine()
      promise.resolve(true)
    }
  }

  /** The file the engine holds open now, or null. */
  @ReactMethod
  fun loadedModel(promise: Promise) {
    promise.resolve(loadedPath)
  }

  /** SHA-256 of a file, streamed (a 2.5 GB model never sits in memory). */
  @ReactMethod
  fun sha256File(path: String, promise: Promise) {
    io.execute {
      try {
        val md = MessageDigest.getInstance("SHA-256")
        val buf = ByteArray(1 shl 20)
        FileInputStream(File(path)).use { input ->
          while (true) {
            val n = input.read(buf)
            if (n < 0) break
            md.update(buf, 0, n)
          }
        }
        promise.resolve(md.digest().joinToString("") { "%02x".format(it) })
      } catch (e: Exception) {
        promise.reject("E_HASH", e.message, e)
      }
    }
  }

  /**
   * Debug builds only: the text of files/note-model-debug.txt, for feeding a known transcript to
   * the Smart tab on an emulator or test phone. Release builds always resolve null.
   */
  @ReactMethod
  fun debugTranscript(promise: Promise) {
    if (!BuildConfig.DEBUG) {
      promise.resolve(null)
      return
    }
    try {
      val f = File(reactApplicationContext.filesDir, "note-model-debug.txt")
      promise.resolve(if (f.isFile) f.readText(Charsets.UTF_8) else null)
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }

  private fun closeEngine() {
    val e = engine
    engine = null
    loadedPath = null
    if (e != null) {
      try {
        LiteRtLm.close(e)
      } catch (t: Throwable) {
        Log.w(TAG, "close failed: $t")
      }
    }
  }

  override fun invalidate() {
    worker.execute { closeEngine() }
    super.invalidate()
  }

  companion object {
    const val NAME = "OnDeviceLlm"
    const val TAG = "OnDeviceLlm"

    fun isEmulator(): Boolean =
        Build.FINGERPRINT.startsWith("generic") ||
            Build.FINGERPRINT.contains("emulator") ||
            Build.HARDWARE.contains("ranchu") ||
            Build.HARDWARE.contains("goldfish") ||
            Build.PRODUCT.contains("sdk")
  }
}

/**
 * The calls into LiteRT-LM, kept in their own object so the module class never touches the
 * library's classes on Android 7 (API 24-25), where the app installs but LiteRT-LM can't run.
 */
@OptIn(com.google.ai.edge.litertlm.ExperimentalApi::class)
private object LiteRtLm {
  fun open(path: String, backend: String, maxTokens: Int, cacheDir: String): Any {
    com.google.ai.edge.litertlm.ExperimentalFlags.enableBenchmark = true
    val be: com.google.ai.edge.litertlm.Backend =
        if (backend == "gpu") com.google.ai.edge.litertlm.Backend.GPU()
        else com.google.ai.edge.litertlm.Backend.CPU()
    val cfg =
        com.google.ai.edge.litertlm.EngineConfig(
            modelPath = path,
            backend = be,
            maxNumTokens = maxTokens,
            cacheDir = cacheDir,
        )
    val e = com.google.ai.edge.litertlm.Engine(cfg)
    try {
      e.initialize()
    } catch (t: Throwable) {
      try {
        e.close()
      } catch (_: Throwable) {}
      throw t
    }
    return e
  }

  fun close(engine: Any) {
    (engine as com.google.ai.edge.litertlm.Engine).close()
  }

  fun run(engine: Any, system: String, user: String, schemaJson: String, maxOut: Int): com.facebook.react.bridge.WritableMap {
    val e = engine as com.google.ai.edge.litertlm.Engine
    val noThinking = com.google.ai.edge.litertlm.ThinkingConfig(enableThinking = false)
    val cc =
        com.google.ai.edge.litertlm.ConversationConfig(
            systemInstruction = if (system.isBlank()) null else com.google.ai.edge.litertlm.Contents.of(system),
            samplerConfig = com.google.ai.edge.litertlm.SamplerConfig(topK = 1, topP = 1.0, temperature = 0.0, seed = 0),
            maxOutputToken = maxOut,
            thinkingConfig = noThinking,
            enableResponseFormat = true,
        )
    val t0 = SystemClock.elapsedRealtime()
    e.createConversation(cc).use { conv ->
      val sb = StringBuilder()
      val firstTok = AtomicLong(0)
      var err: Throwable? = null
      val latch = CountDownLatch(1)
      val rf = com.google.ai.edge.litertlm.ResponseFormat.json(schemaJson)
      conv.sendMessageStream(
          user,
          object : com.google.ai.edge.litertlm.MessageCallback {
            override fun onMessage(message: com.google.ai.edge.litertlm.Message) {
              if (message.finishReason != null) return
              val txt = message.toString()
              if (txt.isNotEmpty()) {
                if (firstTok.get() == 0L) firstTok.set(SystemClock.elapsedRealtime())
                sb.append(txt)
              }
            }

            override fun onDone() {
              latch.countDown()
            }

            override fun onError(throwable: Throwable) {
              err = throwable
              latch.countDown()
            }
          },
          emptyMap(), null, null, null, maxOut, noThinking, rf)
      latch.await()
      val t1 = SystemClock.elapsedRealtime()
      err?.let { throw it }
      val out = Arguments.createMap()
      out.putString("text", sb.toString())
      out.putDouble("totalMs", (t1 - t0).toDouble())
      out.putDouble("firstTokenMs", if (firstTok.get() > 0) (firstTok.get() - t0).toDouble() else -1.0)
      try {
        val info = conv.getBenchmarkInfo()
        out.putInt("prefillTokens", info.lastPrefillTokenCount)
        out.putInt("decodeTokens", info.lastDecodeTokenCount)
        out.putDouble("decodeTokensPerSecond", info.lastDecodeTokensPerSecond)
      } catch (_: Throwable) {}
      return out
    }
  }
}

class OnDeviceLlmPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == OnDeviceLlmModule.NAME) OnDeviceLlmModule(reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
        OnDeviceLlmModule.NAME to
            ReactModuleInfo(OnDeviceLlmModule.NAME, OnDeviceLlmModule::class.java.name, false, false, false, false),
    )
  }
}
