# Which note model on which phone: Die Kartei's device logic, IBM Granite, and a rule for Firstline

Research run, 1 Jan 2027, Mac mini (24 GB, shared). Read-only in `~/ws/die-kartei` and
`~/ws/firstline-emr` (only `git show` / `git grep` on remote refs; nothing edited, committed or
run there; no phone, emulator or simulator touched). Every claim is **MEASURED** (command run here)
or **READ** (file:line on the named ref, or a URL). Follows `research-llm.md` (same harness, same
test set). Files: `research-device-models/` (results, scripts, the proposed rule + its tests).

Refs read: Die Kartei `origin/main` 20829f1e (11 Dec 2026) unless a line says otherwise
(`LaunchSession` is only on `origin/nav-redesign`). Firstline `origin/feat/tinyasr-voice` 0f14d0bb5,
`origin/feat/medgemma-on-device-d1` f3139ff43, `origin/docs/medgemma-on-device` 5ce535123, PR #139
(`visit-notes-spike`, open).

## The answer

**Keep one note model, Gemma 4 E2B, on LiteRT-LM shared with MedGemma, and add Die Kartei's
"which model for this phone" logic as one pure TypeScript rule that also absorbs the MedGemma gate.**

- **Granite doesn't earn a slot (MEASURED, Part C).** On the same 54 notes × 9 languages, with the
  same-language sentence: Gemma 4 E2B 100 % of facts; best Granite, the newest small one (**Granite
  4.2 3B**, Aug 2026) 95 %, but it turns Urdu/Pashto notes into English and invents the wrong body
  part (ankle → wrist, knee → hip); Die Kartei's small-tutor bases Granite 3.3 2B 87 % and Granite
  4.1 3B 81 %; Granite 4.0 Nano 350M–1B 31–55 %. IBM lists Arabic but not Farsi, Urdu, Turkish or
  Pashto. And on LiteRT-LM a Granite 3B file (2.19 GB int4) is only 0.3 GB smaller than E2B's (2.48 GB), while E2B keeps its big embedding table memory-mapped, so
  Die Kartei's reason for Granite (fit 4 GB phones under MLX) doesn't carry over.
- **No bigger-phone tier (MEASURED).** Gemma 4 E4B 99 % (E2B 100 %), ~50 % slower, 1 GB bigger.
  MedGemma 2 E4B also does notes well (99 %), so on 8 GB phones that already hold it, reusing it is a
  later option, not the default.
