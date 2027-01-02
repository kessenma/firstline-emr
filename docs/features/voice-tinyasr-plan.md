# Voice notes with TinyASR: plan

Status: Phase 0 and 1 in progress on branch `feat/tinyasr-voice`. Nothing is on `main`.
Spike and findings (F1-F12): [`voice-tinyasr-spike.md`](voice-tinyasr-spike.md). Questions on the
questions site, board `voice-tinyasr`.

## Goal

Dictation on the phone works offline in the languages Firstline is adding (Arabic, Farsi,
Turkish, Urdu, German, Spanish, French, English), on Android as well as iPhone, using TinyASR
where Apple has nothing on the device. Kyle tests it from a TestFlight build before it reaches
`main`'s users.

## Why this is needed

- Note dictation is iPhone only and English only: `useSpeechToTextEngine.ts` calls
  `SpeechRecognition.startListening({ locale: 'en-US' })`, and `NativeSpeechRecognition.ts`
  reports the module unavailable off iOS. Android has no engine (spike T1, T2).
- Apple's on-device recognizer has no Arabic, Farsi, Turkish or Pashto, and its Urdu is unusable
  (spike F1). When on-device isn't available, `SFSpeechRecognizer` sends audio to Apple
  (`dictationPrivacy.ts`).
- TinyASR covers the patient languages except Pashto at 4-15 % WER, runs 50x real time on a
  Pixel 9a, adds ~1-2 MB of code plus a 30-38 MB download per language group (spike F2, F11).

## Decisions from Kyle (board `voice-tinyasr`, 2026-12-29)

| # | Decision |
|---|---|
| Q1 | Build it. Android dictation first, then Arabic, Farsi, Turkish, Urdu dictation, then patient voice messages. |
| Q2 | No voice button for Pashto, with one sentence saying why. |
| Q3 | Real-voice test by Kyle (test sheet in `spikes/tinyasr-voice/real-voice-test.md`). |
| Q4 | Beam fix sent upstream: dkaraush/tinyasr#91, PR #92. |
| Q5 | Dialect setting per user, for the clinician's own dictation. Clinical side first, patient-facing later. |
| Q6 | Admin switch "never use Apple's speech servers", off by default. |
| (chat) | Credit TinyASR in the app and the docs (spike doc, "Credits"). Build on its own branch; Kyle tests on TestFlight before it merges to `main`. |
| Q7 | Speech packs download from Hugging Face at a pinned revision with SHA-256. The download lives in the existing **AI model downloads** sheet (`ModelDownloadsSheet`, Voice Dictation tab) next to the translation models, reached from the first-setup wizard (`DataSettingsOnboardingSheet`) and Profile; the logic in `SpeechModelService`. No separate download screen. |
| Q8 | Debug builds may go on Kyle's Pixel 9a: check `./sync.py holds pixel` first, only install/uninstall `com.fajremr`, always `adb -s`, leave the phone as found. A run on it counts for Phase 1's Android "Done when". |
| Q9 | The first speech pack is offered during first setup, with the translation models. If it is still missing when someone taps the mic, a short note with a button opens the same Model downloads sheet; no download from the mic itself. |

## Outcome we want / non-goals

Outcome: a clinician picks a dictation language once; the dictation sheet, hands-free mode and
field dictation work in it, offline, on both phones; the transcript still needs their tap to be
saved; the app says which engine heard them and credits it.

