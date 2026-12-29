// C API smoke test: what the native module (Swift / JNI) would call.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "tinyasr.h"
#include "tinylid.h"

static float *read_wav(const char *p, size_t *n) {
  FILE *f = fopen(p, "rb"); if (!f) return NULL;
  fseek(f, 0, SEEK_END); long sz = ftell(f); fseek(f, 0, SEEK_SET);
  unsigned char *b = malloc(sz); fread(b, 1, sz, f); fclose(f);
  long i = 12;
  while (i + 8 <= sz) {
    unsigned int cs = b[i+4] | b[i+5]<<8 | b[i+6]<<16 | (unsigned)b[i+7]<<24;
    if (!memcmp(b + i, "data", 4)) {
      *n = cs / 2; float *o = malloc(*n * sizeof(float));
      for (size_t k = 0; k < *n; k++) o[k] = (short)(b[i+8+2*k] | b[i+9+2*k] << 8) / 32768.0f;
      free(b); return o;
    }
    i += 8 + cs + (cs & 1);
  }
  free(b); return NULL;
}

int main(int argc, char **argv) {
  if (argc < 5) { fprintf(stderr, "usage: %s model.tzf vad.onnx lang wav\n", argv[0]); return 2; }
  char err[512];
  printf("tinyasr version %u\n", tinyasr_version());
  tinyasr_models *m = tinyasr_load_file(argv[1], argv[2], err, sizeof err);
  if (!m) { printf("load failed: %s\n", err); return 1; }
  for (uint32_t i = 0; i < tinyasr_lang_count(m); i++) printf("lang[%u]=%s\n", i, tinyasr_lang(m, i));
  size_t n; float *pcm = read_wav(argv[4], &n);
  // live session, 100 ms pushes: the JSON events JS would get
  tinyasr_session *s = tinyasr_session_new(m, argv[3], NULL, 0, 0, err, sizeof err);
  if (!s) { printf("session failed: %s\n", err); return 1; }
  int printed = 0;
  for (size_t off = 0; off < n; off += 1600) {
    const char *ev = tinyasr_session_push(s, pcm + off, (n - off) < 1600 ? (n - off) : 1600);
    if (ev && strstr(ev, "commit") && printed < 2) { printf("event: %.300s\n", ev); printed++; }
  }
  printf("finish: %.300s\n", tinyasr_session_finish(s));
  tinyasr_session_free(s);
  // wrong language -> clear error, no crash
  tinyasr_file *bad = tinyasr_file_new(m, "ps", 0, err, sizeof err);
  printf("ps on this model: %s | %s\n", bad ? "ok?" : "NULL", err);
  tinyasr_free(m);
  free(pcm);
  return 0;
}
