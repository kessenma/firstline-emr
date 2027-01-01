package dev.flspike.litertbench

import android.app.Activity
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.widget.TextView
import com.google.ai.edge.litertlm.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicLong
import kotlin.concurrent.thread

const val TAG = "ODJBENCH"

/**
 * Throwaway: load MedGemma once, then run every job in jobs.json (one fresh conversation per job,
 * system + user + JSON schema), appending one JSON line per job to results-<tag>.jsonl.
 */
@OptIn(ExperimentalApi::class)
class BenchActivity : Activity() {
  private lateinit var tv: TextView
  private fun log(s: String) {
    Log.i(TAG, s)
    runOnUiThread { tv.append(s.take(200) + "\n") }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    tv = TextView(this); tv.textSize = 9f; setContentView(tv)
    val backendName = intent.getStringExtra("backend") ?: "gpu"
    val tag = intent.getStringExtra("tag") ?: "batch-$backendName"
    val jobsName = intent.getStringExtra("jobs") ?: "jobs.json"
    val maxNum = intent.getIntExtra("maxnum", 8192)
    val maxOut = intent.getIntExtra("maxout", 256)
    val limit = intent.getIntExtra("limit", 100000)
    thread(name = "bench") {
      val dir = getExternalFilesDir(null)!!
      val out = File(dir, "results-$tag.jsonl"); out.delete()
      val meta = JSONObject()
      meta.put("tag", tag); meta.put("backend", backendName); meta.put("litertlm_version", "0.21.0")
      meta.put("max_num_tokens", maxNum); meta.put("max_out", maxOut)
      try {
        val jobs = JSONArray(File(dir, jobsName).readText())
        ExperimentalFlags.enableBenchmark = true
        val backend: Backend = if (backendName == "gpu") Backend.GPU() else Backend.CPU()
        val cfg = EngineConfig(modelPath = File(dir, "model.litertlm").path, backend = backend,
          maxNumTokens = maxNum, cacheDir = cacheDir.path)
        log("init engine $backendName")
        val t0 = SystemClock.elapsedRealtime()
        val engine = Engine(cfg)
        engine.initialize()
        val initS = (SystemClock.elapsedRealtime() - t0) / 1000.0
        meta.put("init_wall_s", initS)
        log("INIT_WALL_S $initS")
        engine.use {
          for (i in 0 until minOf(jobs.length(), limit)) {
            val job = jobs.getJSONObject(i)
            val row = JSONObject()
            row.put("i", i); row.put("run", job.getString("run")); row.put("id", job.getString("id"))
            try { runJob(engine, job, maxOut, row) } catch (t: Throwable) {
              Log.e(TAG, "job failed", t); row.put("error", t.toString())
            }
            out.appendText(row.toString() + "\n")
            log("JOB $i ${job.getString("run")} ${job.getString("id")} ${row.optDouble("wall_s")}s ${row.optString("content").take(120).replace("\n", " ")}")
          }
        }
      } catch (t: Throwable) {
        Log.e(TAG, "FAILED", t)
        meta.put("error", t.toString() + "\n" + Log.getStackTraceString(t).take(4000))
      }
      meta.put("vmhwm_mb", readStatusKb("VmHWM") / 1024.0)
      File(dir, "meta-$tag.json").writeText(meta.toString(1))
      log("DONE $tag")
      SystemClock.sleep(1500)
      finishAndRemoveTask()
      android.os.Process.killProcess(android.os.Process.myPid())
    }
  }

  @OptIn(ExperimentalApi::class)
  private fun runJob(engine: Engine, job: JSONObject, maxOut: Int, row: JSONObject) {
    val cc = ConversationConfig(
      systemInstruction = Contents.of(job.getString("system")),
      samplerConfig = SamplerConfig(topK = 1, topP = 1.0, temperature = 0.0, seed = 0),
      maxOutputToken = maxOut,
      thinkingConfig = ThinkingConfig(enableThinking = false),
      enableResponseFormat = true,
    )
    val t0 = SystemClock.elapsedRealtime()
    engine.createConversation(cc).use { conv ->
      val sb = StringBuilder()
      val firstTok = AtomicLong(0)
      var finish: String? = null
      var err: Throwable? = null
      val latch = CountDownLatch(1)
      val rf = ResponseFormat.json(job.getJSONObject("schema").toString())
      val tSend = SystemClock.elapsedRealtime()
      conv.sendMessageStream(job.getString("user"), object : MessageCallback {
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
      if (err != null) throw err!!
      val answer = sb.toString()
      row.put("content", answer)
      row.put("wall_s", (t1 - t0) / 1000.0)
      row.put("gen_wall_s", (t1 - tSend) / 1000.0)
      row.put("ttft_wall_s", if (firstTok.get() > 0) (firstTok.get() - tSend) / 1000.0 else -1.0)
      row.put("finish_reason", finish)
      try {
        val info = conv.getBenchmarkInfo()
        row.put("prefill_tokens", info.lastPrefillTokenCount)
        row.put("decode_tokens", info.lastDecodeTokenCount)
        row.put("prefill_tps", info.lastPrefillTokensPerSecond)
        row.put("decode_tps", info.lastDecodeTokensPerSecond)
      } catch (t: Throwable) { row.put("benchmark_info_error", t.toString()) }
    }
  }
}

fun readStatusKb(key: String): Long {
  return try {
    File("/proc/self/status").readLines().firstOrNull { it.startsWith("$key:") }
      ?.split(Regex("\\s+"))?.get(1)?.toLong() ?: -1
  } catch (e: Exception) { -1 }
}
