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

## Clean-up

The spike build (`com.fajremr.mgspike`) was uninstalled and its files folder (model, jobs, results)
deleted; the package list matches the one from before; the existing Firstline (`com.fajremr`) and
every other app were not touched; `/data/local/tmp` was not used. Screen timeout back to 30 s, the
phone locked and dozing. On the Mac: the model was read from the external drive (no second copy);
Gradle outputs and native build folders were deleted and the daemon stopped; the comparison
llama-server ran on port 8197 only for the comparison and was stopped.
