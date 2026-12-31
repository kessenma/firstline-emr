package com.fajremr

import android.app.ActivityManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Debug
import android.os.PowerManager
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * What MedGemma on the phone needs from the system that llama.rn doesn't give
 * (docs/features/medgemma/on-device-d1.md; JS: src/services/medgemmaOnDevice/deviceBridge.ts):
 * the phone's memory (ActivityManager) before each load, the app's own memory and the thermal
 * status while it runs, where the model is kept, and a streamed sha-256 of a 5.6 GB file, also
 * while it is copied in from Files, so it is read once. The iOS twin is MedGemmaDevice.swift.
 */
class MedGemmaDeviceModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private val io = Executors.newSingleThreadExecutor()

  override fun getName(): String = NAME

  override fun getConstants(): Map<String, Any> =
      mapOf(
          // Debug builds, or a release built with -PfirstlineMedGemmaOnDevice=true (internal test
          // APKs). Never on in a store build.
          "betaEnabled" to (BuildConfig.DEBUG || BuildConfig.MEDGEMMA_ON_DEVICE),
          "isSimulator" to false,
      )

  /** The model folder: the app's own external files folder (private to the app), else its files folder. */
  @ReactMethod
  fun modelDir(promise: Promise) {
    try {
      val base = reactApplicationContext.getExternalFilesDir(null) ?: reactApplicationContext.filesDir
      val dir = File(base, "medgemma")
      if (!dir.exists()) dir.mkdirs()
      promise.resolve(dir.absolutePath)
    } catch (e: Exception) {
      promise.reject("E_DIR", e.message, e)
    }
  }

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
      out.putDouble("thresholdBytes", info.threshold.toDouble())
      // The app's proportional set size (heap, mapped model pages it touched, native buffers).
      out.putDouble("appBytes", mine.totalPss.toDouble() * 1024.0)
      out.putString("source", "activity_manager")
      promise.resolve(out)
    } catch (e: Exception) {
      promise.reject("E_MEMORY", e.message, e)
    }
  }

  /** "none" | "light" | "moderate" | "severe" | "critical" | "emergency" | "shutdown" | "unknown". */
  @ReactMethod
  fun thermal(promise: Promise) {
    val pm = reactApplicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
    val s =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          when (pm.currentThermalStatus) {
            PowerManager.THERMAL_STATUS_NONE -> "none"
            PowerManager.THERMAL_STATUS_LIGHT -> "light"
            PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
            PowerManager.THERMAL_STATUS_SEVERE -> "severe"
            PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
            PowerManager.THERMAL_STATUS_EMERGENCY -> "emergency"
            PowerManager.THERMAL_STATUS_SHUTDOWN -> "shutdown"
            else -> "unknown"
          }
        } else "unknown"
    promise.resolve(s)
  }

  /** sha-256 of a file on disk, streamed. */
  @ReactMethod
  fun hashFile(path: String, promise: Promise) {
    io.execute {
      try {
        FileInputStream(File(path)).use { input -> promise.resolve(digest(input, null)) }
      } catch (e: Exception) {
        promise.reject("E_HASH", e.message, e)
      }
    }
  }

  /**
   * Copies a picked file (content:// or file://) to `destPath`, hashing it on the way. A partial
   * copy is deleted on failure. JS compares the sha-256 and deletes a file that isn't approved.
   */
  @ReactMethod
  fun importFile(sourceUri: String, destPath: String, promise: Promise) {
    io.execute {
      val dest = File(destPath)
      val part = File(destPath + ".part")
      try {
        dest.parentFile?.mkdirs()
        val uri = Uri.parse(sourceUri)
        val input: InputStream =
            if (uri.scheme == "content") {
              reactApplicationContext.contentResolver.openInputStream(uri)
                  ?: throw IllegalStateException("The file could not be opened")
            } else {
              FileInputStream(File(uri.path ?: sourceUri))
            }
        val result = input.use { digest(it, part) }
        if (dest.exists()) dest.delete()
        if (!part.renameTo(dest)) throw IllegalStateException("The copy could not be moved into place")
        promise.resolve(result)
      } catch (e: Exception) {
        part.delete()
        promise.reject("E_IMPORT", e.message, e)
      }
    }
  }

  /** iOS keeps the model out of iCloud backups; Android backups are off (allowBackup="false"). */
  @ReactMethod
  fun excludeFromBackup(path: String, promise: Promise) {
    promise.resolve(true)
  }

  private fun digest(input: InputStream, copyTo: File?): com.facebook.react.bridge.WritableMap {
    val started = System.nanoTime()
    val md = MessageDigest.getInstance("SHA-256")
    val buf = ByteArray(4 * 1024 * 1024)
    var total = 0L
    val out = copyTo?.outputStream()
    try {
      while (true) {
        val n = input.read(buf)
        if (n < 0) break
        md.update(buf, 0, n)
        out?.write(buf, 0, n)
        total += n
      }
      out?.flush()
    } finally {
      out?.close()
    }
    val hex = md.digest().joinToString("") { "%02x".format(it) }
    val map = Arguments.createMap()
    map.putString("sha256", hex)
    map.putDouble("bytes", total.toDouble())
    map.putDouble("ms", (System.nanoTime() - started) / 1_000_000.0)
    return map
  }

  override fun invalidate() {
    io.shutdown()
    super.invalidate()
  }

  companion object {
    const val NAME = "MedGemmaDevice"
  }
}

class MedGemmaDevicePackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == MedGemmaDeviceModule.NAME) MedGemmaDeviceModule(reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
        MedGemmaDeviceModule.NAME to
            ReactModuleInfo(
                MedGemmaDeviceModule.NAME,
                MedGemmaDeviceModule::class.java.name,
                false, // canOverrideExistingModule
                false, // needsEagerInit
                false, // isCxxModule
                false, // isTurboModule
            ),
    )
  }
}