- **Tiers (proposal):** marketed RAM (OS total rounded up to whole GiB, as Die Kartei does) **≥ 6 GB
  → E2B "Recommended"** and offered in first setup; **4–5 GB → "Too big for this phone"** with
  "Try anyway" behind a memory check (Die Kartei's sheet); **< 4 GB → not shown**. The 6 GB floor is
  Die Kartei's E2B floor; LiteRT-LM probably needs less (Google: 0.8–1.4 GB working memory), so one
  4 GB phone run may lower it to 4 GB. Plus a live free-memory check before every load (MedGemma's,
  per model), one heavy model at a time, and a persisted "loading" marker so a phone that killed the
  app while loading isn't auto-loaded again (after 2 in a row: not recommended there).
- **Reuse, not a second system:** Firstline's `utils/medgemma/onDevice.ts` already has the runtime
  half (free-memory check, 8 GB gate, tested); Die Kartei adds the catalog/tier half
  (`TutorAdvice.lead`, over-tier rows, memory check, crash marker). The sketch
  `research-device-models/noteModelAdvice.ts` does both (9 tests pass).
- Questions for Kyle (5, not pushed): `board-round5-draft.json`.

---

## Part A. How Die Kartei picks a model for a phone

### A1. What it reads about the phone (READ)

| Fact | iOS | Android | Used for |
| --- | --- | --- | --- |
| Total RAM, rounded **up** to the marketed GB | `ProcessInfo.physicalMemory` → `TutorAdvice.marketedGB` (`Models/DeviceCapability.swift:14-16`, `Models/TutorAdvice.swift:64-66`) | `ActivityManager.MemoryInfo.totalMem` (`DieKarteiAndroid/Sources/GermanVoice/DeviceFacts.swift:32-38`) → same function (`DieKarteiAndroid/Sources/DieKartei/DeviceInfo.swift:50-55`) | **The** input to every recommendation, tag and memory check. Rounding up because the OS reports RAM minus the kernel's share (Pixel 9a reads 7.4 GiB, a 12 GB iPhone ~11.2) — `TutorAdvice.swift:60-63` |
| App memory budget (jetsam) | `os_proc_available_memory()` + `phys_footprint` = `MemoryBudget.totalMB` (`Models/MemoryBudget.swift:21-52`); fallback half of RAM (`:56-58`) | – (Android gives no per-app limit; `MemoryCheckSheet+Platform.swift:4-7`) | iOS load gate, "Available to this app" row, Memory Saver, the memory-check bars |
| Live free memory | `MemoryBudget.availableMB`, bucketed: critical < 220 MB, elevated < 450 MB (`MemoryBudget.swift:114-127`) | `MemoryInfo.availMem`, `lowMemory` (`DeviceFacts.swift:42-57`) | iOS: stops a generation at critical (`Services/MemorySaver.swift:193-228`); Android: only logged at load (`TutorStore.swift:195`) |
| Free disk | `attributesOfFileSystem .systemFreeSize` (storage view, `Features/Settings/ModelSettingsView.swift:982-988`) | same, before a download: needs file + **500 MB** (`DieKarteiCore/.../Tutor/GGUFDownloader.swift:193-202`) | refuse a download that would fill the phone |
| CPU cores | – | fast cores = cores outside the slowest cluster, from `/sys/.../cpuinfo_max_freq`, 2–8 (`TutorEngine.swift:330-343`) | llama.cpp thread count |
| Model name / OS | `uname` machine, UIDevice (`Services/DeviceInfo.swift:24-39`) | `Build.MANUFACTURER/MODEL` (`DeviceFacts.swift:19-28`) | bug reports, memory log only |

**Not read** (MEASURED: `git grep -iE "thermalState|ThermalStatus|memoryClass|largeMemoryClass|StatFs|recommendedMaxWorkingSetSize" origin/main`):
thermal state, Android `memoryClass`, chip/SoC or GPU (the only GPU read is Mac picture sizing,
`Models/MacPictureSizing.swift:86`). Die Kartei's whole rule is RAM tiers + (iOS) the live budget.

### A2. The rule: fixed RAM tiers, best model that fits (READ)

- Tutors, best first: E4B, E2B, Granite 4.1 3B, Granite 3.3 2B (`TutorAdvice.swift:15`).
- Floors (`MLXModel.minimumRAMGB`, `Models/MLXModel+Catalog.swift:67-74`): **Granite 2B and 3B: 4 GB;
  Gemma 4 E2B: 6 GB; Gemma 4 E4B: 8 GB.** Reason in the comment (`:58-61`): the jetsam limit is about
  half of RAM, a 6 GB iPhone gives an app ~3.4 GB, so anything with weights over ~3 GB is 8 GB tier.
- `TutorAdvice.lead` = the first tutor whose floor ≤ RAM, holding E4B back below `e4bFromRAMGB`
  (`TutorAdvice.swift:75-79`; Android's threshold is a separate constant, 8 today, with an open
  question whether it should be 12 because Kyle runs E2B on his 8 GB Pixel, `:54-58`).
  12 → E4B, 8 → E4B, 6 → E2B, 4 → Granite 4.1 3B, 3 → none (`Tests/.../TutorAdviceTests.swift:18-27`).
- `others`: the rest, those that fit first, then those that don't (`:86-89`; the comment says a single
  filter once listed two Gemmas a 4 GB phone couldn't run above the one it could).
- Over-tier models are **offered, not hidden**: `needsMemoryCheck` = over the floor (`:104-106`);
  `refusesLoad` = over the floor and not opted in (`:110-112`). `canRun` (recommend) vs `mayRun`
  (permit: fits or opted in) are separate (`DeviceCapability.swift:24-43`).
- The UI half (tiers) and the runtime half (live budget) are separate on purpose: a live reading
  "falls as the app allocates" and would make rows flicker (`DeviceCapability.swift:6-10`,
  `MemoryBudget.swift:45-47`).
- iOS runtime fit: `requiredMB` = measured peak if known (E2B 2,710 MB, E4B 4,330 MB; Mac MLX
  readings, `MLXModel+Descriptors.swift:100-106`) else download size × 1.15; plus a 250 MB reserve
  must be ≤ the budget (`MemoryBudget.swift:65-78`). "Slim headroom" (> 75 % of the budget) turns on
  Memory Saver even when it fits (`:91-108`), because a long context grows E2B from 2.7 to 3.4 GB
  (`training/GEMMA_E2B_FINETUNING.md:147-170`).
- Other features reuse the same 6 GB step (live 3D scenes, `DeviceCapability.swift:62-77`) and a
  3,000 MB budget for live picture previews (`:45-60`), "so 'small device' means one thing".

### A3. The catalog (READ)

| Tutor | Base | iOS (MLX 4-bit) repo | Android GGUF (llama.cpp) | Bytes | Floor | App grammar test |
| --- | --- | --- | --- | --- | --- | --- |
| Gemma 4 E4B German v4 | Gemma 4 E4B | `kessenma/gemma4-e4b-german-tutor-v4-4bit` | `…-v4-Q4_0.gguf` | 5,185,915,104 | 8 GB | 90 % |
| Gemma 4 E2B German | Gemma 4 E2B | `kessenma/gemma4-e2b-german-tutor-4bit` | `…-Q4_K_M.gguf` | 3,416,104,256 | 6 GB | 83 % |
| Granite 3B German v4 | Granite 4.1 3B | `kessenma/granite41-3b-german-tutor-v4-4bit` | `…-Q4_K_M.gguf` | 2,099,502,208 | 4 GB | 81 % |
| Granite 2B German v4 | Granite 3.3 2B | `kessenma/granite33-2b-german-tutor-v4-4bit` | `…-Q4_K_M.gguf` | 1,545,303,488 | 4 GB | 75 % |

Sources: `Models/ModelConfiguration.swift:56-64`, `MLXModel+Catalog.swift:33-53` (each with its
sha-256), `MLXModel+Descriptors.swift:68-76`. Plus Apple Intelligence on iOS (no download, 60 %).
Runtimes: MLX Swift on iOS/Mac, llama.cpp's C API called from Swift on Android (CPU only, mmap,
lazy Gemma per-layer embeddings, two KV slots of 3,072 tokens; `TutorEngine.swift:110-140`). E4B as
Q4_0 because llama.cpp repacks it for ARM dot-product (≈ 40 % faster prompt reading), the small ones
keep Q4_K_M (`MLXModel+Catalog.swift:27-32`). Mac CPU footprints (anonymous memory, not mapped file
pages): E4B 3.4 GB, E2B 1.7 GB, Granite 3B 2.4 GB, Granite 2B 1.7 GB (`training/ANDROID_GGUF.md:14-26`).
Die Kartei's numbers for these fine-tunes are on **German grammar correction**, not extraction; the
fine-tunes were not run here (their job is different; the stock bases are what Firstline would ship).

### A4. Downloads, readiness, the memory check, crash-after-load protection (READ)

- **Readiness** (`Models/ModelReadiness.swift:30-85`): a value read fresh each time (offline /
  built-in / tutor), with `fittingTutor` = what this phone could run, so no upgrade nudge ever pitches
  a model the phone can't hold (`canOfferTutor`, `:80`; onboarding skips the offer when nothing fits,
  `Features/Onboarding/OnboardingWizardView.swift:57-72`).
- **Download (Android)**: 32 MB ranged pieces appended to `.part`, retries with backoff, resumes
  itself up to 30 times after a lost connection, checks size and **sha-256** and deletes a mismatch,
  needs file + 500 MB free (`GGUFDownloader.swift:41-155,193-202`); held as a user-initiated transfer
  so it survives the screen lock, with a notification (`TutorStore.swift:93-123`). iOS: a background
  URLSession downloader (`Services/ResumableModelDownloader.swift`, 883 lines).
