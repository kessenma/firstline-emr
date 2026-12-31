# Research: MedGemma E4B on the phone, in the Firstline app

Status: research run with a measured spike, 31 Dec 2026, branch `docs/medgemma-on-device` from
`main` at 71f50e42. Nothing shipped. Builds on [on-device-jobs.md](../on-device-jobs.md) (how phones
help the server, J1–J12) and the visit-notes spike (branch `visit-notes-spike`,
`docs/features/medgemma/visit-notes.md`, V1–V10). Spike code and every number:
[`spikes/medgemma-on-device/`](../../../../spikes/medgemma-on-device/README.md).

## Kyle's words

> If you want to do a research run on how to incorporate the MedGemma E4B model on device that
> would be helpful too, as I am not seeing that in this UX.

> I'd like it to be complementary for when the server is overwhelmed and when users use their own
> phones the same jobs aren't ran twice on the server too. So medgemma can be used for other
> activities if needed.

## The answer in five lines

1. Runtime: **LiteRT-LM**, Google's own runtime, with Google's own MedGemma 2 E4B file; a small
   module of our own (Kotlin now, Swift next), not a second general-purpose AI library.
2. Phones: **8 GB and up** with the GPU (Pixel 9a class, iPhone 15 Pro and later); smaller phones
   use the server only. The file (4.7 GB) comes from the organization's server on Wi-Fi, opt-in.
3. Measured **inside the Firstline app** on the Pixel 9a: 10.6 s a specialty suggestion, 4.2 GB
   held, same first choice as the server on 5/5 Arabic cases, no throttling over 50 jobs.
4. Nothing runs twice: phones **claim** a job from the server first (`/api/medgemma/jobs/claim`),
   post the answer (`/result`), and the server stores it in `medgemma_suggestions` like its own.
5. Offline: a phone may suggest for patients it registered itself and post the answer when back
   online; the server then skips that job.

## Which model

The MedGemma E4B of today is **MedGemma 2 E4B**, built on Gemma 4 E4B.[2] MedGemma 2 comes only
as E4B and 26B MoE; there is no smaller MedGemma.[4] Gemma 3n E4B is an older general model, not a
medical one, so it is not the target here. Google publishes a ready-made phone build of MedGemma 2
E4B for LiteRT-LM: one 4.69 GB `.litertlm` file with the language model, the image and audio
encoders, the tokenizer and the chat template.[2] It is mixed 4/8-bit and needs about 4–5 GB of
memory while it runs.[2] The same weights exist as GGUF for llama.cpp: 5.65 GB at Q4_K_M.[14]
Gemma 4's tokenizer has 262K entries and its training covered over 140 languages, so Arabic is
covered by the base model.[22] The spike's Arabic intake forms all came back as valid answers.

## Runtimes compared

| Runtime (React Native route) | MedGemma 2 E4B file | Android | iOS | Licence | Size in the app | Maintenance | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **LiteRT-LM** (own module, or `react-native-litert-lm`) | Google's own 4.69 GB `.litertlm`, ready-made[3] | Kotlin API, stable; GPU over OpenCL[1][16] | Swift API, early preview; GPU over Metal[1][15] | Apache 2.0[27]; module MIT[6] | 23 MB native libraries (arm64, measured); iOS framework ~100 MB on disk[6] | Google; v0.21.0; runs in Chrome and Pixel Watch[1] | **Chosen** |
| MediaPipe LLM Inference | – | – | – | – | – | Its page now forwards to LiteRT-LM (checked 31 Dec 2026)[13] | Superseded |
| llama.rn (llama.cpp, GGUF) | 5.65 GB GGUF, open download[14] | CPU; GPU (OpenCL) tested on Qualcomm Adreno 700+ only[8] | Metal[8] | MIT[28] | not measured | Active, 0.13.1[28] | **Fallback** for phones without a usable GPU |
| react-native-executorch (in the app today) | None: no MedGemma 2 or E4B export; Gemma 4 E2B only[9]; MedGemma 1.5 community exports only[12] | XNNPACK, Vulkan[9] | Core ML, MLX[9] | MIT[29] | already in the app | Active, 1.0.0[29] | No: would need our own export of a model Google already ships |
| MLC LLM | None official; community MedGemma 1 builds only[11] | OpenCL on Adreno and Mali[10] | Metal[10] | Apache 2.0[10] | not measured | – | No |

