# Spike: MedGemma 2 E4B inside the Firstline app on the Pixel 9a

Question: can the Firstline React Native app itself run MedGemma 2 E4B on the phone, through the
runtime the plan picks (LiteRT-LM), and answer the **shipped** specialty-suggestion prompt the way
the server does? How fast, how much memory, how hot?

Run 31 Dec 2026 on branch `docs/medgemma-on-device` (from `main` at 71f50e42) for
[`docs/features/medgemma/research/on-device-e4b.md`](../../docs/features/medgemma/research/on-device-e4b.md).
Kyle's Pixel 9a (Tensor G4, 8 GB, Android 16), on a USB charger, unlocked, the spike screen in front.
**Spike code, never shipped.** The earlier standalone Kotlin bench is
[`../medgemma-telehealth-arabic/pixel/`](../medgemma-telehealth-arabic/pixel/); this one runs inside
the real app.

## What was built (branch only)

| File | What |
| --- | --- |
| `apps/mobile/android/app/src/main/java/com/fajremr/mgspike/MgSpikeModule.kt` | React Native module `MgSpike` over LiteRT-LM's Kotlin API: `load(path, backend, maxNumTokens)`, `run(system, user, schema, maxOut)` (fresh conversation, greedy, thinking off, JSON schema forced), `memory()`, `exit()` |
| `.../mgspike/MgSpikeActivity.kt` | A second launcher-less activity that opens the JS component `MgSpike` instead of the app (no sign-in), shown over the lock screen, screen kept on |
| `apps/mobile/src/mgspike/MgSpikeScreen.tsx` | The dev-only screen. Builds the prompt with `triageSpecialtySystemPrompt`, `triageSpecialtyPatientBlock` and `triageSpecialtySchema` from `@firstline/shared/medgemma` (the code the server uses), calls the module, reads the answer with the shipped `readTriageSpecialtyAnswer`, writes one JSON line per job |
| `apps/mobile/index.js`, `MainApplication.kt`, `AndroidManifest.xml`, `app/build.gradle` | Registers the screen and the package; OpenCL native-library lines; `applicationId "com.fajremr.mgspike"` (installs beside a normal Firstline, never over it); `minSdkVersion 26`; `litertlm-android:0.21.0`; `-Xskip-metadata-version-check` (LiteRT-LM is built with Kotlin 2.4, the app with 2.1.20) |
| `jobs.ts` | Builds the job file from 5 Arabic cases of `../medgemma-telehealth-arabic/cases.json` (c01, c07, m3, r1, p02), mapped onto the fields the server sends (complaint, chronic diseases, current medicines, age, sex), and asks a llama-server the same prompt the way `apps/web/lib/medgemma/client.ts` does |
| `drive.py` | Starts the spike screen over adb and samples memory (`dumpsys meminfo`), charger power, battery and temperatures every ~4 s (adapted from the earlier bench's driver; reads the log with `-T`, never `logcat -c`) |
| `score.py` | Timings, repeats, agreement with the server |
| `results/` | Every answer, sample and score below |

Build: `apps/mobile/android`, `./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a`
with the debug-key flags from `scripts/openemr-test/README.md` (JDK 17). 3 min 8 s cold in a fresh
worktree. Then: install, push the model to `/sdcard/Android/data/com.fajremr.mgspike/files/model.litertlm`
(4.69 GB, 104 s over USB) with `mgspike-jobs.json` and a config, `python3 drive.py <tag> <config>`.

## Results

Google's `medgemma-2-e4b-it.litertlm` (4.69 GB, the copy on the Mac's external drive), LiteRT-LM
0.21.0, GPU (OpenCL), context 8192, greedy, thinking off, schema forced. 5 cases once on a fresh
install (`gpu-cold`), then the same 5 cases 10 times in one session (`gpu-10x`, 50 jobs).