- **Memory check sheet** (`Features/Settings/MemoryCheckSheet.swift:22-93`, shared by both apps):
  two bars, "Needs" vs "You have" (iOS: budget vs required, `MemoryCheckSheet+Platform.swift:11-19`;
  Android: tier GB vs phone GB, `DieKarteiAndroid/.../MemoryCheckSheet+Platform.swift:11-18`), what
  follows ("Replies come slowly", "The app may close if memory runs out", "Your decks and progress are
  saved either way"), buttons **Use It Anyway** (remembered, `allowsOversizedModels`), **Use <the
  fitting one> Instead**, Cancel. Shown on tap of any over-tier model (`ModelSettingsView.swift:765-771`).
- **Crash-after-load protection** (iOS):
  1. A persisted `modelLoadInFlight` key set right before the in-memory load and cleared on success,
     failure and cancel alike (`Services/MLXGenerationService.swift:471-475`, `:515-516`).
  2. At launch `takeInterruptedLoad()` reads and clears it (`:542-546`; `App/ContentView.swift:953-955`)
     → a log row and a banner: "<model> didn't finish loading … A model sized for this iPhone loads
     without the risk." (`MemorySaver.swift:233-247`).
  3. A session marker (`MemoryDiagnostics.beginSession`, `Services/MemoryDiagnostics.swift:230-300`)
     tells "Closed while in use" (out of memory or crash) from "Closed in the background" and from an
     app/OS update; MetricKit adds exit counts (`docs/MEMORY.md:78-88`).
  4. `LaunchSession` (`origin/nav-redesign: Services/LaunchSession.swift:24-53`) turns both into one
     launch fact: no tutor preload and no deep-screen restore after a session killed on screen or
     mid-load (a time-based guard missed later kills, per the die-kartei-ios skill).
  5. Live guards while running: `MemorySaver.tune` caps answers at 1,536 tokens, KV at 1,024 tokens,
     4-bit KV after 256, prefill chunks of 128 (`MemorySaver.swift:70-86`); MLX's allocator limit set
     to budget − 250 MB on every load (`:114-118`); generation stops at < 220 MB free; a system memory
     warning drops the weights when idle (`:250-273`). "One heavy resident at a time": never two
     language models, never a language model beside the picture model (`docs/MEMORY.md:25-49`).
  Android has only the load refusal (`TutorStore.swift:179-186`) and no eviction (`:279-280`).

### A5. What the person sees (READ)

- **Recommended** badge on the lead tutor in Settings and the model picker
  (`ModelSettingsView.swift:492`, `Features/ModelPickerButton.swift:131-166,207`); onboarding pitches
  `fittingTutor`, never the raw hero (`OnboardingWizardView.swift:70-72`).
- **"May struggle"** orange tag on over-tier rows (`ModelSettingsView.swift:658-662`), the device
  line in orange ("iPhone 15 Pro or newer (8 GB RAM)", `MLXModel+Descriptors.swift:110-124`,
  `ModelSettingsView.swift:699-701`), a caption "1 needs more memory than this iPhone" (`:82-91`) and
  a note that the memory check spells out the trade before anything downloads (`:179-185`).
- "This device: N GB RAM" and "Available to this app: x.x GB" rows, Memory Saver picker
  (`ModelSettingsView.swift:96-118`).
- The model-update sheet offers a re-download only where the model fits (`ModelUpdateSheet.swift:37-39`).
- Debug: Android "Pretend this phone has 4/6/8/12 GB" (`BackgroundCheckView.swift:147-160`,
  `DeviceInfo.swift:64-73`); iOS `-onboarding.debugTier` (`ModelReadiness+Platform.swift:28-53`).

### A6. What is pure and tested (READ)

- **Pure, shared, tested:** `TutorAdvice` (in `DieKarteiCore/core_files.txt`) with
  `TutorAdviceTests` (6 tests: marketed-GB rounding on real readings, lead per RAM 0–16, Android E4B
  threshold, ordering, memory-check/refuse rules, catalog = GGUF list; `TutorAdviceTests.swift:8-66`);
  `GGUFDownloader` with 9 tests against a local range server (pieces, resume, retries, checksum
  delete, back-off; `GGUFDownloaderTests.swift:74-166`); `ChatPromptFormat` byte-for-byte against the
  real templates (`ChatPromptFormatTests.swift:22-45`); `ModelReadiness`, the catalog and
  `MLXModel+Catalog` are core files.
- **Not unit-tested:** `MemoryBudget`, `MemorySaver`, the crash marker, `MemoryDiagnostics` (device
  calls; verified on devices per `docs/MEMORY.md:96-116`).

### A7. Lessons worth copying

1. One function answers "which model for this phone" (`TutorAdvice.lead`), shared by both platforms
   and every screen; everything else (badge, setup offer, memory check) derives from it.
2. Fixed RAM tiers for what is shown; live memory only to stop a load or a run.
3. Offer over-tier models behind an honest check instead of hiding them; never *recommend* them.
4. A persisted in-flight marker is the only reliable way to notice a jetsam/LMK kill (those never
   reach crash reports, per the die-kartei-ios skill) and the one thing that stops a crash loop.
5. Measured peak memory beats "file size × factor" (the factor wrongly excluded 6 GB iPhones from E2B,
   `GEMMA_E2B_FINETUNING.md:160-165`), but a better estimate must not switch off the safety caps.

---

## Part B. What Firstline already has (READ)

### B1. Model downloads sheet (`origin/feat/tinyasr-voice`)

- `apps/mobile/src/screens/user-profile/components/ModelDownloadsSheet.tsx:20-128`: "AI Model
  Downloads", tabs Translation / Voice Dictation behind `FeatureFlags`; **no device checks** at all.
- `react-native-device-info` ^15.0.1 is a dependency (`apps/mobile/package.json:80`), used for
  version, unique id, and **free/total disk** on the sign-out sheet
  (`src/services/appStorage.ts:47-52`). Nothing reads RAM.
- `DownloadProgressContext.tsx:10-15`: download types `voice | translation | sync | transcription`
  (a `note-model` type would slot in).
- What the phone already holds (READ): TinyASR packs 30–38 MB per language group, up to 120 MB RAM
  on the Pixel, freed after 2 min idle, one model loaded at a time
  (`docs/features/voice-tinyasr-plan.md:23,152`); Silero VAD 2 MB (`:96`); translation CTranslate2
  int8 ~75 MB each (`src/services/TranslationModelService.ts:3`); Kokoro Small ~50 MB via ExecuTorch
  (`src/components/patient-chart/notes/voice-dictation/constants.ts:11`). The removed Llama "Smart
  Note Extraction" was a ~900 MB download in Model downloads and first setup (`voice-tinyasr-plan.md:55-64`).

### B2. On-device MedGemma: the gate that already exists

- **Pure, tested gate** (`origin/feat/medgemma-on-device-d1: apps/mobile/src/utils/medgemma/onDevice.ts`):
  `ON_DEVICE_MIN_TOTAL_BYTES = 7 GiB` (8 GB phones read ~7.4–7.5 GiB, 6 GB ~5.5; `:14-18`),
  `ON_DEVICE_MIN_FREE_BYTES = 3 GiB` on both platforms (Pixel 9a: 4.3 GB free before the load, 1.7
  after, never under 1.0 GB in 40 answers; `:20-30`), `phoneCanRunMedGemma` (`:44-46`),
  `checkBeforeLoad` → `too_small | low_memory | ok (unknown on the simulator)` (`:53-63`), the words
  ("This phone has less than 8 GB of memory, so MedGemma runs on your server only.", `:135-160`).
  8 jest tests (`__tests__/onDevice.test.ts:16-110`).
- **Native half** (`MedGemmaDeviceModule.kt:59-99`, `MedGemmaDevice.swift:57-80`): `memory()` = total,
  available (Android `availMem`, iOS `os_proc_available_memory`, null on the simulator), `lowMemory`,
  Android `threshold`, the app's own PSS/footprint; `thermal()`; model folder out of backups; streamed
  sha-256 and import. Exposed through `services/medgemmaOnDevice/deviceBridge.ts:16-64`.
- **Engine** (`services/medgemmaOnDevice/engine.ts:49-101`): `isSupported()` (8 GB+), `load()` runs
  `checkBeforeLoad` first and throws `NotEnoughMemory`, unload on leaving the screen / backgrounding.
  Built on llama.rn 0.13.1 (iOS Metal 99 layers, Android CPU).
- **Decided since** (`origin/docs/medgemma-on-device: docs/features/medgemma/on-device-d1.md:11-31,154`):
  **LiteRT-LM on both phones** (Android: the round-2 `MgSpike` Kotlin module, GPU 10 s vs llama.rn CPU
  19 s a suggestion, +23 MB vs ~100 MB APK; iOS: LiteRT-LM Swift, llama.rn only as fallback), OD21
  answered yes; llama.rn to be taken out of the Android build. Phone file published at
  `remoteHaus/medgemma-2-e4b-it-litertlm` (OD22). MedGemma is E4B only, 8 GB+ only (OD2, OD3, `:54-55`).
  Note a mismatch: the work order says iOS refuses under **5,000 MB** free (`:105-106`), the code uses 3 GiB.
- Thermal is planned for background jobs only ("thermal status nominal or light … `< MODERATE`",
  `docs/features/medgemma/on-device-jobs.md:146-147`); D1 reads it for the Try-it record.
- **No crash-after-load protection anywhere** (MEASURED: `git grep -iE "inFlight|interruptedLoad|loadInFlight"`
  on all four refs finds only unrelated network code).
- PR #139 (visit notes, open): plan only, reuses `MedGemmaOnDevice` and its free-memory check
  ("before loading it checks free memory (`os_proc_available_memory` on iOS)", `visit-notes-spike:
  docs/features/medgemma/visit-notes.md:170`). No new gating.

So Firstline already has Die Kartei's *runtime* half (live free-memory check) for one model, with a
single 8 GB cut-off; it lacks the catalog/tier half (a list of models with floors and a "best that
fits"), the over-tier path, and the crash marker.

---

## Part C. IBM Granite (and the other Die Kartei bases) on the same test set

### C1. What was measured and why

Same harness and test set as `research-llm.md` (MEASURED: `research-llm/harness.mjs` with `ROOT` =
`~/.hermes/cache/scratch/voice-device-models`, `queue_dm.sh queue_a.txt`): llama.cpp `llama-server`
(build fa9f928), Metal, `--jinja --reasoning-budget 0 --cache-ram 0 --ctx-checkpoints 0`,
`enable_thinking: false`, temperature 0, 4 slots, one model at a time; GGUF Q4_K_M from the model
makers. Suites: INCLUDE 0-shot (700), Belebele (320), the 54-note extraction + proofreading with the
app's prompts as they are (`task`) and with the same-language sentence (`taskL`), scored with the
app's own parser (`score.mjs`, `--check`: 0 problems). The Gemma 4 E2B and Llama 3.2 1B rows are the
earlier study's answers rescored by the same `score.mjs` (identical numbers).

Models (READ: HF file lists via `hf_files.py`, model cards):
- **IBM Granite, newest small ones** (`list_granite.py`, IBM's HF org sorted by date, 1 Jan 2027):
  Granite 4.0 Nano 350M / H-350M / 1B / H-1B (Oct 2025), Granite 4.0 Micro (3B dense) and H-Micro
  (3B hybrid Mamba), Granite 4.0 H-Tiny (7B MoE, ~1B active), Granite 4.1 3B (Apr 2026), **Granite 4.2
  3B (25 Aug 2026, the newest small Granite; thinking model, run with thinking off)**. There is no 4.1
  or 4.2 model under 3B; Granite Switch 4.1/4.2 (Oct–Dec 2026) start at 8B; "granite-swash" 2B/3B-A600M
  (Jul 2026) have no card text or GGUF (safetensors only) and were skipped. All Apache 2.0, ungated.
  IBM's language list for every one of them: English, German, Spanish, French, Japanese, Portuguese,
  **Arabic**, Czech, Italian, Korean, Dutch, Chinese — **no Farsi, Urdu, Turkish or Pashto** (READ,
  each model card).
- **Die Kartei's bases not in the earlier study:** Granite 3.3 2B instruct and Granite 4.1 3B (the
  bases of its two small tutors), **Gemma 4 E4B** (its 8 GB tier; the "bigger phone" check).
- **MedGemma 2 E4B** (the local `medgemma-2-E4B-it-Q4_K_M.gguf`, no download): the model Firstline
  will already have on 8 GB phones in the MedGemma beta.
- Peak server RSS on the Mac (MEASURED, `/usr/bin/time -l`): 0.55 GB (H-350M) to 5.7 GB (E4B) and
  6.2 GB (MedGemma 2 E4B); all under the 7 GB budget. Not a phone number (Metal, 4 slots, 16k context).

### C2. INCLUDE, zero-shot (lenient accuracy %, MEASURED; chance 25 %)

| model | ar | fa | tr | ur | de | es | fr | health (n=116) | licence (n=123) | general (n=461) | all | format errors: no bare letter / no letter at all (of 700) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| llama32-1b | 26 | 31 | 35 | 32 | 34 | 29 | 38 | 28 | 40 | 31 | 32 | 8 / 2 |
| gemma4-e2b | 47 | 24 | 41 | 17 | 33 | 52 | 48 | 46 | 41 | 34 | 37 | 145 / 118 |
| gemma4-e4b | 62 | 38 | 55 | 45 | 49 | 69 | 60 | 65 | 50 | 52 | 54 | 6 / 5 |
| medgemma2-e4b | 58 | 28 | 42 | 13 | 47 | 58 | 43 | 52 | 45 | 38 | 41 | 699 / 213 |
| granite42-3b | 1 | 1 | 15 | 0 | 22 | 16 | 9 | 6 | 11 | 10 | 9 | 580 / 546 |
| granite41-3b | 46 | 33 | 47 | 32 | 47 | 56 | 48 | 47 | 41 | 44 | 44 | 0 / 0 |
| granite40-micro | 49 | 35 | 39 | 31 | 51 | 54 | 56 | 49 | 46 | 44 | 45 | 1 / 1 |
| granite40-h-micro | 46 | 33 | 39 | 40 | 49 | 63 | 51 | 53 | 45 | 44 | 46 | 0 / 0 |
| granite33-2b | 26 | 28 | 32 | 28 | 40 | 50 | 42 | 42 | 35 | 33 | 35 | 4 / 2 |
| granite40-1b | 31 | 26 | 34 | 30 | 37 | 55 | 45 | 44 | 35 | 36 | 37 | 0 / 0 |
| granite40-h-1b | 43 | 26 | 37 | 26 | 33 | 53 | 46 | 42 | 37 | 37 | 38 | 0 / 0 |
| granite40-350m | 30 | 31 | 20 | 17 | 24 | 29 | 27 | 27 | 28 | 25 | 25 | 2 / 2 |
| granite40-h-350m | 31 | 22 | 25 | 19 | 18 | 25 | 31 | 25 | 24 | 24 | 24 | 1 / 1 |
| granite40-h-tiny | 46 | 38 | 52 | 35 | 49 | 62 | 55 | 51 | 44 | 49 | 48 | 1 / 1 |

Granite 4.2 3B, extra runs because it explains instead of giving a letter (MEASURED,
`extra_long.sh`): 5-shot INCLUDE 23 % (still 267/700 without a bare letter); with room to answer
(`mcq_long.mjs`, max 320 tokens, letter read from the end of the reply) INCLUDE ar 32 / fa 15 / tr 29
/ ur 15 / de 34 / es 45 / fr 30, all 29 % (158/700 still no letter), Belebele Arabic 64 / Persian 30
/ Urdu 38 / **Pashto 4** (157/320 no letter: in Pashto it rambles and repeats itself without
answering). Either way its knowledge in these languages is below the 4.0/4.1 Granites and E2B.

### C3. Belebele, 80 parallel questions (accuracy %, MEASURED)

| model | Arabic | Persian | Urdu | Pashto |
| --- | --- | --- | --- | --- |
| llama32-1b | 24 | 23 | 19 | 20 |
| gemma4-e2b | 75 | 69 | 61 | 49 |
| gemma4-e4b | 88 | 86 | 73 | 60 |
| medgemma2-e4b | 26 | 20 | 21 | 8 |
| granite42-3b | 18 | 9 | 20 | 4 |
| granite41-3b | 75 | 71 | 55 | 43 |
| granite40-micro | 70 | 70 | 57 | 50 |
| granite40-h-micro | 74 | 66 | 51 | 41 |
| granite33-2b | 51 | 39 | 43 | 26 |
| granite40-1b | 64 | 55 | 50 | 41 |
| granite40-h-1b | 59 | 41 | 48 | 31 |
| granite40-350m | 24 | 28 | 29 | 36 |
| granite40-h-350m | 35 | 28 | 35 | 25 |
| granite40-h-tiny | 75 | 66 | 61 | 51 |

### C4. Extraction, the app's prompts as they are (MEASURED, 54 notes)

| model | facts in right field % | app-parsed JSON | fell back to raw transcript | output in input language | drug names lost/garbled (of 126) | drugs swapped/invented | median s/job (Mac GPU) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| llama32-1b | 77 | 47/54 | 7 | 45/47 | 7 | 0 | 5.5 |
| gemma4-e2b | 98 | 54/54 | 0 | 39/54 | 4 | 0 | 3.9 |
| gemma4-e4b | 96 | 54/54 | 0 | 36/54 | 7 | 0 | 5.1 |
| medgemma2-e4b | 95 | 54/54 | 0 | 38/54 | 5 | 0 | 5.9 |
| granite42-3b | 81 | 52/54 | 2 | 34/52 | 24 | 2 | 3.4 |
| granite41-3b | 75 | 51/54 | 3 | 21/51 | 28 | 3 | 4.1 |
| granite40-micro | 78 | 54/54 | 0 | 26/54 | 28 | 12 | 4.9 |
| granite40-h-micro | 70 | 54/54 | 0 | 13/54 | 37 | 9 | 7.1 |
| granite33-2b | 77 | 53/54 | 1 | 32/53 | 34 | 5 | 8.5 |
| granite40-1b | 53 | 47/54 | 7 | 10/47 | 43 | 3 | 2.1 |
| granite40-h-1b | 60 | 51/54 | 3 | 16/51 | 42 | 10 | 6.4 |
| granite40-350m | 32 | 53/54 | 1 | 15/53 | 80 | 0 | 0.6 |
| granite40-h-350m | 29 | 43/54 | 11 | 17/43 | 60 | 1 | 1.6 |
| granite40-h-tiny | 87 | 53/54 | 1 | 32/53 | 17 | 3 | 8.1 |

### C5. Extraction with the same-language sentence (MEASURED, 54 notes; proofreading shown for completeness, it stays off per Q13)

| model | facts % | per language en/de/es/fr/tr/ar/fa/ur/ps | in input language | drug lost/garbled | drugs swapped | fell back | median s/job | proofreading caught / drug changed / number changed / switched language |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| llama32-1b | 74 | 90/98/95/84/71/52/73/52/52 | 45/48 | 13 | 1 | 6 | 6.9 | 11% / 6 / 7 / 25 |
| gemma4-e2b | 100 | 100/100/100/100/100/100/100/98/100 | 54/54 | 1 | 0 | 0 | 4.0 | 63% / 3 / 3 / 32 |
| gemma4-e4b | 99 | 100/100/100/100/100/95/100/99/100 | 54/54 | 0 | 0 | 0 | 6.0 | 56% / 4 / 0 / 11 |
| medgemma2-e4b | 99 | 96/99/100/100/99/100/97/98/99 | 54/54 | 0 | 0 | 0 | 6.5 | 68% / 0 / 0 / 6 |
| granite42-3b | 95 | 100/100/100/98/98/97/95/77/84 | 47/54 | 8 | 0 | 0 | 3.4 | 14% / 0 / 0 / 2 |
| granite41-3b | 81 | 100/99/96/95/84/67/60/63/65 | 30/53 | 23 | 4 | 1 | 4.1 | 6% / 3 / 1 / 5 |
| granite40-micro | 82 | 100/100/98/96/94/72/82/51/47 | 33/54 | 23 | 5 | 0 | 4.5 | 30% / 1 / 0 / 7 |
| granite40-h-micro | 80 | 93/100/85/98/72/72/85/56/56 | 30/54 | 20 | 5 | 0 | 10.0 | 17% / 2 / 3 / 41 |
| granite33-2b | 87 | 100/92/98/95/82/82/96/63/73 | 42/52 | 11 | 0 | 2 | 8.6 | 35% / 7 / 7 / 33 |
| granite40-1b | 52 | 98/62/72/98/63/32/33/4/6 | 12/44 | 33 | 1 | 10 | 1.6 | 2% / 1 / 0 / 1 |
| granite40-h-1b | 55 | 100/74/54/74/55/38/48/38/16 | 16/48 | 43 | 5 | 6 | 5.5 | 14% / 1 / 3 / 9 |
| granite40-350m | 31 | 84/43/72/70/9/0/0/0/0 | 15/50 | 77 | 0 | 4 | 0.6 | 1% / 0 / 0 / 25 |
| granite40-h-350m | 34 | 92/64/48/78/17/6/0/1/0 | 21/48 | 61 | 0 | 6 | 1.3 | 7% / 7 / 7 / 2 |
| granite40-h-tiny | 88 | 100/98/100/98/92/71/82/81/71 | 37/53 | 15 | 5 | 1 | 7.1 | 0% / 0 / 0 / 0 |

### C6. What the numbers say

1. **No Granite matches Gemma 4 E2B on the note job.** E2B: 100 % facts, 54/54 in the input
   language, 1 drug spelling variant, 0 swaps. Best Granite: **Granite 4.2 3B**, 95 %, 0 swaps,
   fastest of the 3B class (3.4 s/job), but 47/54 in the input language and its errors are the
   dangerous kind: in Urdu and Pashto it translates into English and invents the wrong body site
   (Urdu ORIF ankle → "open reduction and internal fixation of the right **wrist** fracture", drugs
   as "safezolene", "anocaprine"; Pashto septic knee → "Septic arthritis in the **hip**",
   "arthroplasty and endocarditis"; MEASURED, `results/granite42-3b.taskL.jsonl`, shown with
   `peek_out.mjs`). Urdu 77 %, Pashto 84 %. That matches IBM's language list (Arabic yes; Urdu,
   Pashto no).
2. **Granite Nano (350M, 1B, H and dense) is not usable here:** 31–55 % facts with the sentence,
   33–77 of 126 drug names lost, 0–48 % in Arabic-script languages. English alone 84–100 %.
3. **Die Kartei's small-tutor bases:** Granite 3.3 2B 87 % (slow: 8.6 s/job, median 458 output
   tokens; Die Kartei notes its tokenizer needs ~1.9× the tokens per German word,
   `ModelConfiguration.swift:35-39`), Granite 4.1 3B 81 %, Granite 4.0 Micro 82 %, H-Micro 80 %,
   H-Tiny (7B MoE, 4.2 GB) 88 %. Good German-grammar tutors after fine-tuning; weak at sorting
   Arabic-script dictation as shipped.
