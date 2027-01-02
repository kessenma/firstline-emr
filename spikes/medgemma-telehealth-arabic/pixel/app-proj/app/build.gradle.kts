plugins { id("com.android.application") }
android {
  namespace = "dev.flspike.litertbench"
  compileSdk = 36
  defaultConfig {
    applicationId = "dev.flspike.odjbench"
    minSdk = 31
    targetSdk = 36
    versionCode = 1
    versionName = "0.1"
    ndk { abiFilters += listOf("arm64-v8a") }
  }
  buildTypes { getByName("debug") { isMinifyEnabled = false } }
  packaging { jniLibs { useLegacyPackaging = false } }
}
dependencies {
  implementation("com.google.ai.edge.litertlm:litertlm-android:0.21.0")
}
