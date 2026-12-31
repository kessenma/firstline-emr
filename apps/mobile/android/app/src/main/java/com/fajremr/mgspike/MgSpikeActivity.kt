package com.fajremr.mgspike

// SPIKE ONLY (branch docs/medgemma-on-device): opens the JS screen "MgSpike" instead of the app,
// so the measurement needs no sign-in. Stays in front over the lock screen (see the
// litert-lm-android-bench notes: a frozen or dozing app runs 5x slower).

import android.os.Bundle
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MgSpikeActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
    setShowWhenLocked(true)
    setTurnScreenOn(true)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }

  override fun getMainComponentName(): String = "MgSpike"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    object : DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled) {
      override fun getLaunchOptions(): Bundle {
        val b = Bundle()
        b.putString("config", intent.getStringExtra("config") ?: "mgspike-config.json")
        return b
      }
    }
}