4. **Gemma 4 E4B ("bigger phone"):** 99 % vs E2B's 100 % on the note job, 54/54 in language, 0 drug
   errors, but ~50 % slower (6.0 vs 4.0 s/job) and a 1 GB bigger phone file (3.49 vs 2.48 GB
   `.litertlm`). Much better knowledge (INCLUDE 54 vs 37, Belebele Pashto 60 vs 49, Urdu health
   rows): that would matter for *judging* content, not for copying it into fields. No E4B tier for
   notes.
5. **MedGemma 2 E4B** sorts notes as well: 99 % with the sentence (95 % as is), 54/54 in language,
   0 drug errors, 6.5 s/job; its multiple-choice answers break on the thought channel (699/700 not a
   bare letter), as MedGemma 1.5 did. On 8 GB phones that already hold it, it could do notes with no
   extra download — a later option, not the default (beta-only, 8 GB-only, HAI-DEF terms, slower).
6. Knowledge (INCLUDE/Belebele) among Granites: H-Tiny and Micro ~45–48 % INCLUDE, Granite 4.1 3B
   44 %, all above E2B's 37 % (which loses points to format errors) and below E4B's 54 %; Belebele
   Pashto 41–50 % for the 3B Granites (H-Tiny 51 %) vs E2B 49 %. Granite 4.2 3B can't be ranked on
   knowledge: with thinking off it explains instead of answering (580/700 INCLUDE and 257/320
   Belebele answers without a letter), and given room it loops in Pashto without answering (C2).