Non-goals (this plan):
- Patient voice messages (Q1's third step; Q5: after the clinical side). Sketched under "Later".
- Pashto recognition (no engine; Q2).
- Replacing Apple for English/German/Spanish/French on iPhone by default (spike F6). Only by the
  per-user beta switch (D6) or the admin switch (Q6, Phase 3).
- Any server-side speech recognition. Audio never leaves the phone on the TinyASR path.
- Picking a replacement on-phone language model (a separate study does that; see "Removed:
  on-phone Llama" below).

### Removed: on-phone Llama (7464d7f2)

Kyle (2026-12-31): Llama 3.2 1B "is not good at those languages", so it went from dictation on
this branch. What users lose: the **Smart** tab (one long dictation sorted by the model into
procedure name, diagnosis, notes and plan), the proofreading suggestions under each field in
Guided and Hands-Free review, and the **Smart Note Extraction** download (about 900 MB) in Model
downloads and first setup. Dictation gives the transcript only; Guided fills the field you are
on, Hands-Free the field it prompted for. On the first start after the update the app deletes the
model's files from ExecuTorch's folder once (`services/llamaCleanup.ts`,
`utils/speech/llamaLeftovers.ts`). `react-native-executorch` stays for the Kokoro voice prompts.
Until dictation languages (Phase 2) land, the sheet and Profile → Voice dictation say "Dictation
is English only for now." (board Q11, e83bedae).

## Findings that shape the plan

| # | Finding | Where | Consequence |
|---|---|---|---|
| P1 | Prebuilt native libraries are already vendored as a local pod with a committed xcframework and a build script. | `apps/mobile/ios/CTranslate2/` (podspec, ~6.9 MB `.a` per slice), `scripts/build-ct2-ios.sh`, `Podfile` line `pod 'CTranslate2', :path => './CTranslate2'` | TinyASR follows it: `ios/TinyAsr/` local pod + `scripts/build-tinyasr.sh`. |
| P2 | Native modules are old-architecture bridge modules: Swift/Obj-C (`NativeSpeechRecognitionModule.swift`, `CTranslate2Bridge.mm`), Kotlin packages added by hand in `MainApplication.kt`. No codegen config, no C++ in the Android app yet. | `ios/FajrEMR/`, `android/app/src/main/java/com/fajremr/` | Same style: `NativeTinyAsr.mm` (iOS) and `TinyAsrModule.kt` + a small JNI C file built with CMake (Android). New: `externalNativeBuild` in `android/app/build.gradle`. |
| P3 | The dictation hook already speaks one event contract: `onPartialResult {text,isFinal}`, `onAudioLevel {level}`, `onError {code,message}`, `onSessionEnded {reason}`, plus `isAvailable`, `requestPermission`, `startListening`, `stopListening → text`, `cancelListening`. Silence auto-stop is native (3 s). | `native/NativeSpeechRecognition.ts`, `NativeSpeechRecognitionModule.swift` | The TinyASR module implements the same contract, capturing the mic natively (no audio over the bridge). `useSpeechToTextEngine` only picks the module. |
| P4 | Downloads of on-device models exist (translation: RNFS `downloadFile`, a folder under `DocumentDirectoryPath`, a settings section with progress). | `services/TranslationModelService.ts`, `screens/user-profile/components/TranslationModelSection.tsx`, `ModelDownloadsSheet.tsx`, `contexts/DownloadProgressContext.tsx` | A `SpeechModelService` on the same pattern. TinyASR packs are `.tzf.gz`: the native module gunzips (zlib) after a SHA-256 check. |
| P5 | Android builds four ABIs. | `android/gradle.properties` `reactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64` | Build tinyasr for all four Rust Android targets, or the module reports unavailable where the library is missing. Never crash on load. |
| P6 | Profile → Voice dictation says "uses your device's built-in engine (no download needed)". | `VoiceDictationSection.tsx` | Text changes with the engine; the credit line lives here too. |
| P7 | Per-user settings sync through `user_settings`. | `apps/web/db/schema/userSettings.ts` | Phase 2's dictation language and dialect are user settings (synced, so a second phone gets them). Phase 1's beta switch stays on the phone (MMKV) to avoid a migration in the first phase. |
| P8 | The repo is public. | GitHub | No unfixed weakness details in this plan. |

## Architecture decisions

- **D1 One contract, two engines.** `native/speechEngines.ts` exports `SpeechEngine` (the P3
  contract) with `apple` and `tinyasr` implementations and a pure `pickEngine({ platform,
  language, appleOnDevice, userPrefersTinyAsr, orgForbidsAppleServers })`. Hooks call
  `pickEngine`; nothing else knows which engine runs. Rejected: a C++ TurboModule (no codegen or
  C++ module set up in the app; the bridge style matches P2).
- **D2 Live (session) mode with the beam guard** (spike F9, F10): never file mode for dictation.
  Beam 4. tinyasr built from `kessenma/tinyasr` branch `beam-greedy-guard` (upstream `c2e03f2`
  + PR #92) until upstream merges a fix; the build script pins the commit.
- **D3 Native mic capture** in the module (AVAudioEngine at the input rate, converted to 16 kHz
  mono float; Android `AudioRecord` 16 kHz mono float/PCM16), inference on a background queue /
  thread at user-initiated priority, events throttled to ~10/s.
- **D4 Models are downloaded, never bundled**: one pack per language group, pinned by Hugging
  Face revision and SHA-256 in `packages/shared/src/media/speechModels.ts` (lang → pack file,
  size, sha256, url). Downloaded only on Wi-Fi unless the user confirms. Silero VAD (2 MB) comes
  with the first pack.
- **D5 Hotwords**: a short list per note type (the 20-term idea from spike F7), passed with
  `startListening({ contextualStrings })` as today. Never the 173-term ortho list for TinyASR.
  Phase 1 passes none (simulator check: the ortho list turned "cough" into "cuff").
- **D6 Testing on iPhone before Phase 3**: a per-user switch in Profile → Voice dictation,
  "Use TinyASR for dictation (beta)", off by default, stored on the phone. On Android TinyASR is
  the only engine, so no switch.
- **D7 Credits** as in the spike doc's "Credits" section: `utils/speech/tinyAsrCredits.ts` holds
  the line, the table and the licence texts; the line shows under the dictation tip and per pack;
  a sheet shows the rest. Docs: Sources and credits + the dictation page. `NOTICE` paragraph.
- **D8 Pashto (and any language without a pack)**: no mic button; one sentence: "Voice notes
  aren't available in Pashto yet: no offline speech engine knows it."

## Flows

```
mic button ─► pickEngine(lang, platform, settings)
   ├─ apple   ─► NativeSpeechRecognition (unchanged)
   ├─ tinyasr ─► pack downloaded? ── no ─► note (pack, size, Wi-Fi) + "Open Model downloads" (Q9)
   │               └─ yes ─► NativeTinyAsr.startListening({language, contextualStrings})
   │                         mic ─► 16 kHz ─► tinyasr_session_push (bg thread)
   │                         ─► onPartialResult (committed + open words), onAudioLevel
   │                         silence 3 s / stop ─► tinyasr_session_finish ─► final text
   └─ none    ─► button hidden + one sentence (D8), or "not on this phone"
review screen (existing) ─► user taps Save / Use as notes
```

## Admin and user experience

- Profile → AI model downloads → Voice Dictation (Q7): engine line ("Recognized on this phone by
  Apple" / "by TinyASR"), the D6 switch on iPhone, the speech pack with size, download progress
  and Delete, the credit line.
- First setup (Q9): the speech pack is offered with the translation models (ticked on Android,
  not on iPhone); it downloads after the first data sync.
- Dictation sheet: unchanged flow. Under the privacy tip, the credit line when TinyASR runs. A
  missing pack shows one note and **Open Model downloads** instead of the record controls.
- `DICTATION_PRIVACY_TIP` gets a TinyASR variant: "Speech is recognized on this phone. Nothing
  is sent anywhere."
- Phase 2: Profile → Voice dictation → Language (the user's languages), Arabic dialect.
- Phase 3: Admin → a switch "Never send dictation to Apple's servers" (org setting).

## Edge cases

| Case | Handling | Phase |
|---|---|---|
| Pack not downloaded when the mic is tapped (with or without a connection) | The dictation sheet shows one note (pack name, size, "Wi-Fi") and **Open Model downloads**; never starts a session without a model. No download from the mic itself | 1 |
| Pack queued in first setup | Downloads after the first data sync, Wi-Fi only if the user chose that for translation models | 1 |
| Download interrupted / checksum mismatch | Delete the partial file, say so, retry; never load an unchecked file | 1 |
| Low storage | Check free space before download (need ~3x the gz size during gunzip) | 1 |
| ABI without the library (P5) | `isAvailable()` false, no crash | 1 |
| Long continuous speech (spike F9) | Beam guard build (D2); test sheet line 4 | 1 |
| Single word said alone (spike F10) | Live mode keeps it; test sheet line 1 | 1 |
| A one-word heading inside a note ("Plan:" in the `en_general` test clip) is dropped | The Mac CLI drops it the same way on the same clip, so it's the model, not the app. Review before save catches it; check again with real voices (test sheet) | 1 |
| Phone call / other app takes the mic | Session ends with reason `error`, transcript so far kept for review | 1 |
| App backgrounded mid-dictation | Same as today's Apple path (stop, keep text) | 1 |
| Memory (spike: up to 120 MB on Pixel) | Free models after 2 min idle; one model loaded at a time | 1 |
| Hotwords inserting wrong words (spike F8) | Phase 1: TinyASR gets no hotwords (the ortho list turned "cough" into "cuff" on the simulator check); Phase 2: short lists only; review before save stays | 1, 2 |
| Simulator / emulator has no real voice | Debug native builds only: a `tinyasr-debug.wav` in the app's files is fed instead of the mic | 1 |
| Language with no pack (Pashto) | D8 | 2 |
| Org switch on, user on iPhone in English | TinyASR for English too; the missing-pack note with Open Model downloads | 3 |

## Phases

### Phase 0: groundwork (no behaviour change)

- [x] `scripts/build-tinyasr.sh`: clones `kessenma/tinyasr` at the pinned commit, builds
      `--features c-api` for `aarch64-apple-ios`, `aarch64-apple-ios-sim`, the four Android
      targets; strips debug info; writes `ios/TinyAsr/` (xcframework, headers, podspec) and
      `android/app/src/main/cpp/tinyasr/<abi>/libtinyasr.a` + headers. Prints sizes.
- [x] `native/speechEngines.ts` with the contract, the `apple` engine wrapping
      `NativeSpeechRecognition`, and `pickEngine` (pure) + tests in `src/utils/__tests__/`.
      `useSpeechToTextEngine` goes through it; behaviour identical (iOS Apple, Android none).
- [x] `packages/shared/src/media/speechModels.ts`: pack table (lang → file, bytes, sha256, HF
      revision URL) for en, es, ar, fa, tr, ur, de, fr; test that every patient language is
      either in it or listed as unsupported (Pashto).
- [x] `utils/speech/tinyAsrCredits.ts` (strings only).
- Done when: type check and jest at baseline; `pickEngine` table test; the build script runs
  and the artifacts exist with their sizes in the report.

### Phase 1: TinyASR engine on both phones (English first), dark on iPhone

- [x] iOS: `ios/TinyAsr` pod in the Podfile; `ios/FajrEMR/NativeTinyAsr.mm` (+ `.h` if needed):
      `isAvailable`, `requestPermission`, `prepareModel(gzPath, sha256) → tzfPath`,
      `startListening({language, modelPath, vadPath, contextualStrings})`, `stopListening`,
      `cancelListening`, the P3 events, silence auto-stop 3 s, background queue.
- [x] Android: `android/app/src/main/cpp/CMakeLists.txt` + `tinyasr_jni.c`;
      `TinyAsrModule.kt` + `TinyAsrPackage.kt` (AudioRecord, worker thread, same contract);
      `externalNativeBuild` in `app/build.gradle`; package added in `MainApplication.kt`.
- [x] `native/NativeTinyAsr.ts` wrapper; `tinyasr` engine in `speechEngines.ts`.
- [x] `services/SpeechModelService.ts`: download, verify, gunzip via native, delete, list.
- [x] Profile → Voice dictation: engine line, D6 switch (iPhone), pack download/delete, credit
      line + credits sheet; dictation sheet credit line; privacy tip variant.
- [x] Android: dictation entry points that are hidden today because the module is iOS-only
      become available with the TinyASR engine (English).
- [x] Docs: dictation page (`clinicians/mobile-app/notifications-calls-dictation.mdx`),
      Sources and credits section, history lines; `NOTICE`.
- Done when: on the iOS simulator and the Android emulator (and Kyle's Pixel only if he says
  so), a dictated English test clip played into the mic, or the test sheet read aloud, comes out
  as text with the D6 switch on; with it off the iPhone behaves as before; jest, type check,
  docs checks green; a TestFlight-able build compiles (`build:ios` path).

### Phase 2: dictation languages

- [ ] Dictation language = the person's first known language (board Q11), with a switch in the
      dictation sheet; Arabic dialect. Known languages come from `users.languages`
      (branch `feat/known-languages`).
- [ ] Profile → Voice dictation → Language and dialect; packs per chosen language. Then drop the
      "English only for now" line (`SPEECH_SECTION.englishOnly`).
- [ ] `pickEngine` per language: Apple where it has the language on the device, else TinyASR.
- [ ] Hotword lists per note type (D5). Pashto sentence (D8). RTL transcript review screen check.
- Done when: Arabic and Farsi test lines (sheet 16-19) come out right-to-left in the review
  screen on both phones.

### Phase 3: admin switch (Q6)

- [ ] Org setting "Never send dictation to Apple's speech servers" (web admin + phone admin,
      synced); `pickEngine` honours it; docs privacy table row.

### Later (not planned in detail)

Patient voice messages: transcribe a patient's Telegram voice message on the clinician's phone
in the patient's language (tinylid to detect, Pashto excluded), then the existing translation.

## Model research (2027-01-01)

Two measured studies, full write-ups and scripts in
[`spikes/tinyasr-voice/research/`](../../spikes/tinyasr-voice/research/)
([speech models](../../spikes/tinyasr-voice/research/speech-models.md),
[note models](../../spikes/tinyasr-voice/research/note-llms.md)). Small samples (20 FLEURS clips
per language; 6 notes × 9 languages, machine-translated), so read them as a ranking.

Speech (WER % on FLEURS, lower is better):

| Language | Best on-device option | WER | Next best |
|---|---|---|---|
| English | TinyASR `en-fa`, lang `en` | 7.1 | Apple |
| Arabic | TinyASR `ar` | 5.8 | Whisper small 22.4 |
| Farsi | TinyASR `en-fa`, lang `fa` | 7.3 | Omnilingual 18.2 |
| Urdu | TinyASR `hi-mr-ur` | 15.7 | Whisper-small Urdu fine-tune 18.7 |
| Pashto | Meta Omnilingual CTC 300M (int8 ONNX, 328 MB, Apache-2.0, sherpa-onnx), Arabic-script only | 44.4 | Whisper-small Pashto fine-tune 56.7; TinyASR 95 |
| Dari | not measured: no open test set | | TinyASR `fa` or Omnilingual, to test on recorded clips |

- Whisper isn't worth adding: far behind TinyASR in Arabic, Farsi and Urdu, and no Pashto.
- Mixed languages, sentence by sentence: the app can switch. Split at pauses (Silero VAD), detect
  each piece's language (tinylid), one TinyASR session per piece: 8-14 % WER per part with a
  0.6 s pause; without a pause 10-19 % (Urdu 35 %). One session alone drops the other language.
- Mixed inside a sentence (English terms in Farsi or Arabic speech): no on-device model handles
  it. TinyASR writes the English words phonetically in Persian/Arabic script. A short English
  hotword list helps the `ar` pack (English-word recall 0 → 67 %), hardly `en-fa`.
- Our own code-switch pack: realistic as a fine-tune (TinyASR publishes training recipes and
  float checkpoints, Apache-2.0; a few GPU-hours). The cost is data: 20-100 h of code-switched
  transcripts; public data exists only for Egyptian Arabic-English (ArzEn).

Note model to replace Llama (extraction and proofreading on the transcript):

- **Gemma 4 E2B** (Apache-2.0) on LiteRT-LM, the engine the on-device MedGemma work uses: 98 % of
  facts in the right field with the app's prompts as they are, 54/54 valid JSON, no swapped drugs
  (Llama 3.2 1B: 77 %, 7 of 54 fell back to the raw transcript). 2.48 GB file; Google's card:
  ~1.4 GB memory on CPU, ~0.8 GB on GPU.
- With one added prompt sentence ("write in the same language as the transcript; copy drug names,
  doses and numbers exactly"): 100 % of facts, every answer in the input language.
- Proofreading stays risky in every model: Gemma 4 E2B still turned some suggestions into English
  and changed 3 drug names and 3 numbers in 142 suggestions. If proofreading comes back, code must
  drop any suggestion that changes language, script, a drug name or a number.
- Weakest languages for all small models: Pashto, Urdu, Farsi.

## Open questions

None open. Round 4 answers (board `voice-tinyasr`, 2027-01-01):

| # | Question | Kyle's answer |
|---|---|---|
| Q13 | Bring note extraction back with Gemma 4 E2B? | Yes, extraction only, optional download; proofreading stays off. Also: look at Die Kartei's models (Gemma E2B, IBM's small Granite models) and its logic that reads a phone's abilities and suggests the right model; fine-tuning is OK later, no data yet |
| Q14 | Pashto voice notes with Meta Omnilingual (44 % WER)? | Not yet: no voice button for Pashto (Q2) until a Pashto speaker has tried it |
| Q15 | Mixed-language dictation? | Later: one language per dictation; switching at pauses after the language switch ships |
| Q16 | Dari test clips? | No Dari speaker available. Dari uses the Farsi pack, labelled as not tested with Dari speakers |

Study done (2027-01-01,
[`research/device-models.md`](../../spikes/tinyasr-voice/research/device-models.md)): Die Kartei
reads only total RAM (iOS also the app's current memory limit) and offers the best model that
fits, bigger ones marked "May struggle" behind a warning, with a "still loading" marker so a model
that crashed the app isn't reloaded by itself. IBM's Granite models fall behind Gemma 4 E2B on our
notes (best: Granite 4.2 3B 95 % of facts, but Urdu and Pashto notes came back in English with the
wrong body part); Gemma 4 E4B gains nothing (99 %, 1 GB bigger, ~50 % slower). MedGemma's branch
already has a tested memory check (8 GB phones, 3 GiB free); the note model should share it and
the LiteRT-LM engine.

Round 5 answers (2027-01-02): Q17 6 GB+ Recommended, smaller phones "Too big for this phone" with
"Try anyway"; Q18 Gemma 4 E2B for every phone, no Granite or E4B, and explain in the docs and
research why MedGemma runs on the server and E2B on the phone; Q19 LiteRT-LM shared with MedGemma;
Q20 after one stop no automatic loading, after two not recommended; Q21 no fine-tuning data.
Build: branch `feat/note-model`.

## Rules for agents working on this

- Repo rules in `AGENTS.md` / `CLAUDE.md` (pnpm, Conventional Commits with commitlint, docs and
  code linked, Hermes runtime: no `TypedArray.prototype.buffer`, no `AbortSignal.timeout`).
- Phone checks: `firstline-mobile-verify` skill (type check, jest baseline and failing-suite
  names before and after, web guard tests that scan `apps/mobile/src`).
- One phase per branch off `feat/tinyasr-voice`; merge into it, never into `main`.
- Never install on Kyle's Pixel without the Q8 rules (holds check, `com.fajremr` only, `adb -s`).
  iOS: `sim-pick`, never `simctl create`.
- New edge cases go into the table above in the same commit.

## Tracking

| Phase | Status | Branch |
|---|---|---|
| 0 Groundwork | done | `feat/tinyasr-voice` |
| 1 Engine on both phones | done on the iOS simulator, the Android emulator and the Pixel 9a (2026-12-29: pack download 7 s, test clip from file and the same clip played to the real mic both transcribed); TestFlight to come | `feat/tinyasr-voice` |
| Llama removed from dictation | done (7464d7f2; English-only line e83bedae) | `feat/tinyasr-voice` |
| 2 Languages | not started | |
| 3 Admin switch | not started | |

Next task: Kyle tests Phase 1 from TestFlight (iPhone: switch on **Use TinyASR for dictation
(beta)**); then Phase 2 (dictation languages).