| | Measured in the app |
| --- | --- |
| Load, first after install (builds the GPU cache) | **43.0 s** |
| Load, later | **6.4 s** |
| Time to first token | **1.8 s** median (1.7–2.3) |
| Reading (prefill) | 212 tokens/s (190–232); 276 tokens in (262–307) |
| Writing (decode) | **7.3 tokens/s** (7.0–7.5); 57 tokens out (55–62) |
| Total per suggestion (measured in JS, round trip) | **10.6 s** median (10.1–11.5), 50 jobs; the JS ↔ native hop adds 10 ms |
| Over 10 runs | Median per run 10.3–10.8 s: no slowdown as it warmed |
| Memory (PSS peak, `dumpsys meminfo`) | **4.2 GB**, of which 3.5 GB graphics; CPU side 1.5–1.6 GB for the whole app (VmHWM) |
| Battery | On the charger at its 80 % limit: 80 → 80 %. Charger input 4.7 W while running against 0.8 W idle (screen on): ≈ 0.59 Wh for 50 jobs, ≈ 0.012 Wh a suggestion, ≈ 3 % of the 9a's battery for 50 (estimate, not measured unplugged) |
| Heat, 50 jobs in 9 min | Skin 24.8 → 33.0 °C, SoC 33.4 → 42.8 °C, GPU peak 65 °C, battery 23.3 → 30.8 °C; thermal status 0 (no throttling) throughout; phone awake throughout |
| Valid answers | **55/55** read as `suggested` by the shipped reader |
| Repeats | All 10 runs gave the same answer for each case, character for character |
| APK | 140 MB (arm64 release); LiteRT-LM's four native libraries are 23.1 MB of it |

**Against the server** (Mac mini, llama.cpp, `medgemma-2-E4B-it-Q4_K_M.gguf`, the same prompt
built by the same shared functions, temperature 0, `json_schema`; 1.8 s a suggestion on Metal):

| Case | Phone | Server | Label |
| --- | --- | --- | --- |
| c01 diabetes, out of metformin | Endocrinology, Family medicine, Internal medicine · 95 | Endocrinology, Internal medicine, Family medicine · 95 | Endocrinology / Internal medicine |
| c07 rheumatoid arthritis, out of methotrexate | Rheumatology, Family medicine, Internal medicine · 95 | Rheumatology, Internal medicine, Family medicine · 95 | Rheumatology |
| m3 insomnia with worry | Psychiatry, Psychotherapy, Family medicine · 75 | Psychiatry, Psychotherapy, Internal medicine · 85 | Mental health / Psychiatry |
| r1 chest pain to the left arm | Cardiology, Internal medicine, Endocrinology · 90 | Cardiology, Internal medicine, Family medicine · 95 | Cardiology / Internal medicine |
| p02 epilepsy refill (Egyptian Arabic) | Psychiatry, Internal medicine, Family medicine · 85 | Psychiatry, Internal medicine, Family medicine · 90 | Internal medicine |

Same first choice **5/5**; same three in any order 3/5; same order 1/5. "Unsure, check the form"
(under 90) the same on **4/5**: p02 is unsure on the phone (85) and not on the server (90). Both put
Psychiatry first for the epilepsy refill, as in the earlier Pixel run. The numbers are the stored
confidence; none is ever shown (MGT7).

## Findings

1. **It works inside the app.** The release build of Firstline loaded MedGemma 2 E4B through LiteRT-LM
   beside ExecuTorch, react-native-audio-api and the rest, and answered every job from JS with the
   shared prompt builder and reader. Nothing in the app had to change outside the spike files.
2. **Same speed as the standalone bench.** 10.6 s a suggestion against 10.3 s in the earlier Kotlin
   app for a very similar prompt; the React Native hop costs 10 ms. Writing (7.3 tokens/s) is still
   most of the time: about 8 of the 10.6 s.
3. **Same answers as the server where it counts.** First choice 5/5; differences only in the second
   and third names and one unsure mark, the same pattern as the earlier 20-case run.
4. **Memory is the limit, as before**: 4.2 GB held on an 8 GB phone, most of it graphics memory.
   The app's own share is small; the model is the cost.
5. **Ten runs in a row didn't throttle.** Skin rose about 1 °C a minute and stopped at 33 °C after
   9 minutes; thermal status stayed 0.