### C7. Where each model runs on a phone (READ: HF repos, 1 Jan 2027; `runtimes.py`, `hf_files.py`)

| Model | GGUF Q4 (llama.rn) | LiteRT-LM `.litertlm` | MLX (iOS) | ExecuTorch `.pte` (RNE) |
| --- | --- | --- | --- | --- |
| Gemma 4 E2B | 3.1–3.2 GB (unsloth; Google QAT Q4_0) | **Google, 2.48 GB** (GPU 2.39; Tensor G5/G6, Qualcomm NPU builds) | mlx-community 4-bit/QAT | `software-mansion/gemma-4-E2B-it-ExecuTorch` (RNE 1.0) |
| Gemma 4 E4B | 4.98 GB (unsloth Q4_K_M), 4.59 (ggml Q4_0) | Google, 3.49 GB (GPU 3.36) | mlx-community | none found |
| MedGemma 2 E4B | 5.65 GB (ggml-org) | Google's file, public copy `remoteHaus/medgemma-2-e4b-it-litertlm`, 4.69 GB | 4-bit community (fails MedGemma's bar) | none |
| Granite 4.2 3B | 2.24 GB (IBM) | litert-community int4 2.19 GB (light 1.87) | IBM `granite-4.2-3b-q4-mlx` | none |
| Granite 4.1 3B | 2.10 GB (IBM) | litert-community int4 2.19 GB | Die Kartei's fine-tune only | none |
| Granite 4.0 Micro / H-Micro | 2.10 / 1.94 GB | Micro int4 2.20 GB / none | mlx-community | none |
| Granite 3.3 2B | 1.55 GB (IBM) | none | mlx-community 4-bit | none |
| Granite 4.0 1B / H-1B | 1.02 / 0.90 GB | none / int8 1.68 GB | H-1B 4-bit | none |
| Granite 4.0 350M / H-350M | 0.24 / 0.22 GB | q8 0.47 / int8 0.44 GB | – | none |
| Granite 4.0 H-Tiny | 4.23 GB | none | mlx-community 4-bit | none |

