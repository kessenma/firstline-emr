# On-device MedGemma, D1: a TestFlight build behind a switch (work order)

Companion to [research/on-device-e4b.md](research/on-device-e4b.md) (the research, three rounds)
and [on-device-jobs.md](on-device-jobs.md) (how phones help the server later). Written 31 Dec 2026
from Kyle's OD1–OD11 answers, updated in round 4 (OD12–OD20). D1 was first built with llama.rn on
both phones (branch `feat/medgemma-on-device-d1`,
[on-device-d1-build.md](on-device-d1-build.md) there). Round 4 sets the engines and the files
below; the next D1 commits follow it. Round 5 (OD21) checked Cactus and ExecuTorch for the iPhone:
the iOS pick stays.

## What D1 picks (round 4)

| | Pick | Why ([research, round 4](research/on-device-e4b.md#round-4-hugging-face-two-engines-fine-tuning-od16od18)) |
| --- | --- | --- |
| Android engine | **LiteRT-LM**, our own thin Kotlin module (the round-2 `MgSpike` module) behind `MedGemmaOnDevice` | Pixel 9a GPU: 10 s a suggestion against llama.rn's 19 s on its CPU; adds 23 MB against about 100 MB (OD18); passes the look-first bar on its own (124 cases: 8 % false alarms, no miss); constrained JSON built in |
| iPhone engine | **LiteRT-LM Swift**, the same file; **llama.rn** (already built) only if the iPhone test rules LiteRT-LM Swift out | One phone file and one gate for both phones; memory-mapped; least energy per token in the iPhone bench; runs in the simulator |
| Not now | MLX | Both 4-bit MLX files measured fail the look-first bar (one flags routine refills, both miss i3); needs its own file, gate and grammar library |
| Watch (round 5) | ExecuTorch (react-native-executorch) | No MedGemma `.pte` exists; an E4B export loads the model in full precision (about 32 GB) and the fast iPhone path (MLX delegate) is published for Gemma 4 E2B only; only if LiteRT-LM Swift and llama.rn both fail (OD25) |
| No (round 5) | Cactus | React Native package archived (April 2026), general engine ended; MedGemma would need our own conversion, which ran out of memory on the Mac |
| Phone file | Google's `medgemma-2-e4b-it.litertlm`, unchanged, 4,692,606,976 bytes, sha-256 `559f7104cf562b26d201019879ab3f122b5566817915bdb3b86099c3e6f4d793` (the Hub's ETag) | The file round 2 measured |
| Where it comes from | D1: **Import from Files** (as built). Then a **public, ungated Hugging Face repository** under a Firstline organisation with `LICENSE`, `NOTICE`, `PROHIBITED_USE_POLICY`, `MODIFICATIONS.txt`; the phone downloads it directly, checks the sha-256, writes `NOTICE.txt` | Google gates its own copy; the licence allows a public copy with those files; no account or token on the phone |
| llama.rn fallback file | The server's `medgemma-2-E4B-it-Q4_K_M.gguf`, straight from `ggml-org/medgemma-2-E4B-it-GGUF` (public; the Hub's sha-256 equals D1's approved `dd1faa93…41da6f`) | No upload needed |

**Next on the D1 branch** (in order):
1. `MedGemmaOnDevice` gets a LiteRT-LM engine on Android: move `MgSpikeModule.kt` in as the native
   half (load with GPU, fall back to CPU; `run(system, user, schema)` with constrained decoding;
   the free-memory check stays in front). The approved-file list gets the `.litertlm` entry
   beside the GGUF, one per engine.
2. Take llama.rn out of the Android build: `react-native.config.js` with
   `dependencies: { 'llama.rn': { platforms: { android: null } } }`, so autolinking skips it and the
   APK drops its seven engine copies (about 100 MB). It stays on iOS as the fallback.
3. Re-run the same 20 Pixel cases through the app with LiteRT-LM (expect round 2's 18/20 and 18/20),
   then the full 124 as that file's gate.
4. iPhone (when it is visible, OD15): LiteRT-LM Swift and llama.rn on the 20 cases, memory headroom
   and 10 minutes of thermal state; keep the one that passes the rule in step 1 below.
5. OD19: a once-only reminder to admins whose organisation publishes its own terms, and no download
   until the terms carry the MedGemma section.

## Goal

Kyle and internal TestFlight testers run MedGemma 2 E4B on their own phones from a **Try it**
screen: the shipped specialty suggestion and look-first flag, on one of their own patients. Nothing
goes to the server, no job is shared, and nobody else sees a change.

**Done when** Kyle runs both prompts on his iPhone 15 Pro from Try it in a TestFlight build, the
same build on the Pixel 9a does the same, and the iPhone's numbers (load, seconds per suggestion,
memory, heat over 10 runs, agreement with the server on the 124 Arabic cases) are in the research
doc.

## Fixed by Kyle's answers

| | |
| --- | --- |
| Model | MedGemma 2 E4B only; no Gemma 4 E2B in the beta (OD3) |
| Phones | 8 GB and up; free memory read before every load; smaller phones don't show the row (OD2, OD3) |
| File | Never in the app, never from Apple (OD8). D1: **Import from Files** only (AirDrop from a Mac, or Files on Android) |
| Kotlin | 2.3+ in this phase (OD7) |
| Apple | Extended Virtual Addressing and Increased Memory Limit on `care.firstline`, profile reissued (OD10), **after** step 1 |
| Test phone | Kyle's iPhone 15 Pro (OD11) |
| No Expo | Bare React Native only (OD1) |
| Engines | A different engine per platform is fine (OD17); app size is ours to choose (OD18): LiteRT-LM on Android |
| Terms | HAI-DEF terms in the organisation's user and privacy policies (OD14, built); admins reminded, download only after (OD19) |
| Kotlin rules | Libraries from `node_modules` keep the 2.1 language rules for now (OD20) |

## Packages

| Step | What | Worktree | Size | Waits for |
| --- | --- | --- | --- | --- |
| 1 | The runtime check on the iPhone 15 Pro and the Pixel 9a, decides OD12 | phone (spike branch, never merged) | 1 day | OD15 (the iPhone on the build Mac) |
| 2 | Kotlin 2.3 and the runtime package in the app | phone | small | Step 1 |
| 3 | `MedGemmaOnDevice`: one small JS interface over the chosen runtime | phone | medium | Step 2 |
| 4 | Settings row, Import from Files, Try it, behind a TestFlight-only flag | phone | medium | Step 3 |
| 5 | Signing: the two capabilities, the profile, the release lane | Apple account + `apps/mobile/ios/fastlane` | small | Step 1 (Kyle said yes, OD10) |
| 6 | The checks on both phones, docs, TestFlight upload | phone + docs | small | Steps 4, 5 |

## Steps

**1. The runtime check (iPhone, round 4: LiteRT-LM Swift first, llama.rn as fallback).** A spike build on the iPhone 15 Pro (needs it plugged in,
trusted, Developer Mode on: OD15) and the Pixel 9a, separate app ids, both uninstalled after.
- Candidates: **llama.rn** 0.13.x with the server's `medgemma-2-E4B-it-Q4_K_M.gguf` (5.65 GB), Metal
  on the iPhone, CPU on the Pixel; **react-native-litert-lm** 0.10.x with Google's `.litertlm`
  (4.69 GB), GPU on both. Our own LiteRT-LM module (built in round 2) is the reference.
- The 124 Arabic cases with both shipped prompts (`spikes/medgemma-on-device/jobs.ts --all`),
  compared with `compare.py` against the server's answers.
- Measured: load (first and later), seconds per suggestion and per flag, app memory
  (`os_proc_available_memory()` before and after), thermal state over 10 minutes, killed or not.
- **Rule (round 4):** keep LiteRT-LM Swift unless it fails to load, gets killed for memory,
  reaches thermal state `serious` within 10 minutes, or misses a red flag on the 124; then
  llama.rn, under the same rule. Write the result into the research doc.

**2. Kotlin 2.3 and the package.**
- Raise the app's Kotlin to 2.3+ (OD7); drop the spike's `-Xskip-metadata-version-check`.
- llama.rn: add it to `apps/mobile`, and add `llama.rn` to `onlyBuiltDependencies` in
  `pnpm-workspace.yaml` so its postinstall downloads the prebuilt iOS framework and Android
  libraries (sha-256 checked by the package). New Architecture is already on.
- react-native-litert-lm: add it, and raise `react-native-nitro-modules` from 0.31 to 0.37 (check
  `react-native-mmkv` still builds, or raise it too); `minSdkVersion` 26.
- Our own module: move `MgSpike` (Kotlin, Swift) out of the spike as `MedGemmaOnDevice`, with the
  engine pod and its `fetch.sh`, and run `fetch.sh` in `fastlane rock_beta` before `pod install`.
- Android: add the `uses-native-library` lines for OpenCL if the runtime uses the GPU.

**3. `MedGemmaOnDevice`** (`apps/mobile/src/utils/medgemma/onDevice/`), the only place that knows
the runtime:
- `isSupported()`: total memory 8 GB or more (OD2).
- `load()`: refuses when free memory is under the model's need (5,000 MB on iOS from
  `os_proc_available_memory()`; on Android from `ActivityManager.MemoryInfo`), then loads.
