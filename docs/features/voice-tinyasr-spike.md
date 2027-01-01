# Voice notes with TinyASR: spike

Status: spike only. Nothing here is built into the apps. Experiments and how to rerun them are in
[`spikes/tinyasr-voice/`](../../spikes/tinyasr-voice/README.md). Read on `main` at 2c62c0d2, with
`feat/languages` (UI languages `en`, `ar`, `de`) in mind.

## Question

Can [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) (Telegram's on-device speech
recognition: Rust library, Apache-2.0, int4 models of 30-38 MB for 75 languages) be the engine
behind the phone's voice notes, now that the app is adding languages?

## Short answer

Yes, as the engine for the languages Apple can't do on the phone, and as the first engine Android
has at all. Not as a straight swap for English on iPhone: there Apple is a little more accurate on
everyday speech, and TinyASR has two ways of losing words that need handling first (one fixed by a
6-line patch, one avoided by using its live mode).

## What the phone does today

| # | Finding | Where |
|---|---|---|
| T1 | Note dictation uses `SFSpeechRecognizer`, hard-coded to `en-US`, on the device when it can be and Apple's servers when not. | `voice-dictation/useSpeechToTextEngine.ts`, `ios/FajrEMR/NativeSpeechRecognitionModule.swift`, `dictationPrivacy.ts` |
| T2 | Android has no speech engine: `isModuleAvailable()` is false off iOS, so dictation never starts there. | `native/NativeSpeechRecognition.ts` |
| T3 | Call transcripts use `SpeechTranscriber` (iOS 26, device only). | `ios/FajrEMR/CallTranscriptionEngine.swift` |
| T4 | The mic already gives 16 kHz mono Float32 on both platforms (`react-native-audio-api`), which is exactly what TinyASR takes. Model downloads already have a screen. | `voice-dictation/useAudioRecorder.ts`, `AUDIO_SAMPLE_RATE` in `packages/shared/src/media/audio-constants.ts`, `ModelDownloadsSheet.tsx` |
| T5 | Patients send Telegram voice messages; nothing transcribes them. | `apps/notifications-server/handlers.go` `handleAudioMessage` |
| T6 | Patient languages: en, ar, fa, ps, tr, ur, es, fr (+ de on `feat/languages`). | `packages/shared/src/constants/languages.ts` |

## Findings

