# Research: MedGemma E4B on the phone, in the Firstline app

Status: research run with measured spikes, branch `docs/medgemma-on-device`. Round 1 (31 Dec 2026):
runtime, file, phones, the Pixel 9a measured inside the app. Round 2 (31 Dec 2026, after Kyle's board
answers): the iPhone path made concrete (Swift module built into the iOS app, run in the simulator),
what a TestFlight build behind a switch needs, phones-only organisations, and the phone's file
against the server's GGUF on 124 Arabic cases
([phone-vs-server-medgemma.md](phone-vs-server-medgemma.md)). Nothing shipped. Builds on
[on-device-jobs.md](../on-device-jobs.md) (how phones help the server, J1–J12) and the visit-notes
spike (branch `visit-notes-spike`, `docs/features/medgemma/visit-notes.md`, V1–V10). Spike code and
every number: [`spikes/medgemma-on-device/`](../../../../spikes/medgemma-on-device/README.md).

## Kyle's words

> If you want to do a research run on how to incorporate the MedGemma E4B model on device that
> would be helpful too, as I am not seeing that in this UX.

> I'd like it to be complementary for when the server is overwhelmed and when users use their own
> phones the same jobs aren't ran twice on the server too. So medgemma can be used for other
> activities if needed.

Round 2 board answers: **DP7** the goal is a TestFlight build so Kyle can test MedGemma on his own
iPhone. **ODJ1** and **ODJ3** as recommended. **ODJ2** start with "phones help when the server is
behind; admins may choose Always", but design so an organisation with no model server can run
phones only later. **ODJ4** compare the phone's file with the server's 4-bit GGUF properly.

## The answer in six lines

1. Runtime: **LiteRT-LM**, Google's own runtime, with Google's own MedGemma 2 E4B file, through a
   small module of our own: Kotlin (measured on the Pixel) and Swift (built into the iOS app, run in
   the simulator).
2. Phones: **8 GB and up** (Pixel 9a class, iPhone 15 Pro and later); smaller phones use the server
   only. The file (4.7 GB) never ships inside the app.
3. **Phase 1 is a TestFlight build behind a switch**: the Swift module, the two memory entitlements
   on the `care.firstline` App ID, the model imported from Files or fetched from the organisation's
   server, and a "Try on this phone" screen. No job sharing yet.
4. Phone and server are **the same model, not the same file**: same first specialty on
   105 of 124 Arabic cases, same look-first flag on 118
   ([phone-vs-server-medgemma.md](phone-vs-server-medgemma.md)).
5. Nothing runs twice: phones **claim** a job first (`/api/medgemma/jobs/claim`), post the answer
   (`/result`), and the server stores it in `medgemma_suggestions` like its own.
6. Offline, and later phones-only organisations: a phone suggests for patients it holds and posts
   the answer when it syncs; the file can come from another phone, not only from a server.

## Decisions (round 2)