react-native-executorch 0.8.4 (in the app) has no Gemma and no Granite (READ, research-llm.md:38-40);
no Granite `.pte` under software-mansion (MEASURED, HF search "granite": none). ONNX builds of the
Granite 4.0/4.1 small models exist (onnx-community) but Firstline has no ONNX LLM runtime.

---

## Part D. Proposal for Firstline

### D1. Recommendation in one paragraph

One note model, **Gemma 4 E2B** (`litert-community/gemma-4-E2B-it-litert-lm`, 2.48 GB, Apache 2.0),
on **LiteRT-LM shared with MedGemma**, offered by **one pure TypeScript rule** that reads the phone's
total RAM (rounded up to the marketed GB) and answers "recommended / too big for this phone / not on
this phone". **6 GB and up → recommended; under 6 GB → shown as too big, "Try anyway" behind a memory
check; a live free-memory check before every load; a persisted in-flight marker so a phone that kills
the app while loading is not walked into the same wall again.** No E4B tier, no Granite tier (numbers
in Part C). The MedGemma gate (`utils/medgemma/onDevice.ts`) becomes one entry of the same catalog
instead of a second system.

### D2. The rule (pure TS, tested here)

Sketch with tests: `research-device-models/noteModelAdvice.ts` (MEASURED: 9/9 tests pass under
`node --test`, Node 26). Shape, copied from Die Kartei's `TutorAdvice` + Firstline's `onDevice.ts`:

