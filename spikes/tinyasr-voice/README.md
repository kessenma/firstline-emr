# TinyASR voice spike: experiments

Throwaway code for [`docs/features/voice-tinyasr-spike.md`](../../docs/features/voice-tinyasr-spike.md).
Nothing here is imported by the apps. Delete the folder once a real build starts (or doesn't).

| # | Question | Run | Result |
|---|---|---|---|
| 001 | Does tinyasr build and run, and how fast is it on a Mac and on a Pixel 9a? | `tasr file …` (below) | Builds in 7 s. Mac: 40-140x real time, one thread. Pixel 9a: 50-55x (files), 4x (live), 70-120 MB RAM |
| 002 | How accurate is it in our patient languages? (FLEURS, 15 real clips each) | `python3 eval_fleurs.py` | WER 4-8 % for en/es/ar/fa/tr/de, 13 % fr, 15 % ur. Pashto: unusable (~95-100 %) |
| 003 | How does it handle clinical dictation and drug names, and does a hotword list help? | `python3 make_clinical.py && python3 eval_clinical.py` | Drug names come out wrong without help; a short hotword list fixes most. Found two dropped-speech bugs |
| 004 | Against Apple's on-device recognizer, on the same files | `python3 eval_apple.py` | Apple is a bit better where it has the language (en/es/fr/de); it has no on-device ar, fa, tr or ps, and ur is unusable |
| 005 | Can the C API be built for iOS and Android, and what does it add to the app? | `capi/smoke.c` (below) | Yes. ~0.9 MB (iOS arm64), ~1.9 MB (Android .so) + a 30-38 MB model per language group, downloaded |
| 006 | Fix for whole sentences dropped by beam search | `tinyasr-beam-fallback.patch` | 6-line patch, library tests pass, FLEURS WER unchanged, the drops are gone |

## Setup

Everything heavy (the tinyasr clone with its 1.3 GB of models, audio, binaries) lives outside the repo,
in `$TASR_SPIKE` (default `~/.hermes/cache/scratch/tinyasr-spike`).

```sh
export TASR_SPIKE=~/.hermes/cache/scratch/tinyasr-spike
mkdir -p $TASR_SPIKE && cd $TASR_SPIKE
git clone --depth 1 https://github.com/dkaraush/tinyasr.git
(cd tinyasr && git apply <repo>/spikes/tinyasr-voice/tinyasr-beam-fallback.patch)   # optional: 006
gunzip -k tinyasr/models/silero_vad.onnx.gz tinyasr/models/tinylid.bin.gz
mkdir -p m && for f in en-es-it-pt ar fa en-fa hi-mr-ur tr-az fr-de; do gunzip -c tinyasr/models/$f.tzf.gz > m/$f.tzf; done
cp -r <repo>/spikes/tinyasr-voice/tasr . && (cd tasr && cargo build --release)
cp <repo>/spikes/tinyasr-voice/*.py .
python3 fetch_fleurs.py 15          # streams 15 test clips per language from google/fleurs, needs ffmpeg
python3 make_clinical.py            # macOS `say` voices
```

`tasr` usage:

```sh
tasr/target/release/tasr file   m/fr-de.tzf de some16k.wav [--beam 4] [--threads 2] [--hot words.txt --score 3]
tasr/target/release/tasr stream m/fr-de.tzf de some16k.wav      # feeds 100 ms chunks like a live mic
tasr/target/release/tasr lid    tinyasr/models/tinylid.bin some16k.wav en,ar,fa,ur,tr,es,fr,de,ps
```

Apple's recognizer (`apple/apple_stt.swift`, needs Xcode, macOS 26+):

```sh
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun swiftc -parse-as-library -O apple/apple_stt.swift -o apple/apple_stt
apple/apple_stt locales            # which of our languages Apple can do on the device
apple/apple_stt en-US file.wav [hotwords.txt]
```

C API cross-builds (005):

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim aarch64-linux-android
cd tinyasr && cargo build --release --features c-api --target aarch64-apple-ios
NDK=~/Library/Android/sdk/ndk/android-ndk-r30/toolchains/llvm/prebuilt/darwin-x86_64/bin
CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER=$NDK/aarch64-linux-android24-clang \
  cargo build --release --features c-api --target aarch64-linux-android
clang -O2 -Iinclude ../capi/smoke.c target/release/libtinyasr.a -o smoke && ./smoke ../m/ar.tzf models/silero_vad.onnx ar clip.wav
```

The Pixel 9a run pushed `tasr` (built with `--target aarch64-linux-android`), two models and a few
WAVs to `/data/local/tmp/tasr` with adb and removed them afterwards; no app data was touched.

## Results files

- `results/fleurs.json`: WER / CER per language, beam 1 and 4, language-ID hits, two sample outputs each.
- `results/clinical.json`: every clinical script x {as spoken, paused, noisy} x beam x hotwords.
- `results/apple_vs_tinyasr.json`: the head-to-head, with every output text.

Numbers here are from 15 clips per language and 8 made-up scripts read by synthetic voices: good
enough to rank options and find failure modes, not to quote as accuracy.