**Why not reuse what the app has.** The app runs ExecuTorch 0.8.4 today: Llama 3.2 1B for
dictation's Smart mode and the text-to-speech model, fetched with
`react-native-executorch-bare-resource-fetcher` (`apps/mobile/src/hooks/useVoiceDictationModels.ts`).
Speech-to-text uses the phone's own engine, not a model (`useSpeechToTextEngine.ts`). ExecuTorch's
catalogue stops at Gemma 4 E2B.[9] Using it for MedGemma means exporting and quantizing the model
ourselves and passing the gate on that build, while Google already ships, benchmarks and maintains a
phone build for LiteRT-LM.[3] So LiteRT-LM is a second runtime, on purpose; it is used for
MedGemma only. What the app does reuse: the download progress context
(`contexts/DownloadProgressContext.tsx`), the Wi-Fi-only switch and the background downloader.

**Our own module or `react-native-litert-lm`.** The package (MIT) already has both platforms,
memory checks before a load, and a download that resumes and checks a sha-256.[6] It needs
React Native 0.81+, Nitro Modules 0.37 and Android API 26.[6] Firstline has Nitro Modules 0.31
(react-native-mmkv uses it too), and the package lists Expo as a peer.[7] The spike's own module is
about 200 lines of Kotlin and gave the same speed as Google's sample app (below). Recommended: our
own module, the same three calls on both platforms (question OD1).

## The file: size, download, storage, terms

