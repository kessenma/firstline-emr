# On-device MedGemma, D1: what is built

Status: **in progress, behind a test-build switch, not in any store build.** Branch
`feat/medgemma-on-device-d1`, 31 Dec 2026. The work order and the research behind it are on branch
`docs/medgemma-on-device` (`docs/features/medgemma/on-device-d1.md`,
`docs/features/medgemma/research/on-device-e4b.md`). Kyle's answers used: OD2 (8 GB+, free-memory
check), OD3 (E4B only), OD7 (Kotlin 2.3+), OD8 (Import from Files), OD9 (checked against the
approved fingerprint), OD12 (llama.rn, the server's GGUF), OD14 (HAI-DEF terms in the policies).
Measurements: [`spikes/medgemma-on-device-d1/`](../../../spikes/medgemma-on-device-d1/README.md).

## Built

| Step of the work order | What | Where |
| --- | --- | --- |
| 2. Kotlin 2.3 and the package | Kotlin 2.3.21 for the app; the libraries from `node_modules` compile with the 2.3 compiler at the 2.1 language level (react-native-gesture-handler 2.30 doesn't compile under 2.3's rules). llama.rn 0.13.1, pinned; its postinstall (prebuilt libraries, sha-256 checked by the package) allowed in `pnpm-workspace.yaml` | `apps/mobile/android/build.gradle`, `apps/mobile/package.json`, `pnpm-workspace.yaml`, `apps/mobile/ios/Podfile.lock` |
| 3. MedGemmaOnDevice | `load` after the free-memory check (`os_proc_available_memory` on iOS, `ActivityManager` on Android), `run` with the server's prompts at temperature 0, the JSON schema and thinking closed at once (the server's `--jinja --reasoning-budget 0`), `unload` when the screen closes or the app leaves the foreground. 8 GB+ gate | `apps/mobile/src/services/medgemmaOnDevice/engine.ts`, `apps/mobile/src/utils/medgemma/onDevice.ts` |
| | Native half: memory, thermal state, the model folder (out of backups), a streamed sha-256, and Import (copy and hash in one pass) | `MedGemmaDeviceModule.kt`, `MedGemmaDevice.swift` + `.m` |
| 4. Settings row, Import, Try it | Profile → **MedGemma on this phone (Beta)**, test builds on 8 GB+ phones only (debug, TestFlight, internal APKs built with `-PfirstlineMedGemmaOnDevice=true`). Import from Files, checked against the approved fingerprint (deleted if it differs); Remove; **Try it** on one of your patients (specialty and look-first, the answer, seconds and memory; nothing saved or sent). It lists patient names, so it holds the screen protection | `apps/mobile/src/screens/user-profile/components/MedGemmaOnDeviceScreen.tsx`, `hooks/useMedGemmaOnDevice.ts`, `services/medgemmaOnDevice/modelStore.ts` |
| HAI-DEF (OD14) | The approved file, the notice (word for word) and the section 3.2 use restrictions in one place; a `NOTICE.txt` written next to the model on the phone; the built-in staff terms carry the restrictions as terms and the notice, the built-in staff privacy policy says what stays on the phone (template version `2026-12d`). These are the documents an organisation's Legal Documents start from and that `/auth/user-privacy-policy` and the terms page show until it publishes its own | `packages/shared/src/medgemma/onDevice.ts`, `packages/shared/src/legal-content/templates/staff.ts` |
| Proof | A measurement run in test builds (`bench.json` in the model folder) | `apps/mobile/src/services/medgemmaOnDevice/bench.ts` |

The prompts are built by `triageSpecialtyPrompt` and `lookFirstPrompt` in
`@firstline/shared/medgemma`, which call the server's own builders; a test checks they are equal
(`packages/shared/src/medgemma/onDevice.test.ts`).

## Measured (Pixel 9a, inside the app)

20 Arabic cases, both prompts: the fingerprint check 7 s, load 10.6 s, **19 s a specialty suggestion
and 20 s a look-first flag** (CPU; writing slowed from 6.2 to 4.0 tokens/s over 13 minutes, thermal
status `none`, battery 26 → 35.5 °C), 1.0 GB free at the lowest. Against the server: **same first
specialty 19/20, same flag 19/20**, identical text 22/40. The Mac's own llama.cpp gives the same
answers on CPU and GPU, so the gap is the llama.cpp build in llama.rn (b13679) or the phone's
kernels, not the file. Google's LiteRT-LM file on the same phone's GPU took 10 s and 5 s.

iOS simulator: built, the row and the screen work; the model didn't load from the external drive
(macOS removable-volume permission for the simulator, which only Kyle can grant), and copying it to
the internal disk would have crossed the disk floor.

## Left for D1

1. **The iPhone test** (step 1, OD12/OD15): the iPhone 15 Pro wasn't visible to the Mac
   (`xcrun devicectl list devices` empty on 31 Dec). Then the iOS free-memory need
   (`ON_DEVICE_MIN_FREE_BYTES.ios`, 3 GiB until measured) and whether Metal answers like the server.
2. **Signing** (step 5): the two capabilities on `care.firstline`, the reissued profile, the two
   entitlement keys. Waits for the iPhone test.
3. **One llama.cpp build for server and phones** before the gate (J8): run the server on llama.rn's
   llama.cpp version (or move both) and re-run the 124 cases; today 19/20.
4. **Speed on Android**: order requests so the phone reuses its reading of the system prompt (all
   specialty questions, then all flags); OD17 (llama.rn vs LiteRT-LM on Android).
5. **App size**: llama.rn adds about 100 MB to the Android APK (seven engine copies) and 21 MB to the
   iPhone app (OD18).
6. **Organisations with their own published terms** lack the MedGemma section (OD19), like the code
   list notices before them.
7. Try it on a real device by a person (the Pixel run used the measurement path; the screen itself
   was seen in the iOS simulator only, without a model), the iOS Files picker with the real file,
   and an iPhone TestFlight build.
8. `fieldsOf` into `@firstline/shared` (D0): the phone reads past history, medicines and allergies
   from clinical list rows, the server from text columns, so their fingerprints would differ.
