# The app's native code: the JNI layer for TinyASR dictation (TinyAsrModule.kt), linked against
# the prebuilt tinyasr static library (scripts/build-tinyasr.sh writes tinyasr/<abi>/libtinyasr.a).
cmake_minimum_required(VERSION 3.22.1)
project(fajremr_native C)

set(TINYASR_DIR ${CMAKE_CURRENT_SOURCE_DIR}/tinyasr)

add_library(tinyasr STATIC IMPORTED)
set_target_properties(tinyasr PROPERTIES
  IMPORTED_LOCATION ${TINYASR_DIR}/${ANDROID_ABI}/libtinyasr.a)

add_library(tinyasr_jni SHARED tinyasr_jni.c)
target_include_directories(tinyasr_jni PRIVATE ${TINYASR_DIR}/include)
target_compile_options(tinyasr_jni PRIVATE -Wall -O2)
# Only the JNI entry points are exported; the rest of tinyasr stays internal to the .so.
target_link_options(tinyasr_jni PRIVATE -Wl,--gc-sections -Wl,--exclude-libs,ALL
  -Wl,-z,max-page-size=16384)
target_link_libraries(tinyasr_jni PRIVATE tinyasr log m dl)