- **Size:** 4.69 GB.[2] Free space needed: about 7.5 GB, because the first GPU load writes a 2.75 GB
  cache beside it (measured on the Pixel; [on-device-jobs.md](../on-device-jobs.md#measured-on-the-pixel-9a)).
- **Where it comes from:** Google's file is gated behind the Health AI Developer Foundations terms on
  Hugging Face.[3] Anyone who passes it on must give each recipient a copy of the terms and a notice
  file ("HAI-DEF is provided under and subject to the Health AI Developer Foundations Terms of
  Use").[5] So Firstline itself does not host it. The organization's admin downloads it once,
  accepting the terms, and puts it on the organization's own Firstline server; phones fetch it
  from there (visit notes V9, question OD4). Settings shows the terms' notice beside the download.
- **How it reaches the phone:** opt-in per person, on Wi-Fi only, with the background downloader the
  app already ships, which pauses and resumes on both platforms.[26] The server gives the file's
  sha-256; the phone checks it before first use and deletes the file on a mismatch.
- **Where it lives:** the app's own private storage, never shared storage. Android backups are
  already off (`allowBackup="false"`). On iOS, mark it excluded from iCloud backup.
- **Prepare once:** right after the download, on charger, the phone loads the model once to build
  the GPU cache (43 s on the Pixel in the spike). After that a load takes 6.4 s.
- **Updates:** LiteRT-LM 0.21 can update only the changed parts of a `.litertlm` file.[1] Not tried.

## Memory: which phones

**Pixel 9a (8 GB RAM).**[21] Inside the app the model held **4.2 GB** (PSS), 3.5 GB of it graphics
memory, with Kyle's other apps in the background. Nothing was killed in 55 jobs or in the earlier
40-job run. Google recommends 12 GB+ phones for apps, to leave room for the OS and the app.[2][4]
So 8 GB works, with little room: check free memory before every load.

**iPhones.** Apple doesn't publish RAM; by Wikipedia's table: 12 GB in the iPhone 17 Pro, 17 Pro
Max, Air and 18 Pro; 8 GB in the iPhone 15 Pro, the 16 family, 17 and 17e; 6 GB or less before
that.[20] Google measured MedGemma 2 E4B on an iPhone 17 Pro's GPU: 1,433 tokens/s reading, 21.7
writing.[3]

- **Extended virtual addressing** (`com.apple.developer.kernel.extended-virtual-addressing`): needed
  for any model over about 2 GB, or iOS ends the app.[6][18]
- **Increased memory limit** (`com.apple.developer.kernel.increased-memory-limit`): asks for more
  memory on devices that allow it; the app must still work when it isn't granted.[17]
- Neither is in `apps/mobile/ios/FajrEMR/FajrEMR.entitlements` today (visit notes F10), so this
  needs an app release.
- Before each load, read `os_proc_available_memory()`: the memory limit minus what the app already
  uses.[19] Load only when it is comfortably above 5 GB.

**Smaller phones** (6 GB and under): server only. There is no medical E2B.[4] The general Gemma 4
E2B fits but left out a penicillin allergy in the visit-notes spike (visit notes F4); a smaller
general model for clinical suggestions would need its own gate (question OD3).

## Speed and battery, measured inside the app

Firstline release build (spike only, `com.fajremr.mgspike`) on the Pixel 9a, LiteRT-LM 0.21.0 on the
GPU, the **shipped** specialty prompt built by `@firstline/shared/medgemma`, 5 Arabic cases, then
the same 5 ten times (50 jobs). Full table and method:
[spike README](../../../../spikes/medgemma-on-device/README.md).

| | Pixel 9a, in the app |
| --- | --- |
| Load: first after install / later | 43.0 s / 6.4 s |
| Time to first token | 1.8 s (1.7–2.3) |
| Reading / writing | 212 / 7.3 tokens/s |
| **Total per suggestion** | **10.6 s** (10.1–11.5); the React Native hop adds 10 ms |
| Memory held (PSS peak) | 4.2 GB (3.5 GB graphics) |
| 50 jobs in a row (9 min) | No slowdown (10.3–10.8 s per round); skin 24.8 → 33.0 °C, SoC 33.4 → 42.8 °C; thermal status 0 |
| Energy | Charger 4.7 W running vs 0.8 W idle: ≈ 0.012 Wh a suggestion, ≈ 3 % of the battery for 50 (estimate on a 5,100 mAh battery[21]; the phone sat at its 80 % charge limit, so not measured unplugged) |
| Valid answers | 55/55; the same answer on all 10 repeats |
| Same first choice as the server | 5/5 (second and third names differ on 4; "unsure" mark the same on 4/5) |

For comparison, Google's own numbers for the same file: Galaxy S26 Ultra GPU 1,138 / 17.2 tokens/s,
iPhone 17 Pro GPU 1,433 / 21.7.[3] Writing on the Pixel's GPU is less than half of those, which is
why a suggestion takes 10 s, not 4. The server (Mac mini, llama.cpp) took 1.8 s for the same prompt.

## Nothing runs twice: how a phone takes a server job

This follows [on-device-jobs.md](../on-device-jobs.md) J1–J5 and changes nothing there. In short:

- **One job key**, shared by server and phones: `request` + `patient_id` + `fingerprint`, the same
  fingerprint `medgemma_suggestions` already stores (sha-256 of the fields sent and the list).
  A small server-only `medgemma_jobs` table holds the lease (J1).
- **The server takes leases too** (J2): the batch claims its jobs through the same function, so a
  phone can't take what the batch is running and the batch skips what a phone holds.
- **API calls:**
  - `GET /api/server-info` → `medgemma.phones {help, behind, requests, approvedBuilds}` (J7): may
    phones help now?
  - `POST /api/medgemma/jobs/claim` `{requests, max ≤ 5, device, modelBuild}` → job keys with
    `promptVersion`, the list and `leaseUntil` (10 min). No patient text (J3).
  - `POST /api/medgemma/jobs/result` `{key, fingerprint, promptVersion, modelBuild, answer,
    durationMs}`: checked like a server answer, stored as a `medgemma_suggestions` row with
    `runs_on = 'phone'`, `source = 'phone'` and `model_build` (J4). First valid answer wins (J5).
  - `POST /api/medgemma/jobs/release` `{keys, why}` for jobs the phone can't finish (stale,
    hot, unplugged, the person started something).
- **The phone builds the prompt from its own synced chart.** The spike proves the shared prompt
  builder and answer reader run unchanged inside the React Native bundle. Still missing on the phone:
  the fingerprint. Today `fingerprintOf` lives in `apps/web/lib/medgemma/triageSpecialty.ts` and
  uses Node's `createHash`, which the phone's JavaScript engine (Hermes) doesn't have. Phase D0
  moves it into `packages/shared/src/medgemma/` with a plain-JavaScript sha-256.
- **`modelBuild`** = the file's sha-256 + the LiteRT-LM version. The phone build passes the gate
  on its own before it goes on the approved list (J8): the spike's 5 cases are a pre-check, not the
  gate.

## Offline: a mission with no network

Today the server never sees a patient a phone registered offline until it syncs, so nobody suggests
a specialty until then. With the model on the phone (question OD5):

1. The phone registers the patient (PowerSync, as today) and, when the person opted in and the
   phone meets the conditions (J9 without the network rule), runs the suggestion at once.
2. The answer is kept on the phone with the job key (request, patient id, fingerprint) and shown in
   the specialty sheet as **"Suggested on this phone (Beta)"**.
3. Back online, the phone posts it to `POST /api/medgemma/jobs/result` with no lease (`origin:
   'offline'`). The server accepts it when no answer exists for that key and the fingerprint still
   matches the synced chart; then the batch skips it (J5). If the chart changed since, the key is
   different and the server runs the new one.
4. A phone never suggests for patients it didn't register while offline unless they are already on
   it (J6 holds: only charts the person may open).

This needs no new table: it is J4/J5 with the lease left out. What is new is a small local queue
of answers waiting to be posted (the app's outbox pattern) and the line on the phone.

## How it shows

**Settings → MedGemma on this phone** (Profile → Settings, beside the voice models; only when the
admin turned phone help on and the phone has 8 GB or more):

```
MedGemma on this phone  (Beta)                                       [ ○ ]
  Suggests specialties for patients on this phone when your server is busy
  or you are offline. Only on Wi-Fi to download; runs while charging or above
  50 % battery, with the app open.
  Model: MedGemma 2 E4B · 4.7 GB
    Not downloaded · [Download on Wi-Fi] · needs 7.5 GB free
    Downloading 1.9 of 4.7 GB · [Pause]          (also in the tab-bar badge)
    Preparing… keep the phone on charger (about 1 minute)
    Ready · [Remove]
  HAI-DEF is provided under and subject to the Health AI Developer
  Foundations Terms of Use.  [Terms]
  Today: 23 suggestions on this phone
```

- **Download progress** goes through `DownloadProgressContext`, so the tab-bar badge and the
  Profile detail section show it like the voice models.
- **Where a clinician sees it:** the specialty sheet's suggestion line stays as on the web
  (`utils/medgemma/triageSuggestion.ts`). Only an offline suggestion that hasn't synced yet adds
  "on this phone"; after sync it looks like any other (question OD6). Admins see "ran on a phone
  (name)" in the record (on-device-jobs, How it shows).
- **Greyed states:** a phone under 8 GB doesn't show the switch; one without the approved build says
  "This phone's model isn't the approved one" with Download.

## Recommended path and phases

**D0 – server seam** (= on-device-jobs J0, no phone change): `medgemma_jobs`, claim/result/release,
`model_build`, `server-info` flag; `fingerprintOf` moves to shared with a plain sha-256.

**D1 – the module on both phones:** our own LiteRT-LM module with `load`, `run(system, user,
schema)`, `unload`, `memory`, one engine per phone shared with visit notes; Android: move to Kotlin
2.3+ and API 26 (OD7); iOS: Swift module, the two entitlements, `os_proc_available_memory` check.
Download from the org server with checksum, prepare step, Settings row. Measure on an 8 GB and a
12 GB iPhone. **Done when** both phones answer the shipped prompt from JS with the approved build.

**D2 – helper, app open:** the claim loop with J9's conditions; posting with an outbox; admin
switch and table. The phone build passes the gate (J8). **Done when** a phone on charger clears 20
waiting suggestions with the server stopped, and restarting the server runs none again.

**D3 – offline suggestions** for patients registered on the phone (OD5), "Suggested on this phone".

**D4 – background window** (WorkManager with charging and unmetered network[23]; iOS
`BGProcessingTask` that requires power[24]), only if the GPU is usable there; stop at Android's
"moderate" thermal status.[25]

**D5 – more job types:** look-first flag in the same claim; visit-notes drafts registered as jobs
(J10).

Android or iPhone first: the iPhone app ships today and the Android app doesn't, so production goes
iPhone first, as on-device-jobs J1/J2 say. Android is where it was measured.

## Open questions

Board **org-modules**, section "On-device MedGemma" (questions written to the lead's file; not
pushed from this run). Defaults first; the spike used them.

| # | Question | Recommended default |
| --- | --- | --- |
| OD1 | Own module or `react-native-litert-lm`? | Our own small module on both phones |
| OD2 | Which phones? | 8 GB and up, free-memory check before each load |
| OD3 | Phones too small? | Server only |
| OD4 | Where does the file come from? | The organization's Firstline server, on Wi-Fi, checksum |
| OD5 | Offline suggestions for patients registered on the phone? | Yes; posted when back online; the server doesn't run them again |
| OD6 | Does triage see where it ran? | Only on the phone that made it, until it syncs |
| OD7 | Newer Kotlin for LiteRT-LM? | Move to Kotlin 2.3+ in D1 |

on-device-jobs ODJ1–ODJ4 and visit notes VN1–VN3 stay open and are not repeated.

## Not verified

- An iPhone: no Swift module yet; the iPhone numbers are Google's.[3]
- Battery unplugged, background running, a dozing screen (the earlier run saw 5× slower jobs then).
- `react-native-litert-lm` was read, not built.
- llama.rn inside the app was not built; its Pixel numbers come from the visit-notes spike (llama.cpp
  CLI, CPU).
- Only 5 cases in the app (the earlier standalone run covered 20 + 20).

## Sources

[1] https://github.com/google-ai-edge/LiteRT-LM — LiteRT-LM README (v0.21.0)

[2] https://developers.google.com/edge/litert-lm/models/medgemma-2 — MedGemma 2 on LiteRT-LM (Google AI Edge)

[3] https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm — MedGemma 2 E4B LiteRT-LM model card

[4] https://developers.google.com/health-ai-developer-foundations/medgemma/get-started — Get started with MedGemma 2

[5] https://developers.google.com/health-ai-developer-foundations/terms — HAI-DEF terms of use

[6] https://github.com/hung-yueh/react-native-litert-lm — react-native-litert-lm README

[7] https://registry.npmjs.org/react-native-litert-lm — react-native-litert-lm on npm

[8] https://github.com/mybigday/llama.rn — llama.rn README

[9] https://docs.swmansion.com/react-native-executorch/docs/fundamentals/supported-models — React Native ExecuTorch supported models

[10] https://github.com/mlc-ai/mlc-llm — MLC LLM README

[11] https://huggingface.co/api/models?search=mlc%20medgemma&limit=8 — Hugging Face search: mlc medgemma

[12] https://huggingface.co/api/models?search=medgemma%20executorch&limit=8 — Hugging Face search: medgemma executorch

[13] https://ai.google.dev/edge/mediapipe/solutions/genai/llm_inference — MediaPipe LLM Inference (now forwards to LiteRT-LM)

[14] https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF — ggml-org MedGemma 2 E4B GGUF

[15] https://developers.google.com/edge/litert-lm/swift — LiteRT-LM Swift API

[16] https://developers.google.com/edge/litert-lm/android — LiteRT-LM Kotlin API

[17] https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.kernel.increased-memory-limit — Apple: increased memory limit entitlement

[18] https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.kernel.extended-virtual-addressing — Apple: extended virtual addressing entitlement

[19] https://developer.apple.com/documentation/os/os_proc_available_memory — Apple: os_proc_available_memory

[20] https://en.wikipedia.org/wiki/List_of_iPhone_models — Wikipedia: List of iPhone models

[21] https://store.google.com/product/pixel_9a_specs — Pixel 9a tech specs

[22] https://ai.google.dev/gemma/docs/core/model_card_4 — Gemma 4 model card

[23] https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work — WorkManager: define work requests

[24] https://developer.apple.com/documentation/backgroundtasks/bgprocessingtaskrequest/requiresexternalpower — Apple: BGProcessingTaskRequest.requiresExternalPower

[25] https://developer.android.com/reference/android/os/PowerManager — Android PowerManager

[26] https://github.com/kesha-antonov/react-native-background-downloader — react-native-background-downloader README

[27] https://github.com/google-ai-edge/LiteRT-LM/blob/main/LICENSE — LiteRT-LM licence (Apache 2.0)

[28] https://registry.npmjs.org/llama.rn — llama.rn on npm

[29] https://registry.npmjs.org/react-native-executorch — react-native-executorch on npm