- `marketedGB(totalBytes)` = `ceil(bytes / GiB)` (Pixel 9a 7.39 GiB → 8, 12 GB iPhone 11.2 → 12,
  6 GB phone 5.5 → 6; Die Kartei's tested readings, `TutorAdviceTests.swift:8-15`). Replaces the
  7 GiB constant in `onDevice.ts:18` with the same result for 8 GB phones.
- A catalog entry per model: file, repo, bytes, sha-256, `minRamGB`, `loadNeedBytes` per platform,
  languages that passed the note test. MedGemma 2 E4B = `{minRamGB: 8, loadNeed: 3 GiB}` (today's
  numbers), Gemma 4 E2B = `{minRamGB: 6, loadNeed: 2 GiB until measured}`.
- `adviseNoteModel(facts, {language, downloaded, optedInOversized, interruptedModelId, interruptedCount})`
  → `{ramGB, recommended | null, why: ok | too_small | no_language | crashed_last_time, rows[{tag:
  recommended | too_big | no_language, blocked: memory_check | crashed_twice | null, diskShortBytes}],
  offerInSetup}`. Rows that fit first, then those that don't (Die Kartei's `others` lesson).
- `checkBeforeLoad(model, platform, {availableBytes, lowMemory}, otherHeavyLoaded)` — today's
  MedGemma check, per model, plus "one heavy model at a time" (MedGemma, the note model and a TinyASR
  recogniser never resident together; TinyASR is already freed after 2 min idle, and dictation ends
  before extraction starts).
- Crash marker: `markInFlight` before load and before each extraction, `clearInFlight` after (success,
  error, cancel), `takeInterruptedLoad` once at launch → strike count per model.
- Facts come from the existing `MedGemmaDevice.memory()` native call (total, available,
  `lowMemory`, app footprint) and `react-native-device-info getFreeDiskStorage()` (already used in
  `services/appStorage.ts:50`). Rename the native module to something neutral (`OnDeviceModels`) when
  the note model joins; no new native code is needed for the rule itself.

### D3. Tiers and thresholds

| Marketed RAM | Examples (READ: Die Kartei `MLXModel+Descriptors.swift:115-122`; Firstline MedGemma docs) | Note model | MedGemma (unchanged) |
| --- | --- | --- | --- |
| < 4 GB | old Android phones | not shown ("not on this phone") | no |
| 4–5 GB | iPhone 12, 13, SE 3; budget Android | "Too big for this phone", **Try anyway** behind the memory check; not in first setup | no |
| 6–7 GB | iPhone 13 Pro, 14, 15; most mid-range Android | **Gemma 4 E2B, Recommended**, offered in first setup | no |
| 8 GB + | iPhone 15 Pro and later, Pixel 9a | **Gemma 4 E2B, Recommended** | MedGemma 2 E4B (beta) |

Why these numbers for Firstline, not just Die Kartei's:
- Die Kartei's 6 GB floor for E2B came from MLX (2.71 GB peak against a ~3.4 GB iOS budget on a 6 GB
  iPhone). LiteRT-LM keeps the embeddings memory-mapped: Google's card gives 0.79 GB (GPU) / 1.36 GB
  (CPU) working memory on an S26 Ultra (READ, research-llm.md:29-31). So E2B may well run on 4 GB
  phones — but nobody has measured it on one, and a 4 GB iPhone gives an app only about 2 GB
  (half of RAM, `MemoryBudget.swift:4-9`). Keep 6 GB until one 4 GB phone run (the MedGemma D1
  method: free memory before/after, lowest during 20 extractions), then lower `minRamGB` to 4 in one
  line if it holds.
- Granite was Die Kartei's answer for 4 GB phones because under MLX a 2–3B dense model is smaller
  than E2B. Under LiteRT-LM that likely flips (inference from the file sizes and Google's card, not
  measured on a phone): Granite 4.1/4.2 3B int4 `.litertlm` files are 2.19 GB
  (READ, HF) — only 0.3 GB under E2B's 2.48 GB — and, unlike E2B's per-layer embeddings, their
  weights are not memory-mapped lookups.
  Granite does not buy room on small phones here, and its note quality is lower (Part C).
- What else the phone holds is small: TinyASR packs 30–38 MB (≤ 120 MB RAM, freed after 2 min),
  CTranslate2 models ~75 MB each, Kokoro ~50 MB. Disk: E2B needs 2.48 GB + 0.5 GB free; with
  MedGemma on an 8 GB phone the two models take 7.2 GB of storage — show both sizes in the sheet.
- iOS: ask for `com.apple.developer.kernel.increased-memory-limit` (MedGemma D1 step 5 already
  plans it, `on-device-d1.md:125-130`); Die Kartei ships it (`MemoryBudget.swift:6-8`).

### D4. Runtime: LiteRT-LM shared with MedGemma

- Decided for MedGemma (OD21): LiteRT-LM on Android (Kotlin module, GPU with CPU fallback, +23 MB)
  and LiteRT-LM Swift on iOS; llama.rn only as the iPhone fallback and leaving the Android build
  (−100 MB APK). READ `on-device-d1.md:13-31`.
- The note model rides on it unchanged: same `.litertlm` format, same tokenizer family, constrained
  JSON (`ResponseFormat.json`) for the extraction schema. Google publishes E2B as `.litertlm`
  (2.48 GB generic, 2.39 GB `-gpu`, plus Tensor G5/G6 and Qualcomm NPU builds; READ HF file list).
