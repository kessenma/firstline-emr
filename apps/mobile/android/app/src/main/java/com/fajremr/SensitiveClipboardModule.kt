package com.fajremr

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/**
 * Copies of codes, links and secrets (JS: src/services/sensitiveClipboard.ts). The clip is
 * marked sensitive, so Android 13 and later show dots instead of the text in the clipboard
 * preview, and carries the copy's id, so a later clear removes it only while the clipboard
 * still holds that same copy (the clip description is read, never the text).
 */
class SensitiveClipboardModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  private fun manager(): ClipboardManager? =
      reactApplicationContext.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager

  @ReactMethod
  fun copy(text: String, copyId: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        val clipboard = manager()
        if (clipboard == null) {
          promise.resolve(false)
        } else {
          val clip = ClipData.newPlainText("", text)
          val extras = PersistableBundle()
          extras.putBoolean(sensitiveExtra(), true)
          extras.putString(COPY_ID_EXTRA, copyId)
          clip.description.extras = extras
          clipboard.setPrimaryClip(clip)
          promise.resolve(true)
        }
      } catch (e: Exception) {
        promise.reject(ERROR_CODE, "The clipboard could not be written", e)
      }
    }
  }

  @ReactMethod
  fun clearIfStill(copyId: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        val clipboard = manager()
        // Null while the app is not in front: then nothing is cleared.
        val description = clipboard?.primaryClipDescription
        if (clipboard == null || description?.extras?.getString(COPY_ID_EXTRA) != copyId) {
          promise.resolve(false)
        } else {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            clipboard.clearPrimaryClip()
          } else {
            clipboard.setPrimaryClip(ClipData.newPlainText("", ""))
          }
          promise.resolve(true)
        }
      } catch (e: Exception) {
        promise.reject(ERROR_CODE, "The clipboard could not be cleared", e)
      }
    }
  }

  companion object {
    const val NAME = "SensitiveClipboard"
    private const val ERROR_CODE = "E_SENSITIVE_CLIPBOARD"
    private const val COPY_ID_EXTRA = "care.firstline.copyId"

    /** ClipDescription.EXTRA_IS_SENSITIVE on Android 13 and later; the same key before. */
    private fun sensitiveExtra(): String =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          ClipDescription.EXTRA_IS_SENSITIVE
        } else {
          "android.content.extra.IS_SENSITIVE"
        }
  }
}

class SensitiveClipboardPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == SensitiveClipboardModule.NAME) SensitiveClipboardModule(reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
        SensitiveClipboardModule.NAME to
            ReactModuleInfo(
                SensitiveClipboardModule.NAME,
                SensitiveClipboardModule::class.java.name,
                false, // canOverrideExistingModule
                false, // needsEagerInit
                false, // isCxxModule
                false, // isTurboModule
            ),
    )
  }
}
