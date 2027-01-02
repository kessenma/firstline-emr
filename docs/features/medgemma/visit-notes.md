# Request: draft a note from a visit, on the phone

Status: spike done; round 1 answered (VN1–VN6, 1 Jan 2027). Nothing built. Branch
`visit-notes-spike`, main merged in on 1 Jan 2027. Part of the [MedGemma folder](README.md), but it runs **on the phone**,
not on a server, so only some of the shared rules carry over ([which](#how-the-shared-rules-apply)).
Spike code and every answer: [`spikes/visit-notes-on-phone/`](../../../spikes/visit-notes-on-phone/README.md).
Public page: [`apps/docs/content/docs/admin/visit-notes.mdx`](../../../apps/docs/content/docs/admin/visit-notes.mdx).

## Kyle's words

> I imagine we cannot build this sort of tool to the extent that a dedicated company with
> millions of VC money can, but… I am wondering if we can take bits and pieces of it to my
> firstline app? https://www.deepscribe.ai/solutions/ai-medical-scribe … I have voice calls and
> doctor calls setup and I believe there is some transcribing happening there already so I'm
> wondering if that could be a starting point?

> I'm especially interested in using the med Gemma e4b model on phones honestly since my server
> is already quite resource restrained. … The app is rather focused on providing offline care and
> syncing later when connected to servers, which is also where the on phone models come into play.

## Decisions (round 1, Kyle's answers)

| # | Kyle's answer | Where it lands |
| --- | --- | --- |
| VN1 | 8 GB and up; other phones keep the transcript only | V8 |
| VN2 | *"Can you look into what the other agent is going with training cactus models and looking into mlx conversions?"* | [Engines: what the other work found](#engines-what-the-other-work-found); V2 now reuses D1's engine |
| VN3 | *"I thought I have another agent working on this. And we got them on the remotehaus huggingface"* | V9: phones download `remoteHaus/medgemma-2-e4b-it-litertlm` (public, ungated, the same sha-256 as the spike's file) |
| VN4 | Yes, and the patient's join text adds that notes include a draft for the doctor | V11, Phase 1 |
| VN5 | Video-call transcripts only; in-person visits later | Phases 1 and 3 as written |
| VN6 | Yes, a record like D8: who kept, changed or deleted each draft | V10: a `medgemma_suggestions` row per draft |

## Engines: what the other work found

Checked 1–2 Jan 2027 against the on-device MedGemma research (branch `docs/medgemma-on-device`,
`docs/features/medgemma/research/on-device-e4b.md`, rounds 4–7), its build (branch
`feat/medgemma-on-device-d1`) and Die Kartei's training notes (`training/RUNTIME_EXPLORATION.md`).

- **MLX: not now.** The on-device run measured two public 4-bit MLX conversions of MedGemma 2 E4B
  on the Mac against the server's 124 Arabic cases. Both fail its look-first bar: one flags routine
  refills (60 false alarms of 108), both miss one real danger sign the server and LiteRT-LM catch.
  MLX also has no built-in JSON constraint (needs `mlx-swift-structured`, a small project), and
  this spike showed the draft needs one. An MLX file would be a third file with its own gate.
- **Cactus: not now, because there is no MedGemma file for it.** React Native still works: the
  npm package (`cactus-react-native`, v1 engine) is archived, but engine v2 ships bridge files and
  Swift/Kotlin bindings to copy into the app (`cactus build --apple` / `--android`, then
  `Cactus.init`/`Cactus.complete` from JS; [docs](https://docs.cactuscompute.com/v2.2.0/docs/quickstart/)).
  What blocks it (checked 1 Jan 2027):
  - Cactus publishes Gemma 4 E4B (April 2026) but no MedGemma, and v2.2's docs say local bundle
    generation for other models "is unavailable while the graph builder is being rewritten".
  - The on-device run did convert it (1 Jan 2027, `docs/medgemma-on-device`, round 7): seven
    patches to cactus-engine 2.2.2, which supports Gemma 4 E2B only, on a rented 128 GB machine.
    The bundle loads but writes nonsense ("As in the end in in in …"); Kyle's OD27 dropped Cactus.
  - The general engine's last release is v2.2.2 (26 Sep 2026; on PyPI as `cactus-engine`, 5 Nov).
    Its repository became Jacobi, a Rust training framework, on 19 Dec 2026. Cactus 4 is a Python
    package for Cactus's own small models.
  - No JSON-schema option in the v2.2 API reference (tool calls with a schema may stand in; not tried).
  - Die Kartei closed its Cactus track in July 2026: its 4-bit conversions wrecked Gemma 4's
    per-layer embeddings. Google's `.litertlm` keeps those at 8 bits.

  Reopen if Cactus publishes a MedGemma bundle or local bundles come back; its Apple-specific builds
  might be faster on iPhones (not measured).
- **Training: later.** Die Kartei fine-tunes its tutors (one master, converted to MLX for iOS and
  GGUF for Android, each file scored). The on-device research puts a MedGemma fine-tune after
  doctor-checked labels exist; Google's file stays unchanged. For visit notes a fine-tune would
  target the omissions (F2), but there are no real notes to train on yet.
- **So:** LiteRT-LM with Google's file on both phones, llama.rn with the server's GGUF as the
  iPhone fallback. This is what D1 picked, and it is what this spike measured (F16).

## Goal

After a visit, the clinician gets a **draft SOAP note** written from the visit's transcript by
MedGemma 2 E4B **on their own phone, with no connection**. They check it, change it and publish
it as their own note. Nothing is published by the model.

## Who and where

Clinicians on the iPhone app first (where call transcripts exist today), Android once the app
ships there, the web only to read and edit the draft after it syncs.

## Today without a model

- **Patient Call notes** (iOS 26, video calls, patient agreed): a machine transcript with
  doctor/patient labels, shown as "Machine transcript — not reviewed."
  (`packages/shared/src/patient/note-types.ts`, `PatientCallNoteContent`). The type's own comment
  says it is deliberately *not* a SOAP note, so an unreviewed transcript never blurs into a
  clinician's reasoning.
- The clinician writes the SOAP note by hand (`SubjectiveNoteContent`: subjective, objective,
  assessment, plan, ICD-10, CPT).
- Dictation **Smart** mode fills a *procedure* note from a short dictation with Llama 3.2 1B on
  the phone (react-native-executorch,
  `apps/mobile/src/components/patient-chart/notes/voice-dictation/useProcedureExtraction.ts`).

Unchanged without a model: the transcript stays as it is and the SOAP form stays empty.

## Findings that shape the plan

From the spike unless a path is given.

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | MedGemma 2 E4B wrote usable drafts for all four made-up visits: every key fact, right side, corrected dose, the allergy, "insulin not started", no invented vitals, Arabic patient lines translated into English | spike, Findings 1 | Worth building |
| F2 | Its errors are omissions: "considered, not started" items left out in every run; the side left out twice | spike, Finding 2 | A separate "considered, not done" list; the side checked by code (V6) |
| F3 | Llama 3.2 1B (today's dictation model) copies lines, repeats them, invented a drug | spike, Finding 3 | Can't reuse the dictation model; a second, larger model |
| F4 | Gemma 4 E2B is twice as fast but copies the doctor's words and **left out the penicillin allergy** on the Pixel | spike, Finding 4 | No smaller fallback model (V2) |
| F5 | Model ICD-10 codes: about half don't exist in the 2027 list; valid ones can be wrong for the site; descriptions don't match | spike, Finding 5; `apps/mobile/src/data/icd10cmCommon.ts`, `icd10cmExtra.ts` | Check against the bundled list, show the official title, unticked (V7) |
| F6 | Pixel 9a (8 GB), llama.cpp CPU: 104 s for 1.5 minutes of talk, 166 s for 3.5 minutes, 452 s for 7.5 minutes (the long visit); 6 tokens/s writing, 4.6 once warm | spike, Results | A background job with a notification, never a wait-and-watch button (V3) |
| F7 | Writing is most of the time; a shorter answer format halved the tokens with the same facts | spike, Finding 6 | Use it (V5) |
| F8 | 4.1 GB held on an 8 GB phone with 3 GB free before; Google recommends 12 GB phones for its build | spike, Finding 8 | Device gate (V8); 6 GB phones are out |
| F9 | Google's `.litertlm` is gated on Hugging Face; the open GGUF is 5.65 GB. Since 1 Jan 2027 a public, ungated copy of Google's file exists (`remoteHaus/medgemma-2-e4b-it-litertlm`, same sha-256) | spike, Finding 9; Hub API | Phones download the public copy (V9) |
| F10 | iOS: a model over ~2 GB needs the extended virtual addressing entitlement; Firstline's entitlements have neither it nor the increased memory limit | `apps/mobile/ios/FajrEMR/FajrEMR.entitlements` | An app release with new entitlements (Phase 1) |
| F11 | react-native-executorch (0.8.4 in the app) has Gemma 4 E2B from 0.9.1 but no E4B or MedGemma export | `apps/mobile/package.json`; [supported models](https://docs.swmansion.com/react-native-executorch/docs/next/fundamentals/supported-models) | A second on-device runtime: D1's LiteRT-LM engine (V2) |
| F12 | The post-call transcription runner already lives at app level, survives leaving the chart, resumes on launch and notifies when done | `apps/mobile/src/contexts/TranscriptionJobsContext.tsx` | The draft job is one more job type there (V3) |
| F13 | Model downloads already report progress app-wide | `apps/mobile/src/contexts/DownloadProgressContext.tsx` | Reuse for the 4.7 GB download |
| F14 | The Android app builds but isn't published; the Pixel numbers stand in for mid-range Android staff phones | `apps/docs/content/docs/about/roadmap.mdx` | Android is a later phase |
| F16 | LiteRT-LM 0.21.0 on the Pixel 9a GPU: long visit 275 s against 452 s (llama.cpp CPU); reading 232 tokens/s, writing 6.9; 4–4.6 GB, mostly graphics memory; first load 3.7 min and a 2.5 GB cache (43 s inside the Firstline app, on-device run); its CPU path is 3× slower than llama.cpp (the telehealth run saw CPU jobs slow ~5× once the screen dozed, a likely cause) | spike, LiteRT-LM on the Pixel 9a | GPU via LiteRT-LM; prepare after download (V8); llama.cpp for phones without a usable GPU |
| F15 | The patient's consent today covers "notes" from the call (**Join and allow notes**) | `apps/docs/content/docs/clinicians/video-calls.mdx` | Does it cover a drafted note? (VN4) |

## Options looked at: where the model runs

| Option | Offline | Phones it fits | Speed (measured or Google's) | Verdict |
| --- | --- | --- | --- | --- |
| **MedGemma 2 E4B on the phone, LiteRT-LM** (Google's 4/8-bit build, 4.69 GB, CPU or GPU) | Yes | 8 GB tight, 12 GB comfortable (Google) | Pixel 9a GPU 232 reading / 6.9 writing tokens/s, long visit 4.6 min (measured); iPhone 17 Pro GPU 1,433 / 21.7 (Google) | **Chosen** (V2) |
| MedGemma 2 E4B on the phone, llama.cpp (GGUF, 5.65 GB) | Yes | 8 GB, tight | Pixel 9a CPU 40 / 6 tokens/s; long visit 7.5 min | Fallback runtime |
| Gemma 4 E2B on the phone (general model) | Yes | 6 GB+ | Pixel 9a 117 / 9.5 tokens/s | Rejected: left out an allergy (F4) |
| Llama 3.2 1B on the phone (today's) | Yes | All | Fast | Rejected (F3) |
| Apple's on-device model (iOS 26, Apple Intelligence phones) | Yes | iPhone 15 Pro and later | Not tested | Not medical, iPhone only; not pursued |
| MedGemma on the organization's server or own computer, after sync | No (waits for sync) | All | About 5 tokens/s writing on 4 vCPU (README, Facts): 3–6 min a note, one at a time | Later fallback (Phase 5), only where an org runs it ([README](README.md#running-it)) |
| Outside service (OpenRouter) | No | All | Fast | Has no MedGemma; patient text leaves; not for this request |

**Answer:** on the phone, yes, for phones with 8 GB or more, as a background job of a few minutes.
Phones that can't keep today's transcript; a server fallback can come later where an
organization runs one.

## Architecture decisions

**V1. On the phone, after the visit, offline.** The draft is made from the transcript already on
the phone, so no patient text leaves it. *Rejected:* server first, because Kyle's server is short
of memory and the app is built to work offline.

**V2. One model, one engine layer, shared with on-device MedGemma.** MedGemma 2 E4B through D1's
`MedGemmaOnDevice` (`feat/medgemma-on-device-d1`): LiteRT-LM with Google's `.litertlm` on both
phones, llama.rn with the server's GGUF as the iPhone fallback. Visit notes add a prompt and an
answer schema, not a runtime. It needs `run(system, user, schema)` with a longer answer (up to
about 2,000 tokens) and streaming progress; D1's interface has the first. *Rejected:* a smaller
model for smaller phones (F4); MLX and Cactus ([above](#engines-what-the-other-work-found)).

**V3. A background job, like post-call transcription.** One more job type in
`TranscriptionJobsContext`: start from the Patient Call note (**Draft SOAP note**) or offer it
when a transcript finishes, keep going if the clinician leaves the chart, resume on launch,
notify when ready, cancel at any time. Runs while the app is open; whether iOS lets it continue in
the background (and on the GPU) is checked in Phase 1.

**V4. The draft is an unpublished SOAP note.** `noteType: 'subjective'`, `draft: true`, same
visit as the call. Content gains an optional `drafted` block: model name, "on this phone",
the Patient Call note it came from, when. Each sentence keeps its transcript line numbers, shown
as a tap-to-see link. A banner says "Drafted by MedGemma from the call transcript. Check every
line." The Patient Call note is not changed. Publishing is the existing **Create Note** step by a
person.

**V5. Short answer format, forced JSON.** Sections as lists of sentences ending in their line
numbers (F7), schema-constrained where the runtime allows; thinking off.

**V6. Code checks after the model.** Drop line numbers that don't exist; if the transcript names a
side and the draft doesn't, flag it; a second short request lists "discussed, not started" items
shown above the plan (F2).

**V7. ICD-10 as unticked suggestions** checked against the bundled list (the phone's
`icd10cmCommon`/`icd10cmExtra`), shown with the official title; codes not on the list are dropped.
Nothing is added unless picked.

**V8. Device gate.** The button shows when the phone has 8 GB or more, enough free storage, and
the model downloaded; before loading it checks free memory (`os_proc_available_memory` on iOS).
Otherwise greyed with the docs link (README D4). Right after download the phone **prepares** the
model once (the first GPU load: 43 s to 3.7 min measured, F16), on charger, so the first draft doesn't wait for it.

**V9. The file from Hugging Face, shared with on-device MedGemma** (VN3). Phones download
`remoteHaus/medgemma-2-e4b-it-litertlm` on Wi-Fi: Google's unchanged file, public and ungated, with
`LICENSE`, `NOTICE`, `PROHIBITED_USE_POLICY.md` and `MODIFICATIONS.txt`. Checked 1 Jan 2027: its
sha-256 (`559f7104…e6f4d793`, 4,692,606,976 bytes) is the file this spike measured and D1's approved
file. One download serves specialty suggestions and visit notes. The organization's staff terms
carry the HAI-DEF use restrictions before phones download (OD14, OD19).

**V10. A record of every draft** (VN6, like README D8). The server writes a `medgemma_suggestions`
row when a draft note syncs up: `request = 'visit_note'`, the patient, `fingerprint` = sha-256 of
the transcript segments, `model` and the file's sha-256, `runs_on = 'phone'`, `source = 'phone'`,
`duration_ms`, `made_at`. `outcome` becomes `taken` (published unchanged), `changed` (published
after edits) or `ignored` (deleted), with who and when. No transcript or note text in the row; the
draft note is the content. `suggestions` holds the ICD-10 codes offered. When on-device jobs land,
the same key registers as a job (on-device-jobs J10).

**V11. The patient is told** (VN4). The join screen's notes text
(`transcriptionBody` in `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`,
eight languages) gains one sentence: the phone may also draft a note from it for the doctor to
check. Translated with the glossary workflow and reviewed before release.

**V12. Beta** (README D7), and an admin switch per organization, off by default.

## How the shared rules apply

| README rule | Here |
| --- | --- |
| D1 optional, D4 greyed with a link, D5 suggestions only, D7 Beta | Apply as written |
| D2 connection setting, D3 server flag, D9 batches, D10 free server memory | Don't apply (no server). The server only says whether the organization switched it on and where phones get the file |
| D6 least data out | Met by not leaving the phone |
| D8 record of suggestions | A `medgemma_suggestions` row per draft, outcome from publish or delete (V10) |

## Flow

```
Video call ends ─► transcript job (exists) ─► Patient Call note
                                              │
                         phone ≥ 8 GB, model on phone, switch on?
                              │ no ─► nothing changes
                              │ yes
                              ▼
                   "Draft SOAP note" (on the note, or offered when the transcript is done)
                              ▼
            draft job: load model ─► read transcript ─► write draft ─► checks (V6, V7)
                              ▼
            unpublished SOAP note, banner, line links ─► notification
                              ▼
            clinician edits ─► Create Note (person)          ─► syncs when connected
```

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Patient chose **Join without notes** | No transcript, so no draft | 1 |
| Transcript in a language the speech engine doesn't support | No draft button (the transcript is already marked unreliable) | 1 |
| Not enough free memory at the start | Don't load; say so; offer again later | 1 |
| App closed or phone locked mid-draft | Job resumes on launch (V3); partial output is thrown away | 1 |
| Phone hot or battery low | Ask before starting under 20 % battery; let the OS slow it | 1 |
| Two drafts for one call | Second tap opens the existing draft | 1 |
| Clinician deletes the transcript | The draft stays a normal draft; its line links say the transcript is gone | 1 |
| Model file changed or corrupt | Checksum fails, file deleted, download offered again | 1 |
| Transcript with mis-heard words | Out of the model's reach; the banner says to check every line | 1 |
| In-person visit, one microphone, no speaker labels | Phase 3 decides: label "Speaker 1/2", or ask the clinician to start and stop | 3 |
| Very long visit (over ~5,000 tokens) | Split by time, draft each part, merge sections | 3 |

## Phases

### Phase 0: shared contract, no behaviour change (done, 2 Jan 2027, branch `visit-notes-p0`)

- [x] `packages/shared/src/medgemma/visit-notes/` (entry point `@firstline/shared/medgemma/visit-notes`):
  `prompt.ts` (both requests, schemas, `VISIT_NOTE_PROMPT_VERSION`), `answer.ts` (line numbers
  split off, out-of-range ones dropped and counted), `checks.ts` (sides, ICD-10 against a code
  list), `draft.ts` (`buildVisitNoteDraft`, `transcriptFingerprint`), `sha256.ts`, with tests
- [x] The four transcripts and expectations copied into `fixtures/` (the spike folder stays as its
  record), with the spike's recorded MedGemma answers in `fixtures/answers/`; a test scores them
  as the spike did. `pnpm --filter @firstline/shared eval:visit-notes --url …` runs the fixtures
  against any llama.cpp server
- [x] `drafted` block on `SubjectiveNoteContent` (`DraftedNoteInfo`, optional; old notes unchanged)
- [x] Docs page stays "planned"; its frontmatter lists the contract

**Done when:** the package's tests pass, and the script gives the spike's results on the Mac.
*Met:* 20 new tests, 3,147 in the package, all pass; four deliberate breaks each caught. On the
Mac (MedGemma 2 E4B Q4_K_M, Metal, 2 Jan 2027) the note scores as the spike's short-format run:
T1 8/9, T2 12/12, T3 4/5, T4 6/6, nothing wrong, same output length (518, 945, 272, 451 tokens).

What Phase 0 measured and decided on the way:

- **The second request works** (V6): it recovered "antibiotics not started until the photo" (T1,
  so 9/9 with the list) and "draining the knee not done today" (T4), both missed in every spike
  run. About 2 s on the Mac (44–96 tokens). On the Pixel 9a GPU about 15–25 s by the spike's rates
  (the transcript is read again at ~230 tokens/s, then 7 tokens/s; estimate, not run on the phone).
- **It repeats itself on the long visit** (T2: one insulin line up to five times). Telling it
  "each thing once" made that worse, so code drops word-for-word repeats instead; two near-repeats
  of "insulin not started" stay. T3's item ("surgery not needed") is not a postponed action; the
  clinician deletes it.
- **"Not started" items end the plan text** as `Not started: …` lines, so the published note
  carries them even before Phase 1's list view; `drafted.notStarted` keeps them with their lines.
- **The side check** flags T3's recorded and fresh drafts (wrist side left out, `side_missing`).
  It reads English side words next to a body part, "on/than the left", and keeps the side after a
  spoken correction ("the right wrist, sorry, no, the left"). Arabic side words aren't read.
- **ICD-10**: T2 kept `L97.419` and `E11.9` (on the list, official titles) and dropped `M54.5`;
  T4 dropped `M25.51`. `L97.419` is heel and midfoot, not the big toe: on the list but wrong,
  which is why nothing is preselected.
- **One prompt line added** to the spike's: "Write the note in English, whatever language the
  patient speaks" (the spike put that in T4's setting line). Same T4 result.

### Phase 1: iPhone, draft from a video call transcript (needs an app release)

Waits for D1 on main (`feat/medgemma-on-device-d1`: `MedGemmaOnDevice`, the LiteRT-LM engine, the
two iOS entitlements, the Settings row and the Hugging Face download).

- [ ] Visit-note prompt through `MedGemmaOnDevice` (V2); measure on an 8 GB and a 12 GB iPhone
- [ ] Admin switch for visit notes (V12)
- [ ] Join text sentence in eight languages (V11)
- [ ] Server: the `medgemma_suggestions` row on sync, outcome on publish or delete (V10)
- [ ] Device gate (V8); **Draft SOAP note** on the Patient Call note; the job in
  `TranscriptionJobsContext` (V3); notification
- [ ] Draft view: banner, line links, "discussed, not started" list, ICD-10 suggestions (V4, V6, V7)
- [ ] Beta badge; docs page rewritten from "planned" to how it works

**Done when:** on a real 8 GB iPhone, a made-up call with 10 minutes of talk gives a draft within 5 minutes
with the app open, nothing is published without a tap, and a phone under 8 GB shows the greyed
button with the docs link.

### Phase 2: ICD-10 and CPT polish, web view

- [ ] Web shows the draft's line links next to the transcript after sync

### Phase 3: in-person visits

- [ ] Record a visit without a call (one microphone), consent screen, then the same draft job

### Phase 4: Android

With the Android release (and the speech work on `feat/tinyasr-voice`). D1's LiteRT-LM Android
engine already carries it; this phase adds Android call transcripts.

### Phase 5: server fallback

Where an organization runs MedGemma (README Phase 2), phones without the model can queue the
transcript for the server once synced. Needs the README's Phase 0 first.

## Coordinating with

- **MedGemma folder** ([README](README.md)): same model and terms; this request adds the phone as
  a place to run. Its record (D8, `medgemma_suggestions`) is reused (V10).
- **On-device MedGemma** (branches `docs/medgemma-on-device`, `feat/medgemma-on-device-d1`;
  [on-device-jobs.md](on-device-jobs.md) on main): owns the engine, the file and the Settings row.
  Visit notes build on D1 and never add a second runtime or download. Its D5 registers drafts as
  jobs (J10).
- **Voice dictation with TinyASR** (`origin/feat/tinyasr-voice`, board `voice-tinyasr`): speech
  packs download to phones too; use one answer for where phones get model files (V9).
- **Languages** (`feat/languages`): the draft is written in English for now; a clinician language
  setting would change the instructions only.

## Open questions

Board **visit-notes** (https://questions.testing.firstline.care/b/visit-notes): VN1–VN6 answered
([decisions](#decisions-round-1-kyles-answers)). None open.

## Tracking

| Phase | Status |
| --- | --- |
| Spike | Done (30 Dec 2026) |
| Round 1 answers | Folded in (1 Jan 2027) |
| 0 | Done on `visit-notes-p0` (2 Jan 2027), not merged |
| 1 | Waits for D1 on main |

Next task: merge Phase 0; Phase 1 once D1 is on main.
