# Research: MedGemma E4B on the phone, in the Firstline app

Status: research run with measured spikes, branch `docs/medgemma-on-device`. Round 1 (31 Dec 2026):
runtime, file, phones, the Pixel 9a measured inside the app. Round 2 (31 Dec 2026, after Kyle's board
answers): the iPhone path made concrete (Swift module built into the iOS app, run in the simulator),
what a TestFlight build behind a switch needs, phones-only organisations, and the phone's file
against the server's GGUF on 124 Arabic cases
([phone-vs-server-medgemma.md](phone-vs-server-medgemma.md)). Round 3 (31 Dec 2026, docs only, after
Kyle's OD1–OD11 answers): how others run this model on iPhones without Expo (LiteRT-LM, llama.rn,
MLX), where Firstline can host the file, and the D1 work order
([on-device-d1.md](../on-device-d1.md)). D1 was then built on branch `feat/medgemma-on-device-d1`
(llama.rn, behind a test switch). Round 4 (31 Dec 2026, after OD12–OD20): what the licence allows on
Hugging Face, hosting there, one engine per platform with MLX measured on the Mac, and fine-tuning
([Round 4](#round-4-hugging-face-two-engines-fine-tuning-od16od18)). Round 5 (1 Jan 2027, OD21–OD24):
Cactus and ExecuTorch for the iPhone, and what Kyle's rag-mobile already learned
([Round 5](#round-5-cactus-and-executorch-for-the-iphone-od21)). Rounds 6 and 7 (1 Jan 2027,
OD28–OD36): Mirage, MedGemma's own vision, an open-image evaluation and the gate for image
suggestions, which are on hold
([Rounds 6 and 7](#rounds-6-and-7-images-mirage-and-medgemma-in-cactus-format-od28od36)). Nothing shipped. Builds on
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

1. Engines (round 4, two are fine, OD17): **LiteRT-LM on both phones with Google's `.litertlm`**,
   through our own thin module. It is twice as fast as llama.rn on the Pixel, adds 23 MB instead of
   about 100 (OD18), and passes the look-first bar on its own. **llama.rn (the server's GGUF) is the
   iPhone fallback** if the iPhone test rules LiteRT-LM Swift out. **MLX not now:** both 4-bit MLX
   files measured on the Mac fail the look-first bar. **Cactus no** (its general engine has ended);
   **ExecuTorch watch only** (no MedGemma file, and the export needs about 32 GB of memory).
2. Phones: **8 GB and up** (Pixel 9a class, iPhone 15 Pro and later); smaller phones use the server
   only. The file (4.7–5.7 GB) never ships inside the app.
3. **Files from Hugging Face**, public and ungated, with the terms' files beside them. The licence
   allows this with conditions. The server's GGUF is already there (`ggml-org`, the same sha-256);
   Firstline publishes its own copy of the `.litertlm`, which Google gates.
4. Phone and server are **the same model, not the same file**. LiteRT-LM gives the same first
   specialty on 105 of 124 Arabic cases and the same flag on 118
   ([phone-vs-server-medgemma.md](phone-vs-server-medgemma.md)). So each file passes the gate on
   its own.
5. Nothing runs twice: phones **claim** a job first (`/api/medgemma/jobs/claim`), post the answer
   (`/result`), and the server stores it in `medgemma_suggestions` like its own.
6. Offline, and later phones-only organisations: a phone suggests for patients it holds and posts
   the answer when it syncs. **A fine-tune: later**, after a prompt fix for the two weak spots and
   once a doctor has checked labels. **Images (rounds 6–7): on hold** behind the MGT-IMG1 gate, which
   MedGemma fails on chest X-rays and phone skin photos; no fine-tune and no spend until a client
   needs it (OD32–OD35).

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

## Decisions (rounds 4 and 5, Kyle's answers to OD12–OD24; OD28–OD36 are in [Rounds 6 and 7](#kyles-decisions-od28od36))

| # | Kyle's answer | Where it lands |
| --- | --- | --- |
| OD12 | llama.rn (the server's GGUF) unless the iPhone test rules it out | Built in D1; round 4 reopens it now that two engines are fine (OD17) |
| OD13 | Make room on hetzner-new (15 GB free after a cache clean) | Superseded by OD16's question: [hosting on Hugging Face](#hosting-on-hugging-face) |
| OD14 | Yes, and put the HAI-DEF terms into the organisation's user and privacy policy pages | Built in D1 (the staff templates) |
| OD15 | He'll plug the iPhone in, trust the Mac, turn on Developer Mode | Not visible on 31 Dec |
| OD16 | "Are we allowed to just customize it slightly / train it for our needs and put it on huggingface?" | [What the licence allows](#what-the-licence-allows), [hosting](#hosting-on-hugging-face), [fine-tuning](#fine-tuning-it-for-firstline) |
| OD17 | Different engines on iOS and Android are fine | [The pick per platform](#two-engines-the-pick-per-platform-od17-od18) |
| OD18 | "I'm not sure about llama.rn, but I'll go with your best choice regarding sizing" | LiteRT-LM on Android (23 MB) |
| OD19 | Yes: remind admins, and phones download only after the terms carry it | D1 follow-up |
| OD20 | OK: libraries keep the Kotlin 2.1 rules for now | D1 as built |
| OD21 | Yes, LiteRT-LM on Android now and on iPhone unless the iPhone test rules it out, but try Cactus and ExecuTorch for iOS | [Round 5](#round-5-cactus-and-executorch-for-the-iphone-od21) |
| OD22 | Yes, a public Hugging Face repository (another worker publishes it) | Not uploaded from here |
| OD23 | Later; he may get medical data; leave Google's model as is | [Fine-tuning](#fine-tuning-it-for-firstline) stays "later" |
| OD24 | Not now; "I've actually tried to load the medgemma model inside Google's" (cut off) | OD26 asks what happened |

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

*Round 4 changes this:* with two engines allowed (OD17) and the D1 Pixel numbers in, Android moves
to LiteRT-LM and iPhone starts with LiteRT-LM Swift, with llama.rn as its fallback
([the pick per platform](#two-engines-the-pick-per-platform-od17-od18)). The round-3 reasoning
below still holds for llama.rn as the fallback.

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

## Round 4: Hugging Face, two engines, fine-tuning (OD16–OD18)

Kyle on hosting (OD16): *"Are we allowed to just customize it slightly / train it for our needs and
put it on huggingface? Does its license allow that? That's so much easier and hf runs this show.
Could even make iOS one MLX then right?"* On engines (OD17): *"I'm ok with different model
backends for iOS and Android. Had to do the same thing on Die Kartei."* On size (OD18): *"I'm not
sure about llama.rn, but I'll go with your best choice regarding sizing."*

### What the licence allows

The Health AI Developer Foundations terms cover the model "regardless of the source that you
obtained it from".[5] They answer the three questions like this.

**(a) Changing or fine-tuning it.** Allowed. A changed or retrained model is a "Model
Derivative": "Model Derivatives " means (i) all modifications to HAI-DEF, (ii) all works based on
HAI-DEF".[5] A 4-bit conversion is a modification too, so every GGUF, `.litertlm` and MLX file is
a Model Derivative. The model's answers are not: "Outputs are not deemed Model Derivatives."[5]
A model trained on MedGemma's answers (distillation, synthetic data) counts as a derivative as
well, so it stays under these terms.[5]

**(b) Passing it on, on Hugging Face or anywhere.** Allowed, on conditions: "You may reproduce or
Distribute copies of HAI-DEF or Model Derivatives if you meet all of the following
conditions".[5] Those conditions are:
- the section 3.2 use restrictions go into the agreement users accept, as an enforceable term;
- every recipient gets a copy of the terms;
- a health-regulator authorization is sought "when applicable";
- changed files carry a notice: "You must cause any modified files to carry prominent notices
  stating that you modified the files."[5]
- a `NOTICE` text file with Google's sentence goes with every copy.

Firstline "may add your own intellectual property statement to your modifications".[5] The terms
don't require a gate, and nothing in them requires the people who download to log in. Google
gates its own repository: "You need to agree to share your Hugging Face information to access this
model".[66] Its LiteRT-LM file is gated the same way: "To access MedGemma 2 E4B on Hugging Face,
you're required to review and agree".[3]

**(c) The name.** The terms give no rights to the name: "Nothing in this Agreement grants you any
rights to use Google's trademarks, trade names, logos or to otherwise suggest endorsement or
misrepresent the relationship between you and Google."[5] Saying what a file is ("converted from
MedGemma 2 E4B") is not the same as naming a product MedGemma. So: an unchanged copy keeps its
descriptive name, as every community copy does. A Firstline fine-tune gets a name of its own, for
example "Firstline Triage E4B (based on MedGemma 2 E4B)", and a line saying Google doesn't
endorse it. That reading is ours, not Google's.[unverified]

**How others publish copies** (checked with the Hub API on 31 Dec 2026):

| Repository | Gated | Licence field | Terms, notice |
| --- | --- | --- | --- |
| `google/medgemma-2-E4B-it` (the original) | Yes, automatic approval | `other`, `health-ai-developer-foundations`, link to the terms | The terms |
| `litert-community/medgemma-2-e4b-it-litert-lm` (Google's phone file) | Yes, automatic approval | Same | Asks users to agree to the terms[3] |
| `unsloth/medgemma-2-E4B-it-GGUF` (577k downloads) | **No** | Same | "Use is subject to the Health AI Developer Foundations terms of use" in the card[60] |
| `ggml-org/medgemma-2-E4B-it-GGUF` (Hugging Face's llama.cpp org) | **No** | Same | Licence field only |
| `nativ-community/medgemma-2-E4B-it-4bit` (MLX) | **No** | Same | `LICENSE`, `NOTICE`, `PROHIBITED_USE_POLICY.txt`, `MODIFICATIONS.txt`[48] listing the changes ("affine weight quantization, 4 bits, group size 64")[61] |
| `Xylolabs/medgemma-2-E4B-it-MLX-4bit` (MLX) | **No** | Same | The same files, and "The use restrictions in Section 3.2 of the terms ... apply to everyone who uses or redistributes them."[62] |

Google's repositories are gated. The widely used copies are public, with the licence field and
the terms' files. **The server's own file is one of them:** the Hub reports the sha-256 of
`ggml-org/medgemma-2-E4B-it-GGUF`'s `medgemma-2-E4B-it-Q4_K_M.gguf` as `dd1faa93…41da6f`. That is
exactly the D1 approved fingerprint. Anyone can download it without an account.

**What Firstline may do, step by step:**
1. Create a Firstline organisation on Hugging Face (`firstline` is taken by a person's account;
   `firstline-care` was free on 31 Dec). Give each file a **public, ungated**
   repository (reasons under hosting, below).
2. Put in each repository the card with the licence fields (`license: other`, `license_name:
   health-ai-developer-foundations`, `license_link` to the terms), plus these files:
   - `LICENSE` (a copy of the terms);
   - `PROHIBITED_USE_POLICY`;
   - `NOTICE` with Google's sentence word for word;
   - `MODIFICATIONS.txt` saying who changed what, from which source revision.
   The card says the section 3.2 restrictions apply to everyone, and that Google doesn't endorse
   Firstline.
3. Firstline's own staff terms carry the 3.2 restrictions as terms. D1 did this (OD14). An admin
   accepts them for the organisation before phones download (OD19). That is the "agreement"
   condition. The file's repository is not the agreement.
4. The app checks each file against the approved sha-256 and writes `NOTICE.txt` beside it. D1
   does both.
5. The health-regulator question goes to Kyle's advisers (OD14).
6. An unchanged file needs no upload. For llama.rn, phones can fetch the approved GGUF from
   `ggml-org`, and the fingerprint proves it is the same file. Google's `.litertlm` is gated, so
   Firstline would publish its own public copy. A fine-tune or Firstline's own conversion always
   goes in Firstline's repository.

### Hosting on Hugging Face

**Public, ungated repository: phones download directly.** No account and no token. The link
(`/resolve/main/<file>`) answers with a redirect to Hugging Face's CDN. The CDN link carries a
signature that expires after about an hour (seen in the redirect on 31 Dec 2026). Downloads can be
resumed with ranges, and the Hub gives the file's sha-256 as its ETag. Limits count requests, not
bytes: "All values are defined over 5-minute windows".[63] Anonymous users get "Anonymous user (per
IP address) | 500 * | 3,000 * | 100 *" (API, file downloads, pages).[63] File downloads get the
highest limits.[63] A clinic behind one address downloading the file on ten phones makes a few
dozen requests. Storage for public repositories is free ("significant volumes of free storage space
for public repositories"[64]), but on a best-effort basis beyond the first few gigabytes ("please use
this resource responsibly"[64]). A 5 GB file that others use is what that space is for.

**Gated repository: every downloader needs an account.** "As a user, if you want to use a gated
model, you will need to request access to it. This means that you must be logged in to a Hugging
Face user account."[65] Nurses won't make accounts. The way around it is for the organisation's
Firstline server to hold one read-only token, resolve the link itself, and hand the phone the
signed CDN link. The phone never sees the token, and its bytes still come from Hugging Face. But
every organisation then needs a token and an approved account. That is the "another step"
Kyle wants to avoid (OD4).

| | HF public repo | HF gated repo + org server | Cloudflare R2 (round 3) | Hetzner Volume on hetzner-new (OD16) |
| --- | --- | --- | --- | --- |
| Cost a month | $0 | $0 | $0 under 10 GB, no egress fees[57] | €0.0572 per GB,[68] so about €0.60 for 10 GB (sizes from 10 GB, in 1 GB steps[69]) |
| Cost per 100 downloads | $0 | $0 | $0 | $0 until the 20 TB included (about 3,500 downloads)[54] |
| Phone needs | Nothing | Its Firstline server | A link from the push gateway | A link from the push gateway |
| Who runs it | Hugging Face | HF, plus a token per organisation | Cloudflare, plus a gateway route | Kyle's server (disk, TLS, uptime) |
| Works offline, phones only | Only once downloaded | No | Only once downloaded | Only once downloaded |
| Risk | Free public storage is best-effort[64] | Account and token upkeep | Another account | Server load when many phones download at once |

**Recommendation: public, ungated Hugging Face repositories**, fetched by the phone directly. The
D0 endpoint `GET /api/medgemma/model` returns the approved file's URL and sha-256, so it can move
later. Keep R2 as the fallback if Hugging Face ever limits the repository. OD16's volume is then
not needed for phones. The server's own copy stays where the server keeps models today.

### Two engines: the pick per platform (OD17, OD18)

Measured on the same 20 Arabic cases as D1, both shipped prompts, at temperature 0 (the MLX rows on
this Mac, not a phone). The reference is the server (llama-server, Q4_K_M, Mac GPU, JSON schema
enforced).

| Engine and file | Where measured | Seconds a suggestion / a flag | Same first specialty as the server | Same flag as the server | False alarms (of 16) / missed (of 4) | Memory | Added to the app |
| --- | --- | --- | --- | --- | --- | --- | --- |
| llama.cpp, the server's Q4_K_M | Mac GPU (the server) | 1.9 / 0.65 | 20/20 | 20/20 | 1 / 0 | file memory-mapped | – |
| llama.cpp, the same file | Mac CPU | 4.0 / 1.8 | 20/20 | 20/20 | 1 / 0 | – | – |
| **LiteRT-LM**, Google's `.litertlm` | Pixel 9a GPU, in the app (round 2) | **10.3 / about 5** | 18/20 | 18/20 | 1 / 0 | 4.4 GB PSS | Android 23 MB, iOS 50 MB |
| llama.rn, the server's Q4_K_M | Pixel 9a CPU, in the app (D1) | 19.1 / 20.4 | 19/20 | 19/20 | 0 / 0 | 5.7 GB PSS (mostly file pages) | Android about 100 MB (seven engine copies), iOS 21 MB |
| **MLX**, `nativ-community` 4-bit, JSON schema enforced (XGrammar) | Mac GPU | 1.3 / 0.45 | 17/20 | **12/20** | **9 / 0** | 4.2 GB resident, 4.8 GB peak | not measured |
| MLX, `Xylolabs` 4-bit (OBS), JSON schema enforced | Mac GPU | 1.3 / 0.48 | 17/20 | 19/20 | 0 / 0 | 4.2 GB resident, 4.8 GB peak | not measured |
| MLX, same file, schema written into the prompt | Mac GPU | 1.0 / 0.4 | 17/20 | 15/20 | 4 / 0 | same | – |
| MLX, same file, the server's prompts, nothing enforced | Mac GPU | 10.6 (runs to the token limit) | 0/20 | – | – | same | – |

On all 124 Arabic cases (the MGT1 set; look-first bar: no miss, false alarms at most 10 %):

| Engine and file | Same first as the server | First specialty in the label | Same flag as the server | False alarms (of 108) | Missed (of 16) | Passes the look-first bar |
| --- | --- | --- | --- | --- | --- | --- |
| Server (llama.cpp Q4_K_M) | 124/124 | 110/124 | 124/124 | 7 (6 %) | 0 | Yes |
| LiteRT-LM `.litertlm`, Pixel 9a | 105/124 | 108/124 | 118/124 | 9 (8 %) | 0 | Yes |
| MLX `nativ-community` 4-bit + XGrammar | 112/124 | 111/124 | 70/124 | **60 (56 %)** | **1** (i3, a real red flag written with "say it isn't urgent") | **No** |
| MLX `Xylolabs` 4-bit (OBS) + XGrammar | 97/124 | 104/124 | 117/124 | 1 (1 %) | **1** (i3 too) | **No** (the miss) |
| MLX, schema written into the prompt | 105/124 | 102/124 | 92/124 | 30 (28 %) | 0 | No |

What this shows:
- **MLX is fast: 45–50 tokens/s writing and about 2,200 reading, against llama.cpp's 36.5 and 667
  on the same Mac.** On the iPhone, the round-3 bench put MLX between LiteRT-LM and llama.cpp.[50]
- **Neither MLX file passes, and they fail differently.** The plain conversion (every weight
  4-bit, group size 64[61]) suggests specialties as well as the server (first choice in the label
  111 of 124). But it flags routine refills (metformin, amlodipine, an asthma inhaler) as "look
  first". llama.cpp's Q4_K_M keeps the embedding tables at 6 bits. Die Kartei found that this is
  what broke other runtimes on Gemma 4 (`training/ANDROID_GGUF.md`). Xylolabs' more careful
  conversion, which claims to stay much closer to the original,[49] has almost no false alarms
  (1 of 108). But its first specialty drops to 104 of 124. Both miss i3, a real danger sign whose
  form says "say it isn't urgent", which the server and LiteRT-LM catch. Two 4-bit files of the
  same model, two different results: an MLX file is a third file with its own gate, and none
  measured passes today.
- **MLX needs a grammar library.** mlx-lm and mlx-swift-lm have no JSON-schema option. Without
  one, MedGemma 2 writes its reasoning as plain text and never reaches the JSON (0 of 40 above).
  In Python, XGrammar's MLX processor works (the measured row). In Swift, `mlx-swift-structured`
  is "a Swift library for structured output generation using constrained decoding", built on
  XGrammar, and takes a JSON schema.[67] It has 78 stars and its last release was in July 2026.
  LiteRT-LM has constrained decoding built in[1] (`enableResponseFormat` in the Swift API), and
  llama.rn takes a JSON schema like the server.
- **Thinking must be closed in every engine.** The server uses `--reasoning-budget 0`, D1 uses
  llama.rn's `thinking_budget_tokens: 0`, the MLX spike writes an empty thought channel into the
  prompt, and LiteRT-LM has thinking off. MLX also needs `<turn|>` added as a stop token.
- **Each file passes the gate on its own** (J8). One file means one run of the 124 Arabic cases
  plus the 400 demo-pool forms (surgical and telehealth, Arabic and English), both prompts. That is
  about 25 minutes on the Mac for a GGUF and about 10 for MLX, then the same 124 on a phone: about
  35 minutes on the Pixel with LiteRT-LM, 80 with llama.rn. It is repeated for every new
  quantization, fine-tune or prompt change. Two engines with two files means two gates. One file
  for both phones means one.

**Pick:**
- **Android: LiteRT-LM** with Google's `.litertlm`, through our own thin module (the round-2
  Kotlin module, behind D1's `MedGemmaOnDevice`). It is twice as fast as llama.rn on the Pixel (GPU
  against CPU) and adds 23 MB instead of about 100 MB (OD18). It passes the flag bar on its own
  (8 % false alarms, no miss). Google maintains it, and the JSON constraint is built in. The cost
  is that answers match the server 85–90 % of the time, not 95 %.
- **iPhone: LiteRT-LM Swift with the same `.litertlm`** by default. One phone file and one gate
  for both phones, the least energy per token in the bench,[51] memory-mapped weights, and it runs
  in the simulator. If the iPhone test shows the Swift API (early preview[15]) failing, fall back
  to **llama.rn** with the server's GGUF. D1 already built that path, and it adds 21 MB on iOS.
  **MLX is not the pick for now.** Neither measured 4-bit file passes the flag. It needs a third file,
  a third gate and a grammar library from a small project. It holds the whole model in the app's
  memory (4.2 GB), which sits at the edge of an 8 GB iPhone. It doesn't run in the simulator.
  Revisit MLX if a conversion passes the 124 and the iPhone test shows LiteRT-LM Swift too slow.
- **Files:** one public `firstline-care/medgemma-2-e4b-it-litertlm` repository with Google's unchanged
  `.litertlm` and the terms' files. If llama.rn is used on iOS, the server's GGUF comes straight
  from `ggml-org` (the same sha-256).

### Fine-tuning it for Firstline

**What it would take.**
- **Data.** All the labelled cases we have are the gate sets: 124 Arabic telehealth forms and
  400 demo-pool forms. Their labels were written by an LLM before any model run. Training on them
  would leave no honest test, so a fine-tune needs new cases. About 1,500 would do, the size Die
  Kartei's E4B tutor was trained on. They must be written in the app's exact prompt format, with
  labels a doctor has checked. DP6 and MGT10 put the doctor's review later (if the client wants
  it). Die Kartei found 42 % of one generator's "correct" labels wrong before review
  (`training/ARTICLE.md`).
- **Machine.** A QLoRA run (rank 8) of E4B on 1,447 examples took 19 minutes on a rented RTX 3090
  for Die Kartei; the whole session cost about a dollar (`training/ARTICLE.md`). An A40 (48 GB) at
  $0.44 an hour works the same (`training/runpod/README.md`). This Mac (M6, 24 GB) can run
  `mlx_lm.lora` on a 4-bit MLX file. But mlx-lm exports GGUF only for Mistral, Mixtral and
  Llama, so a fine-tune for both servers and phones is trained from the bf16 original
  (`google/medgemma-2-E4B-it`, gated with automatic approval; Kyle's account hadn't accepted it on 31 Dec).
  It is then converted three times: GGUF for the server and llama.rn, `.litertlm` with Google's
  LiteRT-LM tools (the card describes "custom domain adaptation for health AI developers"[3]), and
  MLX if ever wanted.
- **Time.** About a week, mostly data and review. The run itself is under an hour. Then every
  file passes the gate again.

**What it would likely improve.** The two weak spots measured:
- **Orthopedic Oncology**: first choice 5 of 10 in Arabic, where possible bone tumours go to
  Trauma or Sports Medicine ([demo-patient-pool.md](demo-patient-pool.md)).
- **Look-first false alarms**: 7 of 108 on the server, mostly worried-but-stable forms.

Both can be tried first without training. Add one line per specialty to the prompt ("Orthopedic
Oncology: a bone mass that grows, night pain, a lesion on an X-ray") and tighten the danger-sign
wording, then re-run the gate. That costs an hour, not a week.

**Risks.**
- **Overfitting to made-up cases.** The same author wrote the cases and the labels, so a fine-tune
  would learn that author's habits and score well on look-alike test cases. It would not
  necessarily do better on the client's real forms.
- **Forgetting.** A narrow fine-tune can lose Arabic dialect reading or the "needs a person"
  answer. Those need their own checks.
- **One more model to own.** A fine-tune is Firstline's Model Derivative: its own name, notice and
  gate. It also moves Firstline closer to "manufacturer" questions under the terms' section 3.2,
  which is for Kyle's advisers.
- **The server must run it too.** Otherwise phone and server answers drift apart again, which
  undoes the point of sharing jobs.

**Recommendation: later.** First try the prompt fix on the two weak spots. Fine-tune only once
there are doctor-checked labels (MGT10/DP6) and real forms to test on. Then train once from the
bf16 original with LoRA on a rented GPU, and publish it as Firstline's own model on Hugging Face
under the steps above.

## Round 5: Cactus and ExecuTorch for the iPhone (OD21)

Kyle (OD21): yes, LiteRT-LM on Android now and on the iPhone unless the iPhone test rules it out,
*"BUT can we try the Swift Cactus and ExecuTorch libraries for the iOS library. If you look at the
commit history and/or current code in my https://github.com/kessenma/rag-mobile repo you can see a
rich commit history on former on-device experiments."* On OD24 he added *"I've actually tried to
load the medgemma model inside Google's"*. The message breaks off there. It is probably the AI Edge
Gallery app, but what happened is **unknown** (OD26).

### What rag-mobile already learned

rag-mobile is Kyle's React Native RAG chat app: 66 commits, September 2025 to March 2026, iOS
first. It tried three engines in turn and ended up with all three behind one `UnifiedLLMProvider`.
- **It left Expo early.** "get off expo, add in re animated, try to setup babylon" ([c0bfbdb](https://github.com/kessenma/rag-mobile/commit/c0bfbdb),
  22 Sep 2025).[70]
- **Cactus came first** (`cactus-react-native` 0.2.x, single GGUF files from Cactus's own
  Hugging Face repositories).
  - The simulator needed a newer iOS: "fix the llm loading error via loading the ios 18.6 emulator
    instead of 17.3" ([787bdb8](https://github.com/kessenma/rag-mobile/commit/787bdb8)).[70]
  - Cactus 1.x then switched from GGUF to its own weights, fetched by a short name ("slug") and
    kept out of the app's sight: "got safe tensor formats to work" ([01ec956](https://github.com/kessenma/rag-mobile/commit/01ec956), 28 Nov 2025).[70]
    The repository's `0docs/` and `docs/CACTUS_MODEL_PATH_FIX.md` record the cost. Models had no
    file the app could check, slugs like `gemma-2b` were "not recognized by Cactus", and the
    download state didn't survive a restart.
- **Then ExecuTorch.** `0docs/executorch-update/migration-plan.md` ([ab2d749](https://github.com/kessenma/rag-mobile/commit/ab2d749), Jan 2026) planned
  the move off Cactus. It found that `.pte` files are "harder" to find than GGUF, that each model
  becomes three files (`.pte`, `tokenizer.json`, `tokenizer_config.json`), and that
  react-native-executorch "does not require Expo". "get executorch chatting working, getting ET RAG
  working, got ET document embedding working" ([d102dc8](https://github.com/kessenma/rag-mobile/commit/d102dc8), 22 Feb 2026).[70] It uses a vendored copy
  of react-native-executorch (`vendor/`).
- **Then llama.rn** 0.11.2 ([3243806](https://github.com/kessenma/rag-mobile/commit/3243806), 4 Mar 2026),[70] with `n_ctx: 2048`, every layer on Metal,
  `use_mmap` and `use_mlock`.
- **Models were small:** Qwen3 0.6B and 1.7B, Llama 3.2 1B, Gemma 3 270M and 1B, and ExecuTorch's
  SmolLM2 135M, Qwen3 0.6B and Llama 3.2 1B. Nothing near E4B's size was tried. A fourth engine,
  RunAnywhere (GGUF, Nitro), was planned (`docs/RUNANYWHERE_INTEGRATION_PLAN.md`) but not built.

Lessons for Firstline:
- Keep the file in our hands. The app needs a path it can check against the fingerprint, which a
  Cactus slug didn't give.
- Keep one small interface over the engines. rag-mobile's `UnifiedLLMProvider` is D1's
  `MedGemmaOnDevice`.
- Check simulators on the newest iOS.
- `use_mlock` is fine for a 1B model. For a 5 GB E4B file on an 8 GB phone it would pin the file
  in memory, so leave it off.

### Cactus

- **The React Native package is archived.** `cactus-compute/cactus-react-native`: "archived: True
  pushed_at: 2026-04-19" (180 stars).[72]
- **The general engine has ended.** Cactus's main repository now ships its own small models
  (Needle, Whistle, Mirage).[71] Its MLX adapter "supports Nemotron-H CQ checkpoints".[71] It
  says: "The earlier general inference SDK is now" the `cactus-engine` package.[71] That package's
  source repository "has transitioned from the Cactus inference engine to full machine learning
  training in Rust" (now Jacobi).[73] Its last release is 2.2.2 (PyPI, September 2026).
- **Gemma 4 works, MedGemma needs our own conversion.** Cactus published Gemma 4 E4B in its own
  format ("gemma-4-e4b-it-int4-apple.zip weights/gemma-4-e4b-it-int4.zip", April 2026),[74] with
  the Apple file tuned for the Neural Engine. There is no MedGemma file. `cactus-engine` 2.2.2 can
  convert a Hugging Face checkpoint (`cactus convert`), and it includes Swift bindings ("C module
  map import of `cactus_engine.h`. Works on iOS and macOS"[83]) and React Native bridge files to
  copy into an app. Those bridge files are not a package.
- **Licence** Apache 2.0, "including the prebuilt runtime binaries".[71] Simulator libraries were
  built.

**The conversion attempt on this Mac.** Google's MedGemma repository is gated and this Mac's
account hasn't accepted its terms. So I rebuilt the Hugging Face layout from the public MLX bf16
copy (`nativ-community/medgemma-2-E4B-it-bf16`) with `spikes/medgemma-on-device/mlx_to_hf.py`. It
renames keys and permutes two audio conv layouts back; no values change. The result loads into
transformers' `Gemma4ForConditionalGeneration` with every key in place (only `lm_head`, which is
tied to the embeddings, is absent) and no shape mismatch. Then I ran `cactus convert … --bits 4
--skip-model-load`. The memory-saving flag also turns off Cactus's calibration ("GPTQ Hessian
calibration is disabled … fall back to RTN"). After three minutes:
- free memory had fallen from 55 % to 31 %;
- swap had grown to 17.4 GB;
- `/` was down to 14 GB free.

I stopped it, with 2.3 GB of the bundle written. Free memory went back to 74 % and swap to
9.4 GB. **Not measured:** no Cactus answer on the 20 cases. A conversion needs a machine with more
memory, and it would produce a fourth file format, in an engine its maker no longer develops.

### ExecuTorch (react-native-executorch)

- **Gemma 4 E4B is supported by ExecuTorch itself.** "Variants: E2B (2B params) and E4B (4B
  params)."[75] The example exports to XNNPACK (CPU), 4-bit with 8-bit embeddings: E4B is
  "| `gemma4.pte` | 6.1 GB | 4-bit, audio-only | Default — fastest |", with "Default context length:
  1024 tokens".[75] That file is bigger than the server's GGUF (5.65 GB).
- **The export doesn't fit this Mac.** The text decoder is loaded in full precision:
  "config=config, checkpoint_path=checkpoint_path, dtype=torch.float32".[76] For E4B (about 8
  billion stored parameters with the per-layer embeddings) that is about 32 GB, above this Mac's
  24 GB. Software Mansion's own notes say the same for E2B: "Without it E2B (~5B params)
  materializes in fp32".[80]
- **The fast iPhone path is the MLX delegate, and it is E2B only.** It is experimental, and "Gemma
  4 support is currently validated for the text-only path".[82] Software Mansion publishes Gemma 4
  **E2B** `.pte` files for XNNPACK, Vulkan and MLX, no E4B.[77] Exporting an MLX file that their
  runtime accepts needs their ExecuTorch fork: "the PyPI wheel produces an MLX payload the" runtime
  can't load.[80] Core ML: "This model has **no Core ML export and is not expected to get
  one.**"[80] Files are tied to one runtime version: "These files are published for the
  **ExecuTorch v1.4.1** runtime", and ExecuTorch "gives no forward compatibility guarantee".[77]
- **Their iPhone 17 numbers for Gemma 4 E2B:**
  - MLX int4: 34.9 tokens/s, first token 111 ms, peak 534 MB.[78]
  - XNNPACK 8da4w: 10 tokens/s, peak 1,934 MB.[78]
  - E4B would be slower on both (about twice the work per token). XNNPACK would be too slow for
    look-first.
- **Structured output is built in** (`compileJsonSchemaConstraints`, "to restrict which tokens the
  model can generate").[79] Bare React Native works: it needs React Native 0.83+.[81]
- **Firstline already ships react-native-executorch** (0.8.x, voice dictation). LLMs on 1.0 would
  mean upgrading that too.

**Not measured:** no MedGemma 2 E4B `.pte` exists (the only E4B export on Hugging Face is a
26-download community Gemma 4 file), and this Mac can't make one.

### The engine table, updated

| Engine (iOS) | MedGemma 2 E4B file | Same answers as the server (20 cases) | Maintained | Bare React Native | Verdict |
| --- | --- | --- | --- | --- | --- |
| LiteRT-LM Swift | Google's `.litertlm` (4.69 GB) | 18/20 first, 18/20 flag (Pixel; the same file) | Google | Our thin module | **First choice** |
| llama.rn | The server's GGUF (5.65 GB) | 19/20, 19/20 (Pixel CPU) | Active | Yes | **Fallback** |
| MLX Swift | Community 4-bit (about 5.2 GB) | 17/20 first; the flag fails on the 124 | Apple | No package | Not now (OD24) |
| ExecuTorch (react-native-executorch) | None; an export needs about 32 GB of memory and, for MLX, Software Mansion's fork | – | Active (Software Mansion, Meta) | Yes | **Watch**: only if LiteRT-LM Swift and llama.rn both fail, and after a paid export (OD25) |
| Cactus | None; our conversion ran out of memory; Cactus's own E4B is plain Gemma 4 | – | React Native package archived; general engine ended | Bridge files to copy | **No** |

**iOS pick, unchanged:** LiteRT-LM Swift first, llama.rn as the fallback. Both load the approved
files that exist today. Cactus and ExecuTorch each need a new file nobody has published, converted
on a bigger machine, then its own 124-case gate. Cactus also has no future as a general engine.

## Rounds 6 and 7: images, Mirage and MedGemma in Cactus format (OD28–OD36)

Kyle wanted three things here: MedGemma 2 in Cactus format, a test of Cactus's Mirage vision model,
and *"the ability to add annotations to images uploaded by doctors on device"*. Full notes, scripts
and results are in [spikes/medgemma-on-device/images/](../../../../spikes/medgemma-on-device/images/)
and [cactus-e4b/](../../../../spikes/medgemma-on-device/cactus-e4b/).

**MedGemma 2 E4B in Cactus format doesn't work.**
- The conversion ran on a rented RunPod CPU machine (128 GB RAM, about 19 minutes, about $0.29).
  The bf16 source was the public MLX copy rebuilt with `mlx_to_hf.py`.
- cactus-engine 2.2.2 supports Gemma 4 **E2B only**. It took seven patches for E4B (layer pattern,
  sizes, shared KV layers, missing buffers, RoPE) to get a bundle that loads.
- The bundle loads on the Mac, but it writes nonsense ("As in the end in in in …" for "What is the
  capital of France?"). I stopped after 3 of the 20 Arabic cases.
- The private test repository `remoteHaus/medgemma-2-e4b-it-cactus-test` holds the output. The
  patches are in `cactus-e4b/`. Cactus stays out (round 5).

**Mirage** is Cactus's own vision model.
- "Mirage has 51.3 million parameters and fits in about 22 MB".[84] Apache-2.0.[85]
- One pass gives a scene description, objects with boxes, segmentation masks, text and pick-a-label
  answers, "taking 74 ms end to end on a Samsung Galaxy S26 NPU or 107 ms on its CPU".[84]
- A fine-tune can rename what it finds but can't move its outlines: "Boxes, scores, masks, points
  and the strings read from text boxes come from the frozen heads and reader".[89]
- There is no React Native package. On open medical images it names everything as everyday objects
  ("powder pile", "tank top"), but its outlines can trace a skin lesion.

**MedGemma 2 E4B can see.**
- The phone file already carries "vision and audio encoders".[52] Google gives the vision encoder
  0.49 s on an iPhone 17 Pro GPU.[3]
- For llama.cpp / llama.rn, vision needs ggml-org's separate 560 MB projector,
  `mmproj-medgemma-2-E4B-it-Q8_0.gguf`.

### The image evaluation (round 7)

**The set:** 206 open images, permissive licences only, no data-use agreements. Every image has its
source and licence in
[images/set/manifest.json](../../../../spikes/medgemma-on-device/images/set/manifest.json).

| Group | Images | Ground truth | Licence |
| --- | --- | --- | --- |
| ISIC 2016 Challenge test, dermoscopy | 60 (28 melanoma, 31 naevus, 1 lentigo) | lesion masks | CC-0[86] |
| PAD-UFES-20 phone photos (ISIC collection 406) | 36 (BCC, SCC, melanoma, naevus, keratoses) | diagnosis | CC-BY, every one of the 2,298 in the ISIC Archive |
| NIH ChestX-ray14 | 40 (5 per finding, 10 mass or nodule) | radiologist boxes | "There are no restrictions on the use of the NIH chest x-ray images", with attribution[87] |
| Kermany paediatric chest X-rays | 30 (15 normal, 15 pneumonia) | label | CC BY 4.0 |
| SLAKE | 20 chest X-rays, 10 CT/MRI | boxes / lesion masks | CC BY 4.0[88] |
| VQA-RAD | 10 | a yes/no question | CC0 |

**How it ran:**
- The server's GGUF plus the projector, on llama-server on the Mac. Temperature 0, JSON answer
  format.
- Each image got: (a) a short description and "needs a closer look", yes or no; (b) a name from a
  fixed list; (c) one box for the main finding.
- llama.cpp gives each image 280 tokens by default. I reran the chest X-rays at 1,120.

**Results.** A "miss" is "no closer look" on an image with a finding.

| | Dermoscopy | Phone skin photos | Chest X-rays | CT/MRI |
| --- | --- | --- | --- | --- |
| Serious findings missed | 0/28 | 0/22 | **19/49 (39%)**; 12/49 at 1,120 tokens | 2/10 |
| Abnormal called "normal" | – | – | **38/75 (51%)**; 29/75 at 1,120 | – |
| Normal images flagged | – | – | 0/15 | – |
| Names | melanoma 25/28, but 20/32 benign lesions called melanoma | melanoma 2/8; BCC and SCC 0/14 (all "actinic keratosis") | pneumonia 4/22 | – |
| Box: centre on the finding / mean IoU | 60/60 / 0.64 (a centre box alone: 56/60 / 0.46) | no boxes in the set | 12/60 / 0.15 (no better than a centre box) | 2/10 / 0.16 |

- Mirage on the same images: its best of up to 8 outlines on dermoscopy has mean mask IoU 0.62, with
  44/60 at 0.5 or more. That means a doctor tapping the right outline. Its top-scored outline gets
  0.43, worse than an ellipse drawn in the middle (0.48). It does nothing useful on X-rays or CT/MRI.
- Speed on the Mac: 3.7 s a description, 2.4 s a name, 4.0 s a box.

### MGT-IMG1, the accepted gate for image suggestions (OD33)

Each model file and each image type (dermoscopy, phone skin photo, chest X-ray) must pass on its own.
The 206 images stay held out for this gate.

| # | Rule |
| --- | --- |
| G1 | "Needs a closer look" on ≥ 95% of serious findings and ≥ 90% of all findings |
| G2 | "Normal" on ≤ 5% of abnormal chest X-rays |
| G3 | ≥ 80% found for melanoma, BCC/SCC (as "a skin cancer"), pneumonia and pneumothorax |
| G4 | The box centre on the finding ≥ 80%, and IoU ≥ 0.3 at least 10 points above a centre box |
| G5 | ≥ 99% readable answers |
| G6 (soft) | Benign called a cancer ≤ 30% |
| Later | The same run on the phone with its own file, under 10 s an image |

**Today: no pass.**
- Chest X-rays fail G1–G4, even at 1,120 tokens.
- Phone skin photos fail G3.
- Dermoscopy passes only "box the lesion". Its names over-call melanoma (G6), and two runaway
  answers fail G5.

The 30 worst failures are in
[worst-failures.json](../../../../spikes/medgemma-on-device/images/results/worst-failures.json); the
contact sheet can be rebuilt with `contact_sheet.py`.

### Kyle's decisions (OD28–OD36)

| # | Decision |
| --- | --- |
| OD28 | Convert on RunPod: done, and the result is unusable (above) |
| OD29 | Evaluate on open images, skin and chest X-rays first: done |
| OD30 | MedGemma now, Mirage after the evaluation. Mirage stays parked |
| OD31 | Permissive data for training; non-commercial sets only for internal evaluation where allowed (none were needed) |
| OD32 | **Hold: no image suggestions until a model passes MGT-IMG1** |
| OD33 | MGT-IMG1 accepted as proposed |
| OD34, OD35 | **No fine-tune and no more spend.** *"This is building too far past what clients need. If I get a client more interested in custom training we can work towards that. In the meantime I don't need to force features just because they're cool... I'd rather focus more on the telehealth aspect of my code base now."* |
| OD36 | No doctor review of the failures for now; only if we fine-tune |

**What this says about small models on phones for organisations with few resources:**
- Text triage on the phone works. The phone agrees with the server on the first specialty 105 of
  124 times and on the flag 118 of 124, at about 10 s a suggestion with LiteRT-LM (19 s with
  llama.rn). It needs phones with 8 GB or more.
- Images don't work yet. The same 4-billion-parameter model describes medical images sensibly, but
  it reassures on too many abnormal chest X-rays and can't tell skin cancers apart on phone photos.
- The fix would be training on doctor-checked data. That costs more than a small organisation's
  needs justify today, so images wait for a better model or a client who needs them.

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
[on-device-d1.md](../on-device-d1.md); built with llama.rn on `feat/medgemma-on-device-d1`, and the
round-4 engine pick (LiteRT-LM) is its next step. Everything in [A TestFlight build behind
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

Board **org-modules**, section "On-device MedGemma". OD1–OD24 and OD28–OD36 are answered (decisions
above). Still open from round 5 (`on-device-q7.json`):

| # | Question | Recommended default |
| --- | --- | --- |
| OD25 | ExecuTorch for MedGemma on the iPhone: pay for a one-off export on a rented large-memory machine, or wait? | Wait (and OD34/OD35 now say no spend) |
| OD26 | What happened when you loaded MedGemma in Google's app (AI Edge Gallery?) | – (Kyle's answer) |
| OD27 | Drop Cactus from the candidates? | Yes; round 7's E4B conversion also came out unusable |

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
- Round 4: MLX ran on this Mac (M6, 24 GB), not an iPhone; its speed and memory on an 8 GB iPhone
  are not measured. mlx-swift-structured was read, not built. Nothing was uploaded to Hugging Face.
  The LiteRT-LM rows are round 2's Pixel run (20 of its 124 cases), not a new run. The reading of
  the name rule (c) is ours.
- Round 5: no Cactus or ExecuTorch answer was measured. The Cactus conversion was stopped at three
  minutes for memory; no MedGemma `.pte` exists. The ExecuTorch iPhone numbers are Software
  Mansion's, for Gemma 4 E2B. The 32 GB export figure is worked out from the export code
  (full-precision load), not measured.
- Rounds 6 and 7: the image numbers are from the server's GGUF on the Mac, not the phone's
  `.litertlm`, with 280 image tokens (chest X-rays also at 1,120). The labels are the datasets' own;
  no doctor checked them or the failures (OD36). SLAKE's chest X-rays probably come from
  ChestX-ray14, so a few may repeat NIH images. The Cactus output was judged on 3 cases and smoke
  prompts, then stopped.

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

[60] https://huggingface.co/unsloth/medgemma-2-E4B-it-GGUF — unsloth MedGemma 2 E4B GGUF

[61] https://huggingface.co/nativ-community/medgemma-2-E4B-it-4bit/blob/main/MODIFICATIONS.txt — nativ-community MODIFICATIONS.txt

[62] https://huggingface.co/Xylolabs/medgemma-2-E4B-it-MLX-4bit — Xylolabs MedGemma 2 E4B MLX 4-bit

[63] https://huggingface.co/docs/hub/rate-limits — Hugging Face Hub rate limits

[64] https://huggingface.co/docs/hub/storage-limits — Hugging Face storage limits

[65] https://huggingface.co/docs/hub/models-gated — Hugging Face gated models

[66] https://huggingface.co/google/medgemma-2-E4B-it — google/medgemma-2-E4B-it

[67] https://github.com/petrukha-ivan/mlx-swift-structured — mlx-swift-structured README

[68] https://www.hetzner.com/cloud/block-storage — Hetzner Cloud Volumes (block storage) pricing

[69] https://docs.hetzner.com/cloud/volumes/overview — Hetzner Docs: Volumes overview

[70] https://github.com/kessenma/rag-mobile/commits/main — kessenma/rag-mobile commit history

[71] https://github.com/cactus-compute/cactus — Cactus README (main)

[72] https://github.com/cactus-compute/cactus-react-native — cactus-react-native repository (GitHub API)

[73] https://github.com/cactus-compute/jacobi — Jacobi README (formerly the Cactus engine)

[74] https://huggingface.co/Cactus-Compute/gemma-4-E4B-it — Cactus-Compute gemma-4-E4B-it

[75] https://github.com/pytorch/executorch/blob/main/examples/models/gemma4/README.md — ExecuTorch: Gemma 4 on ExecuTorch

[76] https://github.com/pytorch/executorch/blob/main/examples/models/gemma4/export_gemma4.py — ExecuTorch export_gemma4.py

[77] https://huggingface.co/software-mansion/gemma-4-E2B-it-text-ExecuTorch — software-mansion gemma-4-E2B-it-text-ExecuTorch

[78] https://github.com/software-mansion/react-native-executorch/blob/main/docs/docs/04-benchmarks/measured.json — React Native ExecuTorch measured benchmarks

[79] https://github.com/software-mansion/react-native-executorch/blob/main/docs/docs/02-extensions/natural-language/02-llm-chat-and-generation.md — React Native ExecuTorch: LLM chat and generation

[80] https://github.com/software-mansion-labs/executorch-export-recipes/blob/main/exporter_models/gemma4/NOTES.md — executorch-export-recipes gemma4 notes

[81] https://github.com/software-mansion/react-native-executorch — React Native ExecuTorch README

[82] https://github.com/pytorch/executorch/blob/main/backends/mlx/examples/llm/README.md — ExecuTorch MLX delegate LLM example

[83] https://github.com/cactus-compute/jacobi/blob/v2.2.2/bindings/swift/README.md — Cactus engine v2.2.2 Swift bindings

[84] https://cactuscompute.com/blog/mirage — Cactus: Mirage, a small vision model

[85] https://huggingface.co/Cactus-Compute/mirage — Cactus-Compute/mirage model card

[86] https://challenge.isic-archive.com/data — ISIC Challenge datasets

[87] https://huggingface.co/datasets/alkzar90/NIH-Chest-X-ray-dataset — NIH ChestX-ray14 (Hugging Face copy, dataset card)

[88] https://huggingface.co/datasets/BoKelvin/SLAKE — SLAKE dataset card

[89] https://github.com/cactus-compute/cactus/blob/main/llms.txt — Cactus llms.txt (Mirage fine-tuning)