| # | Decision | Where it lands |
| --- | --- | --- |
| ODJ1 | Phones take the specialty suggestion and the look-first flag only; the brief once it passes the gate; visit notes later | D2 claim (`requests`) |
| ODJ2 | Phones help when the server is behind; an admin may choose Always. Phones-only stays possible later ([Phones only](#phones-only-later-odj2)) | J7, D2; D6 later |
| ODJ3 | Opt-in per person, 8 GB+, app open and idle, charging or battery ≥ 50 %, Wi-Fi | J9, D2 |
| ODJ4 | The phone file is checked on its own; round 2 measured how close it is to the server's | J8, [phone-vs-server-medgemma.md](phone-vs-server-medgemma.md) |
| DP7 | A TestFlight build Kyle can test on his iPhone, behind a switch | Phase D1 below |

OD1–OD7 are on the board; this round builds on their defaults.

## Which model

The MedGemma E4B of today is **MedGemma 2 E4B**, built on Gemma 4 E4B.[2] MedGemma 2 comes only
as E4B and 26B MoE; there is no smaller MedGemma.[4] Gemma 3n E4B is an older general model, not a
medical one, so it is not the target here. Google publishes a ready-made phone build of MedGemma 2
E4B for LiteRT-LM: one 4.69 GB `.litertlm` file with the language model, the image and audio
encoders, the tokenizer and the chat template.[2] Its weights are mixed INT4/INT8 and it needs about
4–5 GB of memory while it runs.[2] The same weights exist as GGUF for llama.cpp: 5.65 GB at
Q4_K_M.[14] Gemma 4's tokenizer has 262K entries and its training covered over 140 languages, so
Arabic is covered by the base model.[22] Every Arabic form in both spikes came back as a valid answer.

## Runtimes compared

| Runtime (React Native route) | MedGemma 2 E4B file | Android | iOS | Licence | Size in the app | Maintenance | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **LiteRT-LM** (own module, or `react-native-litert-lm`) | Google's own 4.69 GB `.litertlm`, ready-made[3] | Kotlin API, stable; GPU over OpenCL[1][16] | Swift API, early preview; GPU over Metal[1][15] | Apache 2.0[27]; module MIT[6] | Android 23 MB native libraries, iOS 50 MB framework (arm64, measured) | Google; v0.21.0; runs in Chrome and Pixel Watch[1] | **Chosen** |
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
(react-native-mmkv uses it too), and the package lists Expo as a peer.[7] The spike's own modules are
about 200 lines each (Kotlin, Swift), with the same four calls: `load`, `run(system, user, schema)`,
`memory`, `unload`. Recommended: our own module (question OD1).

## The iPhone path, built (round 2)

**What was built.** A Swift twin of the Kotlin module, in a local CocoaPods pod
(`apps/mobile/ios/MgSpike/`, spike branch only):

- Google's prebuilt engine, `CLiteRTLM.xcframework` from the LiteRT-LM v0.21.0 release (100.6 MB
  zip), with the same sha-256 LiteRT-LM's own `Package.swift` pins.[36][37] It has an `ios-arm64`
  slice (50 MB, a dynamic framework) and an `ios-arm64-simulator` slice; no Intel simulator.
- Google's Swift wrapper (`swift/*.swift` at v0.21.0, Apache 2.0) compiled into the pod, so the
  module calls the same `Engine`, `ConversationConfig`, `ResponseFormat.json` and
  `getBenchmarkInfo` as the Kotlin one.
- `MgSpike.swift` + `MgSpike.m`: a React Native module with the Kotlin module's calls. Before a load
  it reads `os_proc_available_memory()` and refuses below 5,000 MB on a device (the simulator has no
  per-app limit and returns 0).[19] `memory()` reports the app's footprint and what iOS still allows.
- Both entitlements in `FajrEMR.entitlements` and `FajrEMR.Release.entitlements`:
  `com.apple.developer.kernel.extended-virtual-addressing` and
  `com.apple.developer.kernel.increased-memory-limit`.[17][18]
- The same dev-only screen as on Android (`src/mgspike/MgSpikeScreen.tsx`), opened when the app is
  launched with `-mgspike <config>`; the normal app otherwise.

**Result.** `pod install` and a Release simulator build of the whole Firstline app succeeded
(`xcodebuild ... -sdk iphonesimulator`, 3 min 19 s). In the iPhone 18 Pro simulator (iOS 27.3) the
app **loaded MedGemma 2 E4B and answered** the shipped specialty prompt and the look-first prompt on
3 Arabic cases, through the CPU backend: load 10.0 s, 6.5–8.1 s a suggestion, 4.0 s a flag, the same
first specialty and the same flag as the Pixel and the server on all three; the text was the
Pixel's, character for character. The simulator runs on
the Mac's CPU, so these are not iPhone speeds. The GPU backend was not tried in the simulator
(LiteRT-LM uses CPU on iOS unless asked[38]); on a real iPhone it is the first thing to measure.

**What it cost.** The app grows by the 50 MB framework (uncompressed; the App Store thins it per
device). The first load writes a 2.75 GB weight cache to the app's Caches folder, as on Android, so
the phone needs about 7.5 GB free.

## A TestFlight build behind a switch: what it needs

This is phase D1. It lets Kyle and internal testers run MedGemma on their own iPhones without
any server change, and without touching anyone else's experience.

1. **The module, as product code.** The Swift module above, renamed (`MedGemmaOnDevice`), with
   `load`, `run`, `unload`, `memory`; the Kotlin one beside it. One engine per phone, loaded on
   demand, unloaded when the app goes to the background or iOS warns about memory.
2. **The engine in the build.** A local pod with `CLiteRTLM.xcframework`, fetched by a script with
   the pinned sha-256 (it is 100 MB, so not in git). The release lane (`fastlane rock_beta`, which
   runs `pod install`) needs that script first, on the build Mac and in CI.
3. **Signing.** Turn on **Extended Virtual Addressing** and **Increased Memory Limit** for the
   `care.firstline` App ID (team RHPLRY9X9P) in Certificates, Identifiers & Profiles. Today it has
   only Associated Domains, In-App Purchase and Push Notifications (checked with `asc bundle-ids
   capabilities list`). Then reissue the App Store profile with match. The Fastfile's
   `verify_profile_capabilities!` stops the archive until the profile grants every key in
   `FajrEMR.Release.entitlements`, so a forgotten step fails early, not in review. Apple lists
   Extended Virtual Addressing as an App ID capability.[34] The increased limit is only granted on
   some device models; the app must work without it.[17]
4. **The model, never inside the app.** Apple's limit is 4 GB uncompressed for the whole app, and
   the file alone is 4.69 GB.[30] Three ways in, in the order they can ship:
   - **Import from Files** (the app already has a document picker): Kyle AirDrops the `.litertlm`
     from a Mac to the iPhone and picks it. No server work, so it can ship first. The app copies
     it into its own storage, checks the sha-256 the build knows, and deletes the copy on a
     mismatch.
   - **From the organisation's Firstline server** (D0's `GET /api/medgemma/model`, streamed from
     the object storage the server already has, resumable, with the sha-256): the normal path.
   - **Apple-hosted background assets**: TestFlight and App Store apps on iOS 26+ can have Apple
     host large asset packs separately from the build, up to 200 GB in total.[31][32] Then Firstline
     itself distributes the model, which brings the HAI-DEF duties: the terms to every user, the
     notice file, and a Health Regulatory Authorization "when applicable".[5] A decision for Kyle
     (question OD8), not a default.