- llama.rn (GGUF, 3.1–3.2 GB for E2B Q4) stays the fallback if LiteRT-LM Swift fails the iPhone test;
  the rule doesn't care (the catalog carries one file per engine, as MedGemma's approved list does).
- ExecuTorch (react-native-executorch, already in the app for Kokoro): RNE 1.0 has a Gemma 4 E2B
  `.pte` (`software-mansion/gemma-4-E2B-it-ExecuTorch`), but Android speed was poor (S24 Vulkan
  14.8 tok/s at 3.7 GB peak; READ research-llm.md:41-43). Not recommended.
- MLX: no (iOS only; MedGemma found MLX files failing its bar, `on-device-d1.md:17`).

### D5. UX

**Model downloads sheet** (`ModelDownloadsSheet.tsx`): a third tab **Notes** (or a section under
Voice Dictation; default: a tab, because Translation and Voice are tabs already):
- One row: "Note sorting — Gemma 4 E2B · 2.5 GB". Under it the phone line from the rule:
  - fits: **Recommended** badge; "Sorts a dictation into procedure, diagnosis, notes and plan on this
    phone. Works offline. Needs 6 GB of memory; this phone has 8 GB."
  - too small: grey **Too big for this phone** tag in orange text: "Made for phones with 6 GB of
    memory. This phone has 4 GB." Button **Try anyway** → the memory check sheet (Die Kartei's two
    bars "Needs 6 GB / You have 4 GB", then: "Sorting may be slow", "The app may close if memory runs
    out", "Your dictation is kept either way"; buttons Use anyway / Cancel). Remembered per phone.
  - short of disk: "Needs 3.0 GB free; 1.2 GB free" and the download button off.
  - after a kill: "The app closed while this was loading last time. Tap to try again." (after two in
    a row: not recommended, the row keeps a manual switch).
- Download through the existing `DownloadProgressContext` (new type `notes`), Wi-Fi only unless
  confirmed (as the speech packs), sha-256 checked, `.part` resume (the GGUFDownloader pattern), file
  out of backups (MedGemma's `modelDir` does this).
- First setup: offer the note model only when `offerInSetup` (6 GB+, not downloaded); smaller phones
  skip the step entirely (Die Kartei onboarding rule, `OnboardingWizardView.swift:57-59`).
- Dictation screen: the **Smart** tab returns only when the model is on the phone and the last load
  wasn't killed; otherwise the transcript flow as today.
- A debug "Pretend this phone has 4/6/8/12 GB" switch in the developer screen, as Die Kartei's
  `BackgroundCheckView.swift:147-160`, so the tags and the sheet can be seen on any test phone.

### D6. Crash-after-load protection (Die Kartei's iOS pattern, both platforms)

1. Before `load()` and before each extraction: persist `noteModel.inFlight = <id>` (MMKV/AsyncStorage,
   synchronous write). After: remove it, on success, error and cancel alike.
2. At launch, read it once (`takeInterruptedLoad`): log a "closed while loading <model>" row in the
   existing profile log, count strikes per model, and do not auto-load this session.
3. 1 strike: the note in the sheet/dictation screen, load only on a tap. 2 in a row: rule stops
   recommending (`why: crashed_last_time`), the manual switch stays. A clean run resets the count.
4. Unload when the app goes to the background and on a memory warning (MedGemma's engine already
   unloads on backgrounding, `engine.ts:96-101`); never load while MedGemma or a call transcription is
   loaded.
5. Keep the transcript saved before extraction starts, so a kill never loses dictation.
Tested as pure functions (the store behind an interface; 1 test here).

### D7. Fine-tuning later (no data yet)

What Die Kartei learned (READ `training/GEMMA_E2B_FINETUNING.md`): a LoRA on E2B with ~1,400
examples lifted its task score 73 → 83 % (`:84-91`); 28× more teacher-made data (~40k) didn't add
accuracy on E2B, it changed the trade-off (`:236-250`). So a few thousand good examples matter more
than volume.

Data to start keeping (only with an organisation setting, off by default, stored server-side under
that organisation's data agreement):
1. The transcript as the recogniser wrote it, its language, the recogniser (TinyASR / Apple / Meta).
2. The model's draft (the four fields) and the model/file version.
3. The note as the surgeon saved it (the target), plus which fields they changed.
4. Edit flags worth counting: drug name or dose changed, number changed, field moved, text added
   that wasn't in the transcript (hallucination), output language changed.
5. De-identification before it leaves the phone or before training: names, dates, record numbers
   (the notes carry PHI). Alternative with no PHI: synthetic notes per language written and checked by
   clinicians, as the current 54-note test set (written by Claude, unchecked).
Target: ~300–500 saved notes per language before a first LoRA (ESTIMATE from Die Kartei's 1,400 for
one language and task); Pashto/Urdu first, where E2B is weakest on knowledge. The held-out test must
stay separate (the 54 notes + real ones never trained on).

## Files

- `research-device-models/noteModelAdvice.ts` + `noteModelAdvice.check.ts`: the proposed pure rule
  (9 tests, MEASURED: `node --test noteModelAdvice.check.ts` with Node 26 → 9 pass).
- `research-device-models/results/*.jsonl`: every raw answer of the new runs; `tables.md`: full
  score output (`node score.mjs …`); `logs/*.server.log`: llama-server logs incl. peak RSS.
- `research-device-models/scripts/`: `queue_dm.sh`, `queue_a.txt` (+ `queue_a.log`), `run_model.sh`,
  `dl.py` (20 GB disk floor), `extra_long.sh` + `mcq_long.mjs` (Granite 4.2 long-answer MCQ),
  `format_rows.py` (score output → the tables above), `peek_out.mjs`, `peek_long.mjs`, `rss_watch.sh`,
  `hf_files.py`, `runtimes.py`, `list_granite.py` (+ `granite_models.txt`), `dump_dk.sh`, `dump_fl.sh`.
  The harness and scorer are `research-llm/harness.mjs` / `score.mjs` with `ROOT` pointed at
  `~/.hermes/cache/scratch/voice-device-models/` (copy `task/`, `include_items.json`,
  `belebele_items.json` there to re-run; pruned after a day idle).
- Rules kept: one model at a time, peak server RSS ≤ 6.2 GB, at most one model file on disk, each
  deleted with `trash` after its run (`/Volumes/Extra` MedGemma file only read), free disk never under
  82 GiB. One slip: a single inline `python3 -` heredoc probe (it failed and did nothing).
- Draft questions: `board-round5-draft.json` (not pushed).