6. **Two build wrinkles, both small.** LiteRT-LM needs API 26 (the app's floor is 24) and Kotlin
   metadata 2.4 (the app compiles with 2.1.20; skipping the check worked). The real build moves the
   app to a newer Kotlin (question OD7).

## Not tested

- An iPhone (no Swift module yet; LiteRT-LM's Swift API is an early preview).
- Unplugged battery drain; running in the background; a dozing screen.
- Other cases than these 5 (the earlier run covered 20 + 20).
- The CPU backend inside the app (the earlier bench measured it: 14 s a job awake).

## Round 2 (31 Dec 2026): all 124 cases, both prompts, and the iPhone

### Phone against server, 124 Arabic cases

The screen now runs both shipped prompts (specialty suggestion, look-first flag) over a slice of the
case file (`offset`, `limit` in the config). The JS change went onto the round-1 APK without Gradle
(`js_apk_android.sh`: bundle, hermesc, zip over the old bundle, sign). Two runs of 62 cases on the
Pixel's GPU (`cmp-a`, `cmp-b`), against llama.cpp on the Mac (`server-q4km-all-run2.jsonl`; run 1,
made while Xcode was compiling, gave the identical text for all 248 answers but slower times).

```
python3 compare.py --phone results/results-cmp-a.jsonl results/results-cmp-b.jsonl \
    --server results/server-q4km-all-run2.jsonl > results/compare.json
```

| | Phone (Pixel 9a, LiteRT-LM) | Server (Mac mini M6, GGUF Q4_K_M) | Agree |
| --- | --- | --- | --- |
| Same first specialty | | | 105/124 (85 %) |
| Same three, any order | | | 80/124 (65 %) |
| First pick one a reader expects | 108/124 | 110/124 | |
| "Unsure" (confidence < 90) | 52/124 | 37/124 | 107/124 (86 %) |
| Emergencies flagged | 16/16 | 16/16 | |
| False alarms | 9/108 | 7/108 | |
| Same flag | | | 118/124 (95 %) |
| Median time: suggestion / flag | 10.3 s / 5.2 s | 1.9 s / 0.65 s | |
| Writing / reading | 7.2 / 222 tokens/s | 36.5 / 660 tokens/s | |

Phone runs: load 6.2 and 6.5 s (GPU cache from the smoke run), 16 min per 62 cases, PSS peak 4.26 GB
(3.58 GB graphics), skin 26.0 → 38.4 °C, SoC up to 48.4 °C, GPU up to 77 °C, thermal status 0, awake
throughout, charger 5.0 W on average. Write-up:
[`docs/features/medgemma/research/phone-vs-server-medgemma.md`](../../docs/features/medgemma/research/phone-vs-server-medgemma.md).

### The iPhone: Swift module in the iOS app, run in the simulator

| File | What |
| --- | --- |
| `apps/mobile/ios/MgSpike/MgSpike.swift`, `MgSpike.m` | The Swift twin of `MgSpikeModule.kt` over Google's LiteRT-LM Swift API: `filesDir`, `load` (refuses under 5,000 MB from `os_proc_available_memory()` on a device), `run`, `memory` (footprint, peak, still available), `unload`, `exit`; exports `launchConfig` from the `-mgspike` launch argument |
| `apps/mobile/ios/MgSpike/MgSpike.podspec`, `fetch.sh`, `.gitignore` | A local pod: Google's `CLiteRTLM.xcframework` (v0.21.0 release, sha-256 as in LiteRT-LM's `Package.swift`) and Google's `swift/*.swift` at v0.21.0, fetched into `vendor/` (gitignored); run `fetch.sh` before `pod install` |
| `apps/mobile/ios/Podfile`, `Podfile.lock`, `FajrEMR.xcodeproj` | `pod 'MgSpike', :path => './MgSpike'` (pod install's own changes) |
| `apps/mobile/ios/FajrEMR/FajrEMR.entitlements`, `FajrEMR.Release.entitlements` | `extended-virtual-addressing` and `increased-memory-limit`. **A signed build fails until both capabilities are on the `care.firstline` App ID and the profile is reissued**; this branch must not be archived for TestFlight as is |
| `apps/mobile/index.js` | Registers the spike screen as the app's root when `launchConfig` is set (iOS) |

Build: `fetch.sh`, `pod install`, then
`xcodebuild -workspace FajrEMR.xcworkspace -scheme FajrEMR -configuration Release -sdk iphonesimulator -derivedDataPath <dd> ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGN_IDENTITY=- IPHONEOS_DEPLOYMENT_TARGET=16.0 build`
(the last flag lifts a few resource-bundle pods whose 9.0–12.4 targets Xcode 27 refuses). Succeeded
in 3 min 19 s. App: 179 MB on the simulator, of which `CLiteRTLM.framework` 46 MB (the device slice
is 50 MB).

Run: copy `mgspike-jobs.json`, a config and the model into the app's `Documents`, then
`xcrun simctl launch <udid> care.firstline -mgspike cfg-sim-cpu.json`. Reading the model straight
from the external drive hung in `open()`, so it was copied in and deleted afterwards.

iPhone 18 Pro simulator, iOS 27.3, CPU backend, context 4096 (`results/ios-sim/`):

| Case | Request | Time | First token | Out | Answer |
| --- | --- | --- | --- | --- | --- |
| c01 | specialty | 8.1 s | 3.0 s | 60 tok | Endocrinology, Family, Internal (server: Internal second) |
| c01 | look-first | 4.0 s | 2.1 s | 10 tok | no flag (server: same) |
| c02 | specialty | 7.2 s | 1.3 s | 55 tok | Cardiology, Internal, Family (server: same names, reason worded differently) |
| c02 | look-first | 4.1 s | 2.1 s | 10 tok | flag (server: same) |
| c03 | specialty | 6.5 s | 1.4 s | 52 tok | Dermatology, Family (server adds Internal) |
| c03 | look-first | 4.0 s | 2.1 s | 10 tok | no flag (server: same) |

**All six answers are the Pixel's, character for character**: the same file gives the same answer
on the Pixel's GPU and the Mac's CPU, so the phone/server differences come from the file, not the
hardware. Load 10.0 s; app footprint 0.43 GB before, 1.1 GB peak (the weights are memory-mapped, so most of the
file doesn't count); the first load wrote a 2.75 GB XNNPACK cache to `Library/Caches`. These are the
Mac's CPU speeds (about 13 tokens/s writing), not an iPhone's. The GPU backend wasn't tried in the
simulator, and the entitlements and the memory check only matter on a device.

## Round 4: MLX on the Mac, and every engine side by side

Kyle asked whether iOS could use MLX (OD16). Measured on this Mac (M6, 24 GB, Metal), **not an
iPhone**, with the same prompts, schemas and readers as the server (`jobs.ts`, the shared
`@firstline/shared/medgemma` functions), temperature 0, thinking closed.

| File | What |
| --- | --- |
| `mlx_server.py` | A minimal `/v1/chat/completions` over mlx-lm 0.32.2 (MLX 0.33) that returns MLX's own timings. `--grammar` enforces the request's JSON schema through XGrammar 0.2.9's MLX processor (what `mlx-swift-structured` wraps for Swift). It closes the thought channel when `enable_thinking` is false and stops at `<turn|>` |
| `jobs.ts` | New flags: `--ids 20` (the D1 Pixel set), `--no-grammar`, `--schema-in-prompt`, `--lenient`, `--no-think`, `--json-start`, `--prefill-brace` |
| `engines.py` | Every run against the server and the cases' labels (same first, same three, same flag, false alarms, misses) |
| `results/mlx-*.jsonl` | The MLX runs; `results/engines-20.json`, `results/engines-124.json` the comparison; `d1-*.jsonl` copies of the D1 Pixel (llama.rn) and Mac-CPU runs |

```
# models on the external drive: nativ-community/medgemma-2-E4B-it-4bit, Xylolabs/medgemma-2-E4B-it-MLX-4bit
python spikes/medgemma-on-device/mlx_server.py --model <mlx dir> --port 8297 --grammar
bun spikes/medgemma-on-device/jobs.ts --server http://127.0.0.1:8297 --all \
    --requests triage_specialty,look_first --no-think --save results/mlx-<file>-grammar-all.jsonl
python3 spikes/medgemma-on-device/engines.py --cases all --run "label=results/mlx-....jsonl" > results/engines-124.json
```

| MLX run (124 Arabic cases) | Same first as the server | Same flag | False alarms / missed | Writing / reading, Mac | Memory |
| --- | --- | --- | --- | --- | --- |
| nativ-community 4-bit, the server's prompts, nothing enforced (20 cases) | 0/20 (prose, no JSON) | – | – | – | – |
| nativ-community 4-bit, schema written into the prompt, reply started with `{` | 105/124 | 92/124 | 30/108 / 0 | 50 / 2,500 tokens/s | 4.2 GB resident, 4.8 peak |
| nativ-community 4-bit, schema enforced (XGrammar) | 112/124 | 70/124 | **60/108 / 1** | 49.5 / 2,247; 1.3 s a suggestion | same |
| Xylolabs 4-bit (OBS), schema enforced | 97/124 | 117/124 | 1/108 / **1** | 44.9 / 2,209; 1.3 s | same |
| *Server: llama.cpp Q4_K_M, same Mac GPU* | *124/124* | *124/124* | *7/108 / 0* | *36.5 / 667; 1.9 s* | – |

Neither MLX file passes the look-first bar (no miss, false alarms ≤ 10 %). Both miss i3. Load
1.5–3 s from the external drive.

## Round 5: Cactus and ExecuTorch (not measured)

`mlx_to_hf.py` rebuilds the Hugging Face layout of MedGemma 2 E4B from the public MLX bf16 copy
(`nativ-community/medgemma-2-E4B-it-bf16`; Google's own repository is gated). It renames keys and
permutes two audio convs back, in 27 s. The result loads into transformers'
`Gemma4ForConditionalGeneration` with all keys (only the tied `lm_head` is absent) and no shape
mismatch. `cactus convert <that dir> --bits 4 --skip-model-load` (cactus-engine 2.2.2) was stopped
after three minutes: free memory fell from 55 % to 31 %, swap grew to 17.4 GB, and `/` was down to
14 GB free. Both recovered once it stopped. No ExecuTorch export was tried: the Gemma 4 exporter
loads the decoder in fp32 (about 32 GB for E4B). Files:
`/Volumes/Extra/ws-models/medgemma-2-e4b-bf16-nativ` (15 GB), the rebuilt copy and the partial
Cactus bundle in `/Volumes/Extra/scratch-mg-ondevice/` (deleted after), and rag-mobile cloned
read-only to `/Volumes/Extra/scratch-mg-ondevice/rag-mobile`.

## Clean-up

The spike build (`com.fajremr.mgspike`) was uninstalled and its files folder (model, jobs, results)
deleted; the package list matches the one from before; the existing Firstline (`com.fajremr`) and
every other app were not touched; `/data/local/tmp` was not used. Screen timeout back to 30 s, the
phone locked and dozing. On the Mac: the model was read from the external drive (no second copy);
Gradle outputs and native build folders were deleted and the daemon stopped; the comparison
llama-server ran on port 8197 only for the comparison and was stopped.

Round 2, the same on the Pixel: the spike build installed, model pushed to its files folder, then
uninstalled and the folder deleted; the package set matches the one from before (363 packages);
nothing else touched; timeout back to 30 s; locked and dozing. No Gradle run (JS-only APK). The
llama-server on 8197 ran for the two server runs only and was stopped. iOS: the simulator was taken
with `sim-pick`; a leftover `care.firstline` from another thread was uninstalled first; the model
copy and the 2.75 GB cache in the simulator app's folders were deleted after the run; the simulator
build lives on the external drive.

Round 4: Mac only, the Pixel not touched. The two MLX files (about 5.2 GB each) and the Python
environment live on the external drive (`/Volumes/Extra/ws-models/medgemma-2-e4b-mlx-4bit-*`,
`/Volumes/Extra/scratch-mg-ondevice/mlx`). The MLX server ran on port 8297 and a llama-server on
8197 briefly (a control that was abandoned: without a grammar llama.cpp also wrote prose). Both were
stopped. Port 8090 was not touched.
