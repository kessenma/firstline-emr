# Research: MedGemma E4B on the phone, in the Firstline app

Status: research run with measured spikes, branch `docs/medgemma-on-device`. Round 1 (31 Dec 2026):
runtime, file, phones, the Pixel 9a measured inside the app. Round 2 (31 Dec 2026, after Kyle's board
answers): the iPhone path made concrete (Swift module built into the iOS app, run in the simulator),
what a TestFlight build behind a switch needs, phones-only organisations, and the phone's file
against the server's GGUF on 124 Arabic cases
([phone-vs-server-medgemma.md](phone-vs-server-medgemma.md)). Round 3 (31 Dec 2026, docs only, after
Kyle's OD1–OD11 answers): how others run this model on iPhones without Expo (LiteRT-LM, llama.rn,
MLX), where Firstline can host the file, and the D1 work order
([on-device-d1.md](../on-device-d1.md)). Nothing shipped. Builds on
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

Round 3, on the runtime (OD1): *"I've really been trying to dodge Expo as a dependency, but the
LiteRT module sounds easier to use since someone else is maintaining it and building the edge
cases. Can you do some more research about how folks are running this model on iPhones? Can't use
MLX from Apple?"* On hosting (OD4): *"Would it be possible to put the model behind the same central
site I'm using for docs and the push notification relay server?"* On OD8: *"should maybe explain
this somewhere; it's nice to limit my server load though."*

## The answer in six lines

