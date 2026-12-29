// tinyasr_jni.c: the JNI layer between TinyAsrModule.kt and the tinyasr C library
// (cpp/tinyasr/<abi>/libtinyasr.a, built by scripts/build-tinyasr.sh). Thin on purpose: every
// call is made from the module's one worker thread; the transcript logic lives in Kotlin.
// docs/features/voice-tinyasr-plan.md (P2, D2).

#define _GNU_SOURCE
#include <jni.h>
#include <sched.h>
#include <stdio.h>
#include <string.h>
#include "tinyasr.h"

static char g_error[512];

static jstring new_string(JNIEnv *env, const char *s) {
  return s ? (*env)->NewStringUTF(env, s) : NULL;
}

JNIEXPORT jint JNICALL
Java_com_fajremr_TinyAsrNative_version(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  return (jint)tinyasr_version();
}

JNIEXPORT jstring JNICALL
Java_com_fajremr_TinyAsrNative_lastError(JNIEnv *env, jclass cls) {
  (void)cls;
  return (*env)->NewStringUTF(env, g_error);
}

// Pins the calling thread to the big cores (cpu_capacity within 90% of the largest), as
// tinyasr.h recommends for Android; returns how many (0: unknown, nothing pinned).
JNIEXPORT jint JNICALL
Java_com_fajremr_TinyAsrNative_pinBigCores(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  int cap[CPU_SETSIZE], n = 0, max = 0, big = 0;
  for (; n < CPU_SETSIZE; n++) {
    char path[64];
    snprintf(path, sizeof path, "/sys/devices/system/cpu/cpu%d/cpu_capacity", n);
    FILE *f = fopen(path, "r");
    if (f == NULL) break;
    if (fscanf(f, "%d", &cap[n]) != 1) cap[n] = 0;
    fclose(f);
    if (cap[n] > max) max = cap[n];
  }
  cpu_set_t set;
  CPU_ZERO(&set);
  for (int i = 0; i < n; i++) {
    if (max > 0 && cap[i] * 10 >= max * 9) { CPU_SET(i, &set); big++; }
  }
  if (big > 0) sched_setaffinity(0, sizeof set, &set);
  return big;
}

JNIEXPORT jlong JNICALL
Java_com_fajremr_TinyAsrNative_load(JNIEnv *env, jclass cls, jstring asr, jstring vad, jint threads) {
  (void)cls;
  g_error[0] = '\0';
  const char *asr_path = (*env)->GetStringUTFChars(env, asr, NULL);
  const char *vad_path = (*env)->GetStringUTFChars(env, vad, NULL);
  tinyasr_models *m = tinyasr_load_file(asr_path, vad_path, g_error, sizeof g_error);
  (*env)->ReleaseStringUTFChars(env, asr, asr_path);
  (*env)->ReleaseStringUTFChars(env, vad, vad_path);
  if (m != NULL) tinyasr_set_threads(m, threads > 0 ? (uint32_t)threads : 1);
  return (jlong)(intptr_t)m;
}

JNIEXPORT void JNICALL
Java_com_fajremr_TinyAsrNative_free(JNIEnv *env, jclass cls, jlong models) {
  (void)env; (void)cls;
  tinyasr_free((tinyasr_models *)(intptr_t)models);
}

JNIEXPORT jlong JNICALL
Java_com_fajremr_TinyAsrNative_sessionNew(JNIEnv *env, jclass cls, jlong models, jstring lang) {
  (void)cls;
  g_error[0] = '\0';
  const char *code = (*env)->GetStringUTFChars(env, lang, NULL);
  tinyasr_session *s = tinyasr_session_new((const tinyasr_models *)(intptr_t)models, code, NULL, 0, 0,
                                           g_error, sizeof g_error);
  (*env)->ReleaseStringUTFChars(env, lang, code);
  return (jlong)(intptr_t)s;
}

JNIEXPORT void JNICALL
Java_com_fajremr_TinyAsrNative_setContext(JNIEnv *env, jclass cls, jlong session, jstring description,
                                          jfloat score) {
  (void)cls;
  const char *text = (*env)->GetStringUTFChars(env, description, NULL);
  tinyasr_session_set_context((tinyasr_session *)(intptr_t)session, NULL, text, NULL, score);
  (*env)->ReleaseStringUTFChars(env, description, text);
}

JNIEXPORT jstring JNICALL
Java_com_fajremr_TinyAsrNative_push(JNIEnv *env, jclass cls, jlong session, jfloatArray pcm, jint n) {
  (void)cls;
  jfloat *samples = (*env)->GetFloatArrayElements(env, pcm, NULL);
  const char *events = tinyasr_session_push((tinyasr_session *)(intptr_t)session, samples, (size_t)n);
  (*env)->ReleaseFloatArrayElements(env, pcm, samples, JNI_ABORT);
  return new_string(env, events);
}

JNIEXPORT jstring JNICALL
Java_com_fajremr_TinyAsrNative_finish(JNIEnv *env, jclass cls, jlong session) {
  (void)cls;
  return new_string(env, tinyasr_session_finish((tinyasr_session *)(intptr_t)session));
}

JNIEXPORT void JNICALL
Java_com_fajremr_TinyAsrNative_sessionFree(JNIEnv *env, jclass cls, jlong session) {
  (void)env; (void)cls;
  tinyasr_session_free((tinyasr_session *)(intptr_t)session);
}
