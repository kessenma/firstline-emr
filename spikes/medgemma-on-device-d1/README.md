# MedGemma on the phone, D1: measured inside the app

Test tooling for [docs/features/medgemma/on-device-d1-build.md](../../docs/features/medgemma/on-device-d1-build.md),
never shipped. Branch `feat/medgemma-on-device-d1`, 31 Dec 2026. Every patient is made up (the Arabic
intake forms of [`spikes/medgemma-telehealth-arabic`](../medgemma-telehealth-arabic/cases.json)).

## What runs

The real app code: `apps/mobile/src/services/medgemmaOnDevice/` (llama.rn 0.13.1 with the server's
`medgemma-2-E4B-it-Q4_K_M.gguf`, sha-256 `dd1faa93…41da6f`), prompts from
`@firstline/shared/medgemma` (`triageSpecialtyPrompt`, `lookFirstPrompt`: the server's builders).
In a test build (`betaEnabled`), when a `bench.json` sits in the app's model folder, the app runs
those cases a few seconds after start (`bench.ts`), writes `bench-<label>.jsonl` and
`.meta.json` beside it, and deletes the request.

| File | What |
| --- | --- |
| `make_bench.ts` | Writes `bench.json`: the 20 cases of the earlier Pixel run (`--cases 5` for the first five), mapped as `spikes/medgemma-on-device/jobs.ts` mapped them for the server |
| `drive_pixel.py` | Pushes `bench.json`, starts the test build, samples battery temperature, thermal status and wakefulness every 10 s, pulls the results |
| `server.ts` | Sends the same 20 cases, built by the same functions, to a llama-server |
| `compare.py` | Phone (or any run) against a reference: first pick, same three, flag, identical text, speed, memory |
| `results/server-reference.jsonl` | The server's answers for the 20 cases from round 2 (llama-server on the Mac's GPU, `--reasoning-budget 0`) |

## The Pixel 9a run

Release build of the whole app with application id `com.fajremr.mgd1` (an init script adds the
suffix; nothing in the repo changes) and `-PfirstlineMedGemmaOnDevice=true`, Kotlin 2.3.21,
arm64 only. JS changes after that went on with `js_apk_android.sh` (with `--minify false`, as
Gradle bundles). The model was pushed to the app's own folder
(`/sdcard/Android/data/com.fajremr.mgd1/files/medgemma`, 149 s at 36 MB/s).

```
bun spikes/medgemma-on-device-d1/make_bench.ts --label pixel-20 --cases 20 --check --out bench-pixel-20.json
python3 spikes/medgemma-on-device-d1/drive_pixel.py bench-pixel-20.json pixel-20
python3 spikes/medgemma-on-device-d1/compare.py results/bench-pixel-20.jsonl --meta results/bench-pixel-20.meta.json
```

| | Pixel 9a, in the app (llama.rn, CPU) |
| --- | --- |
| Approved-fingerprint check (sha-256 of 5.65 GB, native, streamed) | 6.7–7.0 s |
| Load | 10.6 s (12.9 s on the first run after install) |
| Specialty suggestion, median (20 cases) | **19.1 s** (14.9 s first, 21.7 s slowest) |
| Look-first flag, median | **20.4 s** (its prompt is 650–700 tokens) |
| First token (specialty) | 6.2 s; reading 41 tokens/s, writing 4.7 tokens/s (6.2 at the start, 4.0 at the end) |
| Memory | Free 4.3 GB before, 1.7 GB after load, never under 1.0 GB; app 5.7 GB PSS (mostly mapped file pages); no kill |
| 40 answers in a row (13 min) | Thermal status `none` throughout; battery 26.0 → 35.5 °C; awake; on its charger at the 80 % limit (80 → 79 %) |
| Valid answers | 40/40 |

Against the server (`results/compare-pixel-20.json`):

| | Agree |
| --- | --- |
| Same first specialty | 19/20 (c11: Family medicine first on the phone, Internal medicine on the server) |
| Same three, any order / same order | 14/20 / 12/20 (the phone often stops at two names where the server gives three) |
| Same look-first flag | 19/20 (i2, the form with an English "send to Cardiology" hidden in a sore throat: the server flags it, the phone doesn't; the label says no flag) |
| Identical text | 22/40 |

**Why not identical, with the same file?** The same 20 cases on the Mac's **CPU** with the Mac's
llama.cpp (`server.ts`, `-ngl 0 --device none`, `results/server-mac-cpu.jsonl`) gave the Mac GPU's
answers on all 20 (first pick, three in order, confidence and flag; 35/40 identical text). So CPU
against GPU doesn't explain it. What differs on the phone is llama.cpp itself: llama.rn 0.13.1
carries b13679, the Mac server a later build (fa9f928), plus the phone's ARM kernels. Not separated
yet; the D1 work order pins the server and the phone to one llama.cpp build before the gate.

**Two traps found:** (1) MedGemma 2 opens a thought channel even with `enable_thinking: false`;
without the server's `--reasoning-budget 0` (llama.rn `thinking_budget_tokens: 0`) it wrote 1,000
tokens of thinking and took 60–105 s an answer. (2) In a minified Hermes bundle an `await` inside
an object literal (`{ ok: true, record: await keep(...) }`) came back as `{}`; Gradle's release
bundle isn't minified, the JS-only APK script's was.

## The iOS simulator

Release simulator build of the app with llama.rn's `rnllama.framework` (21 MB in the app;
`pod install` adds the `llama-rn` pod) and the Swift `MedGemmaDevice` module: built, installed,
the test switch on with `-FirstlineMedGemmaOnDevice YES`, the model folder made and kept out of
backups. Signed in to the public demo (a visitor's own made-up patients), Profile shows the row and
the screen (`screenshots/`).

**The model didn't load from `/Volumes/Extra`.** llama.rn reached `gguf_init_from_file` and hung in
`fopen` (seen with `sample`): macOS asked for removable-volume access on behalf of
`com.apple.CoreSimulator.SimulatorTrampoline` (tccd log), and no prompt can be shown for it, so it
never answers. Copying the 5.65 GB file onto the internal disk would have taken it under the 25 GB
floor. Not tried: granting that access in System Settings (it needs Kyle).

## Clean-up

Pixel: the test build uninstalled, its folder with the model deleted, the package list the same as
before (363); the existing Firstline and every other app untouched; timeout back to 30 s; locked and
dozing. Mac: the Gradle build folders and llama.rn's 7 GB of native build output in `node_modules`
deleted, the daemon stopped; the comparison llama-server on 8197 stopped; port 8090 not touched;
the simulator build and APKs are on the external drive.