1. Runtime: **open (OD12), recommended llama.rn**, which runs the server's own GGUF file in bare
   React Native, no Expo. A one-day check on Kyle's iPhone 15 Pro against `react-native-litert-lm`
   (Google's LiteRT-LM, measured on the Pixel and in the iOS simulator) decides. MLX is out: no
   Android, no React Native package, no simulator.
2. Phones: **8 GB and up** (Pixel 9a class, iPhone 15 Pro and later); smaller phones use the server
   only. The file (4.7–5.7 GB) never ships inside the app: a private Cloudflare R2 bucket holds it
   ($0 a month at this size, no egress fees), handed out by the push gateway.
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

## Decisions (round 3, Kyle's OD answers)

| # | Kyle's answer | Where it lands |
| --- | --- | --- |
| OD1 | Avoid Expo; a maintained package is welcome. Research how others run it on iPhones, MLX included | [Running it on an iPhone without Expo](#running-it-on-an-iphone-without-expo-round-3-od1); open as OD12 |
| OD2 | 8 GB and up, with a free-memory check before each load | D1 |
| OD3 | Server only for smaller phones. Gemma 4 E2B maybe later, after its own test; the beta stays MedGemma 2 E4B | D1 |
| OD4 | Asked whether the central server could host the file | [Where the file is hosted](#where-the-file-is-hosted-round-3-od4); open as OD13 |
| OD5 | Yes, offline suggestions for patients registered on the phone | D3 |
| OD6 | "On this phone" only on the phone that made it, until sync; admins see it in the record | D3 |
| OD7 | Kotlin 2.3+ in the first build phase | D1 |
| OD8 | Not now: Import from Files for TestFlight, then a server download; explain why | [Why the model isn't in the app](#why-the-model-isnt-in-the-app-and-why-that-spares-your-server-od8); admin page draft |
| OD9 | Phone to phone, checked against the approved fingerprint | D6 (and missions) |
| OD10 | Yes, turn both capabilities on and reissue the profile | D1, **after** the runtime choice (not done this round) |
| OD11 | An iPhone 15 Pro (8 GB, broken screen), to be plugged into the build Mac | D1 step 1. On 31 Dec `xcrun devicectl list devices` showed no iPhone (OD15) |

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
| **LiteRT-LM** (own module, or `react-native-litert-lm`) | Google's own 4.69 GB `.litertlm`, ready-made[3] | Kotlin API, stable; GPU over OpenCL[1][16] | Swift API, early preview; GPU over Metal[1][15] | Apache 2.0[27]; module MIT[6] | Android 23 MB native libraries, iOS 50 MB framework (arm64, measured) | Google; v0.21.0; runs in Chrome and Pixel Watch[1] | Round 2's pick; **close second** in round 3 |
| MediaPipe LLM Inference | – | – | – | – | – | Its page now forwards to LiteRT-LM (checked 31 Dec 2026)[13] | Superseded |
| llama.rn (llama.cpp, GGUF) | 5.65 GB GGUF, open download[14] | CPU; GPU (OpenCL) tested on Qualcomm Adreno 700+ only[8] | Metal[8] | MIT[28] | not measured | Active, 0.13.1[28] | **Recommended in round 3** (the server's file), pending the iPhone check |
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
(react-native-mmkv uses it too). Expo is only an optional peer:[7] bare React Native works. The
spike's own modules are about 200 lines each (Kotlin, Swift), with the same four calls: `load`,
`run(system, user, schema)`, `memory`, `unload`. Round 3 compares all of these with llama.rn and MLX
below.

## Running it on an iPhone without Expo (round 3, OD1)

Kyle: *"I've really been trying to dodge Expo as a dependency, but the LiteRT module sounds easier
to use since someone else is maintaining it and building the edge cases. Can you do some more
research about how folks are running this model on iPhones? Can't use MLX from Apple?"*

### The four ways

| | **llama.rn** (llama.cpp) | **react-native-litert-lm** | Our own LiteRT-LM module | MLX Swift (mlx-swift-lm) |
| --- | --- | --- | --- | --- |
| Needs Expo? | No. Bare React Native, New Architecture only (the app has it)[8] | No. Expo is an optional peer dependency;[7] bare setup is `pod install` plus two Android build lines[6] | No | No, but there is no React Native package: a Swift module of our own |
| Who maintains it | mybigday; 1,095 stars, 369k npm downloads in December, release 24 Dec[43][42] | One main author (162 of ~190 commits); 68 stars, 10k downloads in December, release 31 Dec[39][40][41] | Us (about 200 lines each in Kotlin and Swift; the engine is Google's) | Apple's ml-explore; 917 stars[47] |
| MedGemma 2 E4B file | **The server's GGUF** (Q4_K_M, 5.65 GB);[14] it vendors llama.cpp b13679,[44] which has the `gemma4` architecture | Google's `.litertlm` (4.69 GB)[3] | Google's `.litertlm` | Community MLX conversions, 5.1–5.2 GB at 4-bit;[48][49] Google publishes none |
| Same answers as the server | **Yes: the same file and the same engine family** | No: 85 % same first specialty ([phone-vs-server](phone-vs-server-medgemma.md)) | No (same file as the package) | No: a third file, scored on its own (one 4-bit conversion is much closer to the original than another[49]) |
| iPhone GPU | Metal[8] | Metal | Metal[15] | Metal |
| Android | Same package; on the Pixel 9a the CPU only (its GPU isn't an Adreno[8]) | Same package, GPU (OpenCL) | Same module, GPU (measured: 10.3 s a suggestion) | **None**: Apple only, so Android needs a second engine and file |
| Memory on an 8 GB iPhone | Weights memory-mapped, so iOS doesn't count them against the app (191 MB for Gemma 4 E2B on an iPhone 17 Pro[50]); for E4B, 2.7 GB of embedding tables stay on the CPU side and 3.1 GB go to Metal (measured on the Mac) | Memory-mapped too (497 MB for E2B[50]; 1.1 GB peak for E4B in our simulator run) | Same as the package | **All weights count**: about 4.2 GB for an E4B in Die Kartei, "at the very edge" of an 8 GB iPad's 4.5–5.5 GB |
| Speed (Gemma 4 E2B, iPhone 17 Pro, writing) | 38.8 tokens/s[50] | 61.1 tokens/s[50] | 61.1 | 49.1 tokens/s[50] |
| Heat and power | The most: about twice the average power of the others, and it keeps the least of its speed under sustained load (bench, E2B)[51] | The least energy per token on the bench's later, audited measure (0.147 J against MLX's 0.182)[51] | Same | Between |
| Extras | JSON schema → grammar, the same way the server's llama-server does it[8] | Memory check before load, pressure warnings, download with resume and sha-256[6] | What we write | What we write |
| Runs in the iOS simulator | Yes, on the CPU (not tried here) | Yes (the author tests there[6]) | Yes (round 2, 3 cases) | **No**: MLX needs a Metal GPU family the simulator lacks[45] |
| Upgrades it forces | `onlyBuiltDependencies` entry for its postinstall download (or build from source) | Nitro Modules 0.31 → 0.37[7] (and react-native-mmkv 4.1 → 4.3, which ships against Nitro 0.35); Kotlin 2.3 (OD7, already agreed) | Kotlin 2.3 | Swift Package in a CocoaPods app |

No one has published MedGemma 2 E4B or Gemma 4 E4B speeds on an iPhone 15 Pro. Google's own numbers
for the `.litertlm` are 1,433 / 21.7 tokens/s (reading / writing) on an iPhone 17 Pro.[3] The A17
Pro's memory is slower than the A19 Pro's (LPDDR5 against LPDDR5X[20]), so expect roughly
three-quarters of that: about 15 tokens/s with LiteRT-LM and about 10 with llama.cpp, so 5–8 s per
specialty suggestion. These are estimates; D1's first step measures them.

**Who runs it on iPhones today.** Google's AI Edge Gallery app (on the App Store, iOS 17+) has a
MedGemma 2 E4B demo built on the `.litertlm` file and LiteRT-LM.[52][53] An independent benchmark
(apple-silicon-llm-bench) compared MLX Swift, llama.cpp, LiteRT-LM and others on Gemma 4 E2B on an
iPhone 17 Pro.[50] On a 10-minute run unplugged, LiteRT-LM fell from 57.1 to 35.4 tokens/s and MLX
from 45.7 to 25.1.[50] An App Store search for "medgemma" (31 Dec 2026) found no app that runs
it on the phone.

**MLX, and how Die Kartei does it** (`~/ws/die-kartei`, read only). Die Kartei uses mlx-swift 0.31.6
and mlx-swift-lm 3.31.4 through Swift Package Manager
(`german-ai-flashcards/Services/MLXGenerationService.swift`, `LLMModelFactory.loadContainer`). Its
models are Kyle's own 4-bit MLX fine-tunes; the Gemma 4 E4B one is 5.18 GB on Hugging Face and
about 4.2 GB resident. It carries the increased-memory-limit entitlement and a memory governor
(`MemorySaver`, `MemoryBudget` = `os_proc_available_memory()` + footprint). Its own notes say E4B is
"at the very edge" of an 8 GB iPad (`docs/MEMORY.md`); its research notes put that iPad's budget at
about 4.5–5.5 GB (`research_notes/On device MoE models for iOS/ios_runtimes_and_memory.md`).
mlx-swift-lm now knows the Gemma 4 architecture,[46] and community MLX conversions of MedGemma 2
E4B exist,[48] so MLX *could* run it. It doesn't fit Firstline: no React Native package, no
Android, no simulator, a third file to check, and the whole model counted against an 8 GB
iPhone's memory, where llama.cpp and LiteRT-LM map it from the file.

### Recommendation: llama.rn, decided by a one-day check on Kyle's iPhone 15 Pro

1. **It runs the server's own file.** The phone's answers would be the server's, not 85 % of them.
   The gate the server's file passed then covers the phones (J8 becomes one check, not two),
   Firstline hosts one file (5.65 GB), and the phone-vs-server question goes away.
2. **No Expo, no Nitro upgrade.** Bare React Native on the New Architecture, which the app already
   uses.
3. **Maintained by others, at scale.** By far the most used of the options (369k downloads a
   month), released every few weeks, tracking llama.cpp.
4. **The memory works on 8 GB.** llama.cpp maps the file, as LiteRT-LM does, so the weights don't
   count against the app; MLX's would.
5. **What it costs:** speed and heat. On the iPhone roughly two-thirds of LiteRT-LM's speed and
   about twice the power (from the E2B benchmark); on the Pixel 9a the CPU only, about 16 s a
   suggestion instead of 10 (from the measured 40–43 / 6 tokens/s for llama.cpp on that phone).
   For a helper that runs while the phone is idle and charging (ODJ3), that is acceptable. If it
   isn't on Android later, LiteRT-LM can run there instead, at the price of a second file and gate.

**react-native-litert-lm is the close second**, and the better pick if speed and battery matter more
than identical answers: Google's own phone path, the fastest and leanest engine on the iPhone, and
the memory checks and resumable download already written. Its risks are one main maintainer (MIT,
so a fork stays possible) and the Nitro upgrade. Our own LiteRT-LM module stays as the plan B
if the package path is blocked.

**The deciding check (D1, step 1):** both packages in a dev build on the iPhone 15 Pro, the 124
Arabic cases with both shipped prompts, measuring load time, seconds per suggestion, memory, heat
over 10 minutes and agreement with the server. Pick llama.rn unless it is more than twice as slow
per suggestion as react-native-litert-lm, gets killed for memory, or overheats (thermal state
`serious`) within 10 minutes. This is the one open decision (OD12).

**Not measured this round:** neither package was built into the app. MLX can't run in the
simulator at all.[45] A llama.rn simulator run would only show what the Mac's llama.cpp already
shows (the GGUF loads in llama.cpp with the `gemma4` architecture), and it needed 5.65 GB on the
Mac's internal disk (the simulator couldn't read the external drive in round 2), which would have
pushed it under the 25 GB floor.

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
any server change, and without touching anyone else's experience. Written in round 2 for our own
LiteRT-LM module; with llama.rn or `react-native-litert-lm` (OD12), items 1 and 2 become "add the
package" (llama.rn downloads its prebuilt framework in a postinstall step, which pnpm runs only for
packages listed in `onlyBuiltDependencies`). The step-by-step version is the
[D1 work order](../on-device-d1.md).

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
   - **Through the organisation's Firstline server** (D0's `GET /api/medgemma/model`, a redirect to
     the central copy, resumable, with the sha-256): the normal path after D1.
   - **Apple-hosted background assets**: TestFlight and App Store apps on iOS 26+ can have Apple
     host large asset packs separately from the build, up to 200 GB in total.[31][32] It would send
     the model to every iPhone with Firstline, with the HAI-DEF duties for each.[5] Kyle: not now
     (OD8).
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
- **Where it comes from:** one central copy in a private Cloudflare R2 bucket; the phone asks its
  organisation's server, which asks the push gateway for a link signed for an hour
  ([Where the file is hosted](#where-the-file-is-hosted-round-3-od4), OD13). Until then, and for the
  TestFlight test, Import from Files (OD8). Without any server: see
  [Phones only](#phones-only-later-odj2).
- **How it reaches the phone:** opt-in per person, on Wi-Fi only, with the background downloader the
  app already ships, which pauses and resumes on both platforms.[26] The sha-256 is checked before
  first use; a mismatch deletes the file.
- **Android stores can't carry it either:** Google Play's AI packs are 1.5 GB each and 4 GB per app
  at most.[35]
- **Where it lives:** the app's own private storage, never shared storage. Android backups are
  already off (`allowBackup="false"`). On iOS, mark it excluded from iCloud backup.
- **Updates:** LiteRT-LM 0.21 can update only the changed parts of a `.litertlm` file.[1] Not tried.

## Where the file is hosted (round 3, OD4)

Kyle: *"Would it be possible to put the model behind the same central site I'm using for docs and the
push notification relay server? I should have excess space there? If not each org's admin could set
it up themselves, but that sounds like another step in a mountain of other steps for them."*

**The central server can't hold it as it is.** `hetzner-new` (178.104.93.199, Nuremberg) is a 2-core
ARM cloud server with 4 GB and a 38 GB disk (a CAX11[54]). It runs the docs, the site, the push
relay, the demo and the object storage at `s3.firstline.care` (RustFS, on the same disk). On 31 Dec
2026 the disk had **6.1 GB free** (83 % used); the GGUF is 5.65 GB, Google's `.litertlm` 4.69 GB. Its
traffic would be fine: Hetzner includes at least 20 TB a month for EU cloud servers,[54] about 3,500
downloads of the GGUF. Disk is the problem, and a 4.7–5.7 GB download competing with push delivery
on two cores is the second one.

| Option | Cost a month | Per 100 downloads (5.65 GB each) | Fits? |
| --- | --- | --- | --- |
| **Cloudflare R2**, private bucket, links signed for one hour | **$0**: 10 GB a month is free,[57] so one GGUF fits; both files (10.3 GB) cost under $0.01 | **$0**: no egress fees,[57] and 10 million reads a month free[57] | **Yes** |
| Hetzner Object Storage | €6.49 base, with 1 TB storage and 1 TB egress included[55] | €0 up to about 177 downloads a month, then about €0.57 (€1 per TB[55]) | Yes |
| `hetzner-new` itself (`s3.firstline.care` or a static folder) | €0 | €0 (within the 20 TB[54]) | **No**: 6.1 GB free |
| Hetzner Storage Box (BX11) | €3.20, 1 TB, unlimited traffic[56] | €0 | Poor: built for logins (SFTP, WebDAV), 10 connections at once[56]; phones would need a password or a proxy |
| Each organisation's own server (default until now) | €0 for Firstline | €0 | Yes, but one more setup step per organisation |
| Hugging Face, each person's own account | €0 | €0 | Clumsy on a phone: the file is gated[3] |

**Recommended: Cloudflare R2, handed out by the central push gateway.**

1. One private R2 bucket holds the model file, its `NOTICE` and the HAI-DEF terms. Not public: a
   public `r2.dev` address is for non-production traffic,[59] and an open link would hand the
   model to anyone without the terms.
2. The push gateway (`push.firstline.care`) already keeps a registry of Firstline installs with a
   key each (`apps/push-gateway`). It gets one new route: an install that has accepted the terms
   asks for the model and gets a link signed for one hour (R2 allows 1 second to 7 days[58]) plus
   the file's sha-256.
3. A phone asks its own organisation's server (`GET /api/medgemma/model`), which asks the gateway
   and redirects the phone to the signed link. The phone downloads from Cloudflare on Wi-Fi,
   resumes if cut off, and checks the sha-256.
4. Neither the central server nor the organisation's server carries the 5 GB. Each serves a
   one-line redirect.

The DNS for `firstline.care` stays at Namecheap: signed links use R2's own address, so no domain
has to move to Cloudflare. If Kyle prefers to stay with Hetzner, Hetzner Object Storage works the same way
for €6.49 a month (OD13).

### May Firstline host and pass on the file?

Yes, under conditions. The HAI-DEF terms allow anyone to "reproduce or Distribute copies of HAI-DEF
or Model Derivatives" if they meet all of these:[5]

- the use restrictions of section 3.2 go into the agreement that governs the use (Firstline's terms
  of use), as an enforceable provision, and users are told the model is subject to them;
- every recipient gets a copy of the HAI-DEF terms;
- "when applicable", a Health Regulatory Authorization is sought;
- modified files say so (Firstline's copy is unmodified);
- every copy comes with a `NOTICE` text file: "HAI-DEF is provided under and subject to the Health
  AI Developer Foundations Terms of Use found at
  https://developers.google.com/health-ai-developer-foundations/terms".

Section 3.2 forbids the uses in Google's prohibited-use policy, any use that could make a health
regulator deem Google a medical-device "manufacturer", and unlawful use.[5]

What that means in Firstline:

- **System Tools → MedGemma on phones** shows the terms, the restrictions and the notice once; an
  admin accepts for the organisation. Only then does the organisation's server get links.
- Firstline's own terms of use (and the organisation agreement, where there is one) carry the 3.2
  restrictions.
- The phone's Settings row shows the notice sentence and a link to the terms; the `NOTICE` file and
  the terms travel with the download.
- Whether Firstline needs a regulatory authorization anywhere is a question for Kyle's advisers,
  not this doc. This doc is not legal advice.

## Why the model isn't in the app, and why that spares your server (OD8)

Kyle asked for this in plain words, for the doc and for the admin page.

- **It's too big for the app.** Apple allows an iPhone app 4 GB in all;[30] MedGemma alone is
  4.7–5.7 GB. Google Play's limit is 4 GB too, with 1.5 GB per model pack.[35]
- **Apple could host it, but then Firstline would be giving Google's model to everyone who
  installs the app.** Apple's hosted asset packs (iOS 26 and later) would send it to every iPhone
  with Firstline on it,[31] most of which will never run MedGemma, and each would need the HAI-DEF
  terms. Kyle chose not to (OD8).
- **So it comes later, and only to phones that ask.** A person turns on **MedGemma on this phone**
  in Settings. In the TestFlight test the file comes from **Files** (AirDrop it from a Mac). After
  that, the phone downloads it on Wi-Fi from a link the organisation's server hands out (from
  Firstline's central copy, above), checks it, and keeps it in the app's own storage. One phone can
  also pass it to another nearby (OD9).
- **Why that spares your server.** A phone with the model answers the specialty suggestion and the
  look-first flag itself, for patients the person can open, while the phone is idle and charging.
  Each answer it sends back is a job the server's batch skips, and none runs twice. The server's
  part is a link, not the 5 GB file and not the model's work.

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
why a suggestion takes 10 s, not 4. The server (Mac mini, llama.cpp) took 1.9 s a suggestion and 0.65 s a flag on the same 124 cases.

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
  1. **Firstline's central copy** (R2, [above](#where-the-file-is-hosted-round-3-od4)), through
     the organisation's Firstline server, which only hands out the link. An organisation that
     wants its own copy can keep the file in the object storage it already runs (disk, not
     memory).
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
`model_build`, `server-info` flag, `GET /api/medgemma/model` (a redirect to a signed R2 link from
the push gateway, or the organisation's own object storage); `fingerprintOf` moves to shared with a
plain sha-256. Can run beside D1.

**D1 – TestFlight build behind a switch (iPhone first).** Work order:
[on-device-d1.md](../on-device-d1.md). Everything in [A TestFlight build behind
a switch](#a-testflight-build-behind-a-switch-what-it-needs): the Swift module, the engine pod with
its checksum script, the two capabilities on the App ID and a reissued profile, Import from Files
(then download once D0 is in), the Settings row and **Try it**, behind a TestFlight-only flag. No
job sharing. The Android side rides along behind the same flag (Kotlin 2.3+, API 26, OD7). The
runtime (OD12) is decided in its first step.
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

Board **org-modules**, section "On-device MedGemma". OD1–OD11 are answered
([Decisions, round 3](#decisions-round-3-kyles-od-answers)). New in round 3, written to the lead's
file (`on-device-q3.json`), not pushed from this run:

| # | Question | Recommended default |
| --- | --- | --- |
| OD12 | Which runtime on the phones? | llama.rn (the server's GGUF), unless the iPhone check shows it more than twice as slow as `react-native-litert-lm`, killed for memory, or overheating |
| OD13 | Where does Firstline keep the central copy? | A private Cloudflare R2 bucket, links signed by the push gateway |
| OD14 | The HAI-DEF conditions for passing the file on | Add the 3.2 use restrictions to Firstline's terms of use, an admin accepts the terms for the organisation, the notice travels with the file; regulatory question to Kyle's advisers |
| OD15 | Getting the iPhone 15 Pro onto the build Mac | Kyle plugs it in, unlocks it, trusts the Mac and turns on Developer Mode once |

## Not verified

- A real iPhone: the Swift module ran only in the simulator, on the CPU; the iPhone speeds are
  Google's.[3] The GPU backend on iOS and the two entitlements on a signed build are untested.
- Battery unplugged, background running, a dozing screen (the earlier run saw 5× slower jobs then).
- `react-native-litert-lm` was read, not built.
- llama.rn inside the app was not built; its Pixel numbers come from the visit-notes spike (llama.cpp
  CLI, CPU).
- Phone-to-phone sharing and Apple-hosted asset packs were not tried.
- Round 3 is reading, not building: neither llama.rn nor `react-native-litert-lm` was built into
  the app, no iPhone speed of E4B was measured (the iPhone 15 Pro numbers are estimates from
  Google's iPhone 17 Pro figures and an E2B benchmark), and MLX can't be tried in the simulator.
- R2 and the gateway route are a design; nothing was uploaded.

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

[39] https://api.github.com/repos/hung-yueh/react-native-litert-lm — GitHub API: react-native-litert-lm repository

[40] https://api.github.com/repos/hung-yueh/react-native-litert-lm/contributors — GitHub API: react-native-litert-lm contributors

[41] https://api.npmjs.org/downloads/point/last-month/react-native-litert-lm — npm downloads: react-native-litert-lm (Dec 2026)

[42] https://api.npmjs.org/downloads/point/last-month/llama.rn — npm downloads: llama.rn (Dec 2026)

[43] https://api.github.com/repos/mybigday/llama.rn — GitHub API: llama.rn repository

[44] https://unpkg.com/llama.rn@0.13.1/vendor/VERSIONS — llama.rn 0.13.1 vendor/VERSIONS

[45] https://github.com/ml-explore/mlx-swift/blob/main/Source/MLX/Documentation.docc/troubleshooting.md — mlx-swift troubleshooting

[46] https://github.com/ml-explore/mlx-swift-lm/blob/main/Libraries/MLXLLM/LLMModelFactory.swift — mlx-swift-lm LLMModelFactory.swift

[47] https://api.github.com/repos/ml-explore/mlx-swift-lm — GitHub API: mlx-swift-lm repository

[48] https://huggingface.co/nativ-community/medgemma-2-E4B-it-4bit — nativ-community MedGemma 2 E4B MLX 4-bit

[49] https://huggingface.co/Xylolabs/medgemma-2-E4B-it-MLX-4bit/blob/main/BENCHMARKS.md — Xylolabs MedGemma 2 E4B MLX benchmarks

[50] https://github.com/john-rocky/apple-silicon-llm-bench — apple-silicon-llm-bench README

[51] https://github.com/john-rocky/apple-silicon-llm-bench/blob/main/docs/results-iphone.md — apple-silicon-llm-bench iPhone 17 Pro results

[52] https://developers.googleblog.com/bringing-health-ai-to-the-edge-with-medgemma-2 — Google: Bringing health AI to the edge with MedGemma 2

[53] https://github.com/google-ai-edge/gallery — Google AI Edge Gallery README

[54] https://www.hetzner.com/cloud/cost-optimized — Hetzner Cloud cost-optimized servers

[55] https://www.hetzner.com/storage/object-storage — Hetzner Object Storage

[56] https://www.hetzner.com/storage/storage-box — Hetzner Storage Box

[57] https://developers.cloudflare.com/r2/pricing — Cloudflare R2 pricing

[58] https://developers.cloudflare.com/r2/api/s3/presigned-urls — Cloudflare R2 presigned URLs

[59] https://developers.cloudflare.com/r2/buckets/public-buckets — Cloudflare R2 public buckets