| # | Finding | Evidence | Consequence |
|---|---|---|---|
| F1 | Apple's on-device recognizer (`SpeechTranscriber`) offers **no Arabic, Farsi, Turkish or Pashto**; Urdu only as `ur-IN`, which scored 102 % WER on Pakistani Urdu. `SFSpeechRecognizer` lists ar-SA and tr-TR but not fa, ur or ps, and may use Apple's servers. | `apple_stt locales`, spike 004 | For most patient languages there is no offline engine on iPhone today, and none on Android for any language. |
| F2 | TinyASR on FLEURS (15 real read clips per language, beam 4): en 8.0, es 4.2, ar 6.8, fa 6.2, tr 6.9, de 4.8, fr 12.8, ur 15.4 % WER. | `results/fleurs.json` | Usable for every patient language except Pashto. |
| F3 | **Pashto is not supported**: no model, and the language identifier doesn't know it (it calls Pashto Farsi or Urdu). Running Pashto through the fa or ur model gives 93-100 % WER. | spike 002 | Pashto speakers get no voice notes from this. The app must not offer it, and must not guess a language for them. |
| F4 | Arabic model takes dialect codes: `ar-EG`, `ar-Levantine`, `ar-Gulf`, `ar-IQ`, `ar-MA`, `ar-SD`, `ar-YE` and more. | `capi/smoke.c` output | A patient's or clinician's dialect can be a setting. Not measured per dialect here. |
| F5 | Language ID (`tinylid`, 4 MB) picked the right language on 119 of 120 clips across the 8 supported languages. | spike 002 | "Detect the language" is possible for patient voice messages, as long as Pashto is handled (F3). |
| F6 | Where Apple has the language, Apple is a bit better on everyday speech: en 6.8 vs 8.0, es 3.9 vs 4.2, fr 9.1 vs 12.8, de 2.9 vs 4.8 % WER. | `results/apple_vs_tinyasr.json` | Keep Apple for English/German/Spanish/French on iPhone unless F7 matters more. |
| F7 | Drug names come out wrong from both engines without help (propofol → "propile", amoxicillin → "Amaxisolin", cefazolin → "Ivisa fazulin"; Apple: "propofile", "Vaseline"). A **short** TinyASR hotword list (20 terms, score 3) fixed most: anesthesia note 7/9 key terms vs Apple's 4/9. Apple's `contextualStrings` changed nothing in this test. The long 173-term ortho list barely helped. | spike 003, 004 | The patient's medication list or the mission formulary could be the hotword list per note. |
| F8 | Hotwords also push wrong words in: "community acquired pneumonia" became "Comminuted pneumonia" with the list on. | spike 003 | Read-back before saving stays mandatory (the current design already requires the tap). |
| F9 | **Bug: beam search drops whole sentences.** On 8-28 s stretches of fast speech the beam picked "no words" (the dose sentence of the anesthesia note vanished). In live mode the words showed on screen, then disappeared when committed. Reproduced on the Pixel 9a. | `[rnnt-beam]` traces in spike 003 | Fixed by `tinyasr-beam-fallback.patch` (keep greedy when beam lost most of the text): library tests pass, FLEURS WER unchanged. Worth sending upstream. |
| F10 | **Bug: file mode drops a word said on its own.** "Plan." and "Pneumonia." spoken between pauses were missing from file transcripts with both voices; live mode kept them; Apple kept them. | spike 003, `short*.wav` | Use live (session) mode for dictation; file mode only for longer recordings like voice messages, with that limit known. |
| F11 | Speed and size: Pixel 9a 50-55x real time on recordings, 4x in live mode, 70-120 MB RAM, model load 0.3 s. Adds ~0.9 MB to the iOS binary, ~1.9 MB on Android, plus one 30-38 MB download per language group (en+es share one, fr+de share one). | spike 001, 005 | Fine for phones a mission would carry. Downloads are best done on Wi-Fi before a trip, like the other models. |
| F12 | The C API is small (load, session, push, finish, JSON events, one language per session) and cross-builds for iOS, the iOS simulator and Android with no extra dependencies. | spike 005 | One C++ TurboModule (the app is on the new architecture) can serve both platforms, fed by the existing recorder (T4). |

## Where it fits

1. **Android dictation** (T2). Today there is none. This is the clearest win.
2. **Dictation in ar, fa, tr, ur on either phone** (F1). Nothing offline does these today.
3. **Patient voice messages** (T5): transcribe on the clinician's phone in the patient's language,
   then hand the text to the existing translation service. Telegram built TinyASR for exactly this.
   Pashto excluded (F3).
4. **English, German, Spanish, French dictation on iPhone**: keep Apple for now (F6). Revisit if
   offline-only matters more than the small accuracy gap, or if the hotword result (F7) holds up
   with real voices.

## Proposed shape (if built)

- `NativeTinyAsr`: a C++ TurboModule over the static library: `load(modelPath)`,
  `startSession(lang, hotwords)`, `push(Float32Array)`, `finish()`, events as the library's JSON.
  Live mode, patched beam (F9), beam 4 with hotwords.
- `useSpeechToTextEngine` picks the engine per language: Apple where it has the language on the
  device, TinyASR otherwise; Android always TinyASR. Same hook shape, so the dictation views don't
  change.
- Model packs as downloads in `ModelDownloadsSheet`, chosen from the organization's offered
  languages.
- Hotwords from the patient's medications and the note type, kept short (F7, F8).
- Pashto: no voice button, with a plain sentence why.

## Credits (Kyle, 2026-12-29)

Kyle: credit the model in the app and in the docs. It ships with the first build that carries
TinyASR (Android dictation), not later. Same pattern as the Stanford Emergency Manual: a section
on the docs' Sources and credits page and a credit where the thing is used in the app.

