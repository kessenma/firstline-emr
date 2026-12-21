package com.fajremr

import android.os.Build
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory

class MainActivity : ReactActivity() {

  /**
   * Android re-creates this activity after a configuration change it does not handle itself
   * (see android:configChanges in the manifest), with "Don't keep activities", and when it
   * brings the app back after ending its process in the background. It then tries to restore
   * the fragments react-native-screens had on screen, which cannot be restored: their
   * constructor throws and the app closes ("Screen fragments should never be restored").
   * This factory, from react-native-screens, puts a fragment that removes itself in their
   * place; React then draws the screens again from the start. It must be set before
   * super.onCreate, which is where the restore happens.
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()
    super.onCreate(savedInstanceState)
    // Recents shows a blank card for the app instead of a picture of the last screen (a
    // chart, a patient list). Screenshots still work outside chart, message and media screens.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      setRecentsScreenshotEnabled(false)
    }
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "FajrEMR"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
