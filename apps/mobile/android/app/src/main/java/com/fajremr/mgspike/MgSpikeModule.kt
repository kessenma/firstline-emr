package com.fajremr.mgspike

// SPIKE ONLY (branch docs/medgemma-on-device, never shipped): a thin React Native module over
// LiteRT-LM's Kotlin API, to measure MedGemma 2 E4B inside the Firstline app.
// See spikes/medgemma-on-device/README.md.

import android.os.SystemClock
import android.util.Log
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.ExperimentalApi
import com.google.ai.edge.litertlm.ExperimentalFlags
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import com.google.ai.edge.litertlm.ResponseFormat
import com.google.ai.edge.litertlm.SamplerConfig
import com.google.ai.edge.litertlm.ThinkingConfig
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

@OptIn(ExperimentalApi::class)
class MgSpikeModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  private val worker = Executors.newSingleThreadExecutor()
  @Volatile private var engine: Engine? = null

  override fun getName(): String = NAME

  @ReactMethod
  fun filesDir(promise: Promise) {
    promise.resolve(reactApplicationContext.getExternalFilesDir(null)?.path)
  }

  /** Loads the model once. Resolves {initMs}. */
  @ReactMethod
  fun load(modelPath: String, backendName: String, maxNumTokens: Int, promise: Promise) {
    worker.execute {
      try {
        engine?.close()
        ExperimentalFlags.enableBenchmark = true
        val backend: Backend = if (backendName == "gpu") Backend.GPU() else Backend.CPU()
        val cfg = EngineConfig(
          modelPath = modelPath, backend = backend, maxNumTokens = maxNumTokens,
          cacheDir = reactApplicationContext.cacheDir.path,
        )
        val t0 = SystemClock.elapsedRealtime()
        val e = Engine(cfg)
        e.initialize()
        engine = e
        val out = Arguments.createMap()
        out.putDouble("initMs", (SystemClock.elapsedRealtime() - t0).toDouble())
        promise.resolve(out)
      } catch (t: Throwable) {
        Log.e(TAG, "load failed", t)
        promise.reject("load_failed", t.toString(), t)
      }
    }
  }

  /** One job in a fresh conversation: system + user + JSON schema, greedy, thinking off. */
  @ReactMethod
  fun run(system: String, user: String, schemaJson: String, maxOut: Int, promise: Promise) {
    worker.execute {
      val e = engine
      if (e == null) { promise.reject("not_loaded", "load first"); return@execute }
      try {
        val cc = ConversationConfig(
          systemInstruction = Contents.of(system),
          samplerConfig = SamplerConfig(topK = 1, topP = 1.0, temperature = 0.0, seed = 0),
          maxOutputToken = maxOut,
          thinkingConfig = ThinkingConfig(enableThinking = false),
          enableResponseFormat = true,
        )
        val t0 = SystemClock.elapsedRealtime()
        e.createConversation(cc).use { conv ->
          val sb = StringBuilder()
          val firstTok = AtomicLong(0)
          var finish: String? = null
          var err: Throwable? = null
          val latch = CountDownLatch(1)
          val rf = ResponseFormat.json(schemaJson)
          val tSend = SystemClock.elapsedRealtime()
          conv.sendMessageStream(user, object : MessageCallback {
            override fun onMessage(message: Message) {
              if (message.finishReason != null) { finish = message.finishReason; return }
              val txt = message.toString()
              if (txt.isNotEmpty()) {
                if (firstTok.get() == 0L) firstTok.set(SystemClock.elapsedRealtime())
                sb.append(txt)
              }
            }
            override fun onDone() { latch.countDown() }
            override fun onError(throwable: Throwable) { err = throwable; latch.countDown() }
          }, emptyMap(), null, null, null, maxOut, ThinkingConfig(enableThinking = false), rf)
          latch.await()
          val t1 = SystemClock.elapsedRealtime()
          err?.let { throw it }
          val out = Arguments.createMap()
          out.putString("text", sb.toString())
          out.putDouble("nativeMs", (t1 - t0).toDouble())
          out.putDouble("ttftMs", if (firstTok.get() > 0) (firstTok.get() - tSend).toDouble() else -1.0)
          out.putString("finishReason", finish)
          try {
            val info = conv.getBenchmarkInfo()
            out.putInt("prefillTokens", info.lastPrefillTokenCount)
            out.putInt("decodeTokens", info.lastDecodeTokenCount)
            out.putDouble("prefillTps", info.lastPrefillTokensPerSecond)
            out.putDouble("decodeTps", info.lastDecodeTokensPerSecond)
          } catch (t: Throwable) { out.putString("benchmarkError", t.toString()) }
          promise.resolve(out)
        }
      } catch (t: Throwable) {
        Log.e(TAG, "run failed", t)
        promise.reject("run_failed", t.toString(), t)
      }
    }
  }

  /** VmRSS / VmHWM of this process in MB (CPU side only; GPU memory shows in dumpsys meminfo). */
  @ReactMethod
  fun memory(promise: Promise) {
    val out = Arguments.createMap()
    try {
      File("/proc/self/status").readLines().forEach { line ->
        val parts = line.split(Regex("\\s+"))
        if (line.startsWith("VmRSS:")) out.putDouble("rssMb", parts[1].toDouble() / 1024)
        if (line.startsWith("VmHWM:")) out.putDouble("hwmMb", parts[1].toDouble() / 1024)
      }
    } catch (_: Throwable) {}
    promise.resolve(out)
  }

  @ReactMethod
  fun unload(promise: Promise) {
    worker.execute {
      try { engine?.close() } catch (_: Throwable) {}
      engine = null
      promise.resolve(true)
    }
  }

  /** Ends the process so the next run starts cold (as the bench app did). */
  @ReactMethod
  fun exit() {
    reactApplicationContext.currentActivity?.finishAndRemoveTask()
    android.os.Process.killProcess(android.os.Process.myPid())
  }

  companion object {
    const val NAME = "MgSpike"
    const val TAG = "MGSPIKE"
  }
}

class MgSpikePackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    if (name == MgSpikeModule.NAME) MgSpikeModule(reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
      MgSpikeModule.NAME to ReactModuleInfo(
        MgSpikeModule.NAME, MgSpikeModule::class.java.name, false, false, false, false,
      ),
    )
  }
}