What gets credited, and its licence:

| Part | Whose | Licence | Where it comes from |
|---|---|---|---|
| tinyasr library and its int4 speech models | Dmytro Karaush, published by Telegram (`TelegramMessenger/TinyASR`) | Apache 2.0 | [github.com/dkaraush/tinyasr](https://github.com/dkaraush/tinyasr), [huggingface.co/TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) |
| Training data of those models (mostly) | YODAS v3, ESPnet; Creative Commons YouTube audio | CC BY 3.0 | [huggingface.co/datasets/espnet/yodas3](https://huggingface.co/datasets/espnet/yodas3) |
| Silero VAD (finds speech in the audio; bundled with tinyasr) | Silero Team | MIT | [github.com/snakers4/silero-vad](https://github.com/snakers4/silero-vad) |
| tinylid language identifier, if we use it (patient voice messages) | built on OpenAI's Whisper-tiny encoder | MIT (Whisper) | [github.com/openai/whisper](https://github.com/openai/whisper) |

Where it shows:

- **Docs**: a "Speech recognition (TinyASR)" section on
  `apps/docs/content/docs/about/sources-and-credits.mdx`, in that page's table form (what,
  whose, licence, their site, in Firstline), plus a pinned-files table like the manual's: each
  model pack we download, its source URL, version and SHA-256. The dictation page
  (`clinicians/mobile-app/notifications-calls-dictation.mdx`) says in one line which engine
  recognizes which language and links there.
- **Phone app**: a credit line under the dictation sheet's privacy tip when TinyASR is the engine
  ("Speech recognition by TinyASR (Telegram), Apache 2.0"), and on each language pack in Model
  downloads. Tapping it opens a credits sheet with the table above and the full Apache 2.0 and MIT
  texts. Apache 2.0 (section 4a) and MIT both ask that their licence text goes with copies we
  hand out, and the app binary is one. Kept as strings in one file like
  `utils/anesthesia/emergencyManual.ts`, so the line and the sheet can't drift.
- **Repository**: a TinyASR / Silero paragraph in `NOTICE` in the same commit that adds the
  library.
- Credits only, no logos, and nothing that reads as Telegram endorsing Firstline (the docs page
  already says none of its authors endorse Firstline).

## Not tested

- Real voices, accents and rooms. Synthetic voices read made-up scripts; FLEURS is read speech.
  Kyle or a clinician reading the scripts on a phone would be the next step. The
  [web demo](https://dkaraush.github.io/tinyasr/web/) runs the same models in a browser.
- Dari (Afghan Persian) against the Farsi model.
- An iPhone (the Pixel 9a and the Mac were used).
- Battery use over a long session.

## Decisions from Kyle (2026-12-29, board `voice-tinyasr`)

| # | Question | Decision |
|---|---|---|
| Q1 | Build at all, and in which order? | Build. Android dictation first, then ar/fa/tr/ur dictation, then patient voice messages. |
| Q2 | What do Pashto speakers get? | No voice button for Pashto, with one sentence saying why. |
| Q3 | Test with real voices first? | Yes, Kyle reads test lines. Asked for the lines and an easy way to get the results out; the demo has no copy button, so he sends them as Telegram voice messages and the agent runs both engines on them. Lines: [`spikes/tinyasr-voice/real-voice-test.md`](../../spikes/tinyasr-voice/real-voice-test.md). |
| Q4 | Send the beam patch upstream? | Yes: issue [dkaraush/tinyasr#91](https://github.com/dkaraush/tinyasr/issues/91) with an eSpeak NG repro, and PR [#92](https://github.com/dkaraush/tinyasr/pull/92). |
| Q5 | Arabic dialect? | A dialect setting per user (the clinician's own dictation). Kyle: the clinical side first, fully worked out, before anything patient-facing, since patients mostly talk through Telegram now. |
| Q6 | Admin switch for "never use Apple's servers"? | Yes, off by default. |