5. **The switch.** Settings → **MedGemma on this phone (Beta)**, shown only when the phone has 8 GB
   or more and the build has the feature flag on (a TestFlight-only flag first, then the admin's
   "Phones may help" switch). Inside: import or download, "Preparing… (about 1 minute)", and **Try
   it**: pick one of your patients, run the specialty suggestion and the look-first flag on the
   phone, see the answer, the time and the memory. Nothing is posted to the server in D1.
6. **TestFlight itself.** Internal testers (up to 100 App Store Connect users) don't need Beta App
   Review; external testers may, for the first build.[33] A build can be tested for 90 days.[33]
   No upload was made from this run.
7. **Checks before it goes out.** An 8 GB iPhone (15 Pro or 16) and a 12 GB one (17 Pro): load
   time, first token, tokens per second on the GPU, memory, heat over 10 runs, and the app going to
   the background mid-answer. The answers on the 124 cases against the Pixel's.

Kyle needs an iPhone 15 Pro or later to test it.

## The file: size, download, storage, terms

- **Size:** 4.69 GB.[2] Free space needed: about 7.5 GB, because the first load writes a 2.75 GB
  cache beside it (measured on the Pixel's GPU and in the iOS simulator's CPU path).
- **Terms:** Google's file is gated behind the Health AI Developer Foundations terms on Hugging
  Face.[3] Anyone who passes it on must give each recipient a copy of the terms and a notice file
  ("HAI-DEF is provided under and subject to the Health AI Developer Foundations Terms of
  Use").[5] Settings shows the notice beside the download.
- **Where it comes from:** by default the organisation's admin downloads it once, accepting the
  terms, and puts it on the organisation's own Firstline server; phones fetch it from there (visit
  notes V9, question OD4). Without a server copy: see [Phones only](#phones-only-later-odj2).
- **How it reaches the phone:** opt-in per person, on Wi-Fi only, with the background downloader the
  app already ships, which pauses and resumes on both platforms.[26] The sha-256 is checked before
  first use; a mismatch deletes the file.
- **Android stores can't carry it either:** Google Play's AI packs are 1.5 GB each and 4 GB per app
  at most.[35]
- **Where it lives:** the app's own private storage, never shared storage. Android backups are
  already off (`allowBackup="false"`). On iOS, mark it excluded from iCloud backup.
- **Updates:** LiteRT-LM 0.21 can update only the changed parts of a `.litertlm` file.[1] Not tried.

## Memory: which phones

**Pixel 9a (8 GB RAM).**[21] Inside the app the model held **4.2–4.4 GB** (PSS), 3.5 GB of it
graphics memory, with Kyle's other apps in the background. Nothing was killed in 55 jobs in round 1
or 248 in round 2. Google recommends 12 GB+ phones for apps, to leave room for the OS and the
app.[2][4] So 8 GB works, with little room: check free memory before every load.

**iPhones.** Apple doesn't publish RAM; by Wikipedia's table: 12 GB in the iPhone 17 Pro, 17 Pro
Max, Air and 18 Pro; 8 GB in the iPhone 15 Pro, the 16 family, 17 and 17e; 6 GB or less before
that.[20] Google measured MedGemma 2 E4B on an iPhone 17 Pro's GPU: 1,433 tokens/s reading, 21.7
writing.[3] Extended virtual addressing is needed for any model over about 2 GB, or iOS ends the
app.[6][18]

**Smaller phones** (6 GB and under): server only. There is no medical E2B.[4] The general Gemma 4
E2B fits but left out a penicillin allergy in the visit-notes spike (visit notes F4); a smaller
general model for clinical suggestions would need its own gate (question OD3).

## Speed and battery, measured inside the app

Firstline release build (spike only, `com.fajremr.mgspike`) on the Pixel 9a, LiteRT-LM 0.21.0 on the
GPU, the **shipped** prompts built by `@firstline/shared/medgemma`. Round 1: 5 Arabic cases, then the
same 5 ten times. Round 2: all 124 cases, both prompts. Full tables:
[spike README](../../../../spikes/medgemma-on-device/README.md).

| | Pixel 9a, in the app |
| --- | --- |
| Load: first after install / later | 43–44 s / 6.4 s |
| Time to first token (specialty) | 1.8 s (1.7–2.3) |
| Reading / writing | 222 / 7.3 tokens/s |
| **Total per suggestion** | **10.3 s** median over 124; the React Native hop adds 10 ms |
| **Total per look-first flag** | **5.2 s** median over 124 (the prompt is longer, the answer 10 tokens) |
| Memory held (PSS peak) | 4.2–4.4 GB (3.5–3.7 GB graphics) |
| 124 cases × 2 prompts in a row | Two runs of 62 cases (16 min each), no slowdown; skin 26.0 → 38.4 °C, SoC up to 48 °C, GPU up to 77 °C; thermal status 0 and awake throughout |
| Energy | Charger 4.7 W running vs 0.8 W idle: ≈ 0.012 Wh a suggestion, ≈ 3 % of the battery for 50 (estimate on a 5,100 mAh battery[21]; the phone sat at its 80 % charge limit, so not measured unplugged) |
| Valid answers | All; the same answer on all 10 repeats in round 1 |

For comparison, Google's own numbers for the same file: Galaxy S26 Ultra GPU 1,138 / 17.2 tokens/s,
iPhone 17 Pro GPU 1,433 / 21.7.[3] Writing on the Pixel's GPU is less than half of those, which is
why a suggestion takes 10 s, not 4. The server (Mac mini, llama.cpp) took 1.9 s a suggestion and 0.65 s a flag on the same 124 cases s.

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
- **The phone builds the prompt from its own synced chart.** Both spikes prove the shared prompt
  builders and answer readers run unchanged inside the React Native bundle on both platforms. Still
  missing on the phone: the fingerprint. Today `fingerprintOf` lives in
  `apps/web/lib/medgemma/triageSpecialty.ts` and uses Node's `createHash`, which the phone's
  JavaScript engine (Hermes) doesn't have. Phase D0 moves it into `packages/shared/src/medgemma/`
  with a plain-JavaScript sha-256.
- **`modelBuild`** = the file's sha-256 + the LiteRT-LM version. The phone build passes the gate
  on its own before it goes on the approved list (J8, ODJ4).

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

## Phones only, later (ODJ2)

Some organisations will have a Firstline server (sync, charts) but **no model server**: no machine
with 6 GB to spare for MedGemma. Then the phones are the only runner. The design above already
allows it; what it needs:

- **The admin switch gets a third value.** `Phones may help`: Off · When the server is behind ·
  Always (ODJ2, now). Phones-only is "Always" with no model connected: J7's "behind" is always true,
  Suggest now stays greyed, and the batch claims nothing (J2 unchanged, it just has no runner).
- **Who runs which job.** The Firstline server still holds `medgemma_jobs` and hands out leases;
  it never runs the model. A phone claims only keys for charts it holds (J6). So the patients get
  suggestions from whichever phones of the staff who may open them are opted in and idle. Jobs no
  phone can reach stay open; the admin page says how many and how old ("23 waiting; no phone
  has helped for 2 hours").
- **Results sync up** the same way: `POST /jobs/result`, checked like a server answer, first valid
  wins. Offline answers (above) are the common case on missions.
- **The approved build** comes from the organisation's own settings (`org_reference`, synced): the
  admin approves a file's sha-256 once, after the gate (J8). With no model server there is no
  server-side run to compare against, so the gate result comes from Firstline's own published gate
  run for that exact file (the same sha-256).
- **Someone has to hold the file, without a server copy.** In order of preference:
  1. **The organisation's Firstline server as storage only.** Storing 4.7 GB in the object storage
     it already runs needs disk, not memory, so even a small server can do it. This is the
     default whenever there is a Firstline server at all.
  2. **Phone to phone.** One phone that has the file offers it to others nearby: AirDrop or
     Nearby Share between iPhones and Androids, or a "Share MedGemma" screen that serves the file
     over the local Wi-Fi. The receiving phone checks the sha-256 from `org_reference`, so it can't
     load a tampered file. This also covers missions with no internet at all.
  3. **Each person downloads it** from Hugging Face with their own account, accepting the terms
     themselves (the file is gated[3]); the app opens the page and then imports the file. Clumsy on
     a phone; for a few people only.
  4. **Apple-hosted asset packs** (iOS 26+) for iPhones, if Kyle accepts distributing the model
     himself (OD8).[31] Android has no store route at this size.[35]
- **What phones-only can't do:** Suggest now on the web for a patient no phone holds; the server's
  check on memory and its batch schedule; a second opinion. And phone writing speed (7–20 tokens/s)
  makes it a trickle: about 360 suggestions an hour per busy phone at 10 s each, if it stays on
  charger.

These need no new table either. New: the third switch value's wording, the waiting count, the
share screen, and the published gate result per file.

## How it shows

**Settings → MedGemma on this phone** (Profile → Settings, beside the voice models; only when the
phone has 8 GB or more and the feature is on):

```
MedGemma on this phone  (Beta)                                       [ ○ ]
  Suggests specialties for patients on this phone when your server is busy
  or you are offline. Only on Wi-Fi to download; runs while charging or above
  50 % battery, with the app open.
  Model: MedGemma 2 E4B · 4.7 GB
    Not on this phone · [Download on Wi-Fi] · [Import from Files] · needs 7.5 GB free
    Downloading 1.9 of 4.7 GB · [Pause]          (also in the tab-bar badge)
    Preparing… keep the phone on charger (about 1 minute)
    Ready · [Try it] · [Share with a phone nearby] · [Remove]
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
`model_build`, `server-info` flag, `GET /api/medgemma/model` from object storage; `fingerprintOf`
moves to shared with a plain sha-256. Can run beside D1.

**D1 – TestFlight build behind a switch (iPhone first).** Everything in [A TestFlight build behind
a switch](#a-testflight-build-behind-a-switch-what-it-needs): the Swift module, the engine pod with
its checksum script, the two capabilities on the App ID and a reissued profile, Import from Files
(then download once D0 is in), the Settings row and **Try it**, behind a TestFlight-only flag. No
job sharing. The Android module rides along behind the same flag (Kotlin 2.3+, API 26, OD7).
**Done when** Kyle runs the specialty suggestion and the look-first flag on his iPhone from Try it,
and the 8 GB and 12 GB iPhone numbers are in this doc.

**D2 – helper, app open:** the claim loop with J9's conditions (ODJ3); posting with an outbox; the
admin switch (Off · When behind · Always, ODJ2) and its table. The phone build passes the gate (J8,
ODJ4). **Done when** a phone on charger clears 20 waiting suggestions with the server stopped, and
restarting the server runs none again.

**D3 – offline suggestions** for patients registered on the phone (OD5), "Suggested on this phone".

**D4 – background window** (WorkManager with charging and unmetered network[23]; iOS
`BGProcessingTask` that requires power[24]), only if the GPU is usable there; stop at Android's
"moderate" thermal status.[25]

**D5 – more job types:** visit-notes drafts registered as jobs (J10); the brief once it passes.

**D6 – phones only** ([above](#phones-only-later-odj2)): "Always" with no model connected, the
waiting count, phone-to-phone sharing, published gate results per file.

## Open questions

Board **org-modules**, section "On-device MedGemma". OD1–OD7 are on the board; OD8–OD9 are new in
round 2 (written to the lead's file, not pushed from this run). Defaults first; the spikes used them.

| # | Question | Recommended default |
| --- | --- | --- |
| OD1 | Own module or `react-native-litert-lm`? | Our own small module on both phones |
| OD2 | Which phones? | 8 GB and up, free-memory check before each load |
| OD3 | Phones too small? | Server only |
| OD4 | Where does the file come from? | The organisation's Firstline server, on Wi-Fi, checksum |
| OD5 | Offline suggestions for patients registered on the phone? | Yes; posted when back online; the server doesn't run them again |
| OD6 | Does triage see where it ran? | Only on the phone that made it, until it syncs |
| OD7 | Newer Kotlin for LiteRT-LM? | Move to Kotlin 2.3+ in D1 |
| OD8 | Should Firstline itself distribute the model (Apple-hosted asset packs)? | Not now: Import from Files for the TestFlight build, the organisation's server after D0 |
| OD9 | Phones-only organisations: may phones share the file with each other? | Yes, checked against the approved sha-256 |

## Not verified

- A real iPhone: the Swift module ran only in the simulator, on the CPU; the iPhone speeds are
  Google's.[3] The GPU backend on iOS and the two entitlements on a signed build are untested.
- Battery unplugged, background running, a dozing screen (the earlier run saw 5× slower jobs then).
- `react-native-litert-lm` was read, not built.
- llama.rn inside the app was not built; its Pixel numbers come from the visit-notes spike (llama.cpp
  CLI, CPU).
- Phone-to-phone sharing and Apple-hosted asset packs were not tried.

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

[30] https://developer.apple.com/help/app-store-connect/reference/app-uploads/maximum-build-file-sizes — Apple: maximum build file sizes

[31] https://developer.apple.com/help/app-store-connect/manage-asset-packs/overview-of-apple-hosted-asset-packs — Apple: overview of Apple-hosted asset packs

[32] https://developer.apple.com/help/app-store-connect/reference/app-uploads/apple-hosted-asset-pack-size-limits — Apple: Apple-hosted asset pack size limits

[33] https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview — Apple: TestFlight overview

[34] https://developer.apple.com/help/account/reference/supported-capabilities-ios — Apple: supported capabilities (iOS)

[35] https://developer.android.com/google/play/on-device-ai — Android: Play for On-device AI (beta)

[36] https://github.com/google-ai-edge/LiteRT-LM/releases/tag/v0.21.0 — LiteRT-LM v0.21.0 release assets

[37] https://github.com/google-ai-edge/LiteRT-LM/blob/v0.21.0/Package.swift — LiteRT-LM Package.swift (v0.21.0)

[38] https://github.com/google-ai-edge/LiteRT-LM/blob/v0.21.0/swift/Config.swift — LiteRT-LM swift/Config.swift (v0.21.0)