- `run(request, patient)`: builds the prompt with `@firstline/shared/medgemma`, runs with the JSON
  schema at temperature 0, reads the answer with the shared readers, returns it with the time.
- `unload()` when the app goes to the background or the system warns about memory.
- The model build string: file sha-256 + runtime name and version.

**4. The Settings row and Try it**, behind a TestFlight-only flag (off in App Store builds):
- Profile → Settings → **MedGemma on this phone (Beta)**, beside the voice models, only when
  `isSupported()`.
- **Import from Files**: copy into the app's own storage, check the sha-256 the build knows, delete
  on a mismatch; exclude it from iCloud backup. Show "needs 7.5 GB free" before.
- The HAI-DEF notice and a link to the terms under the row (research doc, OD14).
- **Preparing…** on first load (about a minute on the GPU; the first load writes a cache).
- **Try it**: pick one of your patients, run the specialty suggestion and the look-first flag,
  show the answer, seconds and memory. Nothing is saved or posted.
- **Remove** deletes the file and the cache.
- Download progress through `DownloadProgressContext` is for D0's server download, not D1.

**5. Signing** (after step 1, so a runtime that doesn't need them could skip one):
- Turn on **Extended Virtual Addressing** and **Increased Memory Limit** for `care.firstline`
  (team RHPLRY9X9P); reissue the match App Store profile.
- Add both keys to `FajrEMR.entitlements` and `FajrEMR.Release.entitlements`;
  `verify_profile_capabilities!` in the Fastfile then checks the profile.
- The app must still work where iOS doesn't grant the higher limit: the row then says "not enough
  memory on this phone".

**6. Checks, docs, upload.**
- On the iPhone 15 Pro and the Pixel 9a: Try it on three patients; the app sent to the background
  mid-answer; a phone under 8 GB (simulator setting or an older phone) hides the row; an App Store
  configuration build hides it.
- Admin docs: the "MedGemma on phones" section of `apps/docs/content/docs/admin/medgemma.mdx`
  (drafted in round 3) gets the TestFlight wording and screenshots.
- Upload with `fastlane rock_beta` to internal testers only (no Beta App Review needed).

## Not in D1

The server download (`GET /api/medgemma/model`, D0 and OD13), job claiming (D2), offline
suggestions (D3), background runs (D4), other job types (D5), phone-to-phone sharing and
phones-only organisations (D6). **Images** (suggested marks or names on photos in the chart): on
hold until a model passes MGT-IMG1, the image gate Kyle accepted (OD32, OD33). MedGemma 2 E4B fails
it on chest X-rays and phone skin photos, and there is no fine-tune or spend until a client needs it
(OD34, OD35). See
[Rounds 6 and 7](research/on-device-e4b.md#rounds-6-and-7-images-mirage-and-medgemma-in-cactus-format-od28od36).

## Open

| # | Question | Default |
| --- | --- | --- |
| OD21 | LiteRT-LM on both phones, llama.rn as the iPhone fallback | Answered: yes (the table above) |
| OD22 | The phone file on a public Hugging Face repository | Answered: yes; published as `remoteHaus/medgemma-2-e4b-it-litertlm` |
| OD32–OD35 | Image suggestions | Answered: on hold behind MGT-IMG1; no fine-tune, no spend |
| OD15 | The iPhone 15 Pro on the build Mac | Kyle plugs it in, unlocks it, trusts the Mac, turns on Developer Mode |
| OD14, OD19 | HAI-DEF terms in the policies; admins reminded | Built (staff templates); the reminder is step 5 above |
