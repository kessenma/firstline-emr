# Request: draft a note from a visit, on the phone

Status: spike done, plan round 1 (30 Dec 2026, branch `visit-notes-spike` from `main` at
2c62c0d2). Nothing built. Part of the [MedGemma folder](README.md), but it runs **on the phone**,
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
| F9 | Google's `.litertlm` is gated on Hugging Face; the open GGUF is 5.65 GB | spike, Finding 9 | The organization downloads it once and serves it to its phones (V9) |
| F10 | iOS: a model over ~2 GB needs the extended virtual addressing entitlement; Firstline's entitlements have neither it nor the increased memory limit | `apps/mobile/ios/FajrEMR/FajrEMR.entitlements` | An app release with new entitlements (Phase 1) |
| F11 | react-native-executorch (0.8.4 in the app) has Gemma 4 E2B from 0.9.1 but no E4B or MedGemma export | `apps/mobile/package.json`; [supported models](https://docs.swmansion.com/react-native-executorch/docs/next/fundamentals/supported-models) | A second on-device runtime (V2) |
| F12 | The post-call transcription runner already lives at app level, survives leaving the chart, resumes on launch and notifies when done | `apps/mobile/src/contexts/TranscriptionJobsContext.tsx` | The draft job is one more job type there (V3) |
| F13 | Model downloads already report progress app-wide | `apps/mobile/src/contexts/DownloadProgressContext.tsx` | Reuse for the 4.7 GB download |
| F14 | The Android app builds but isn't published; the Pixel numbers stand in for mid-range Android staff phones | `apps/docs/content/docs/about/roadmap.mdx` | Android is a later phase |
| F16 | LiteRT-LM 0.21.0 on the Pixel 9a GPU: long visit 275 s against 452 s (llama.cpp CPU); reading 232 tokens/s, writing 6.9; 4–4.6 GB, mostly graphics memory; first load 3.7 min and a 2.5 GB cache; its CPU path is 3× slower than llama.cpp | spike, LiteRT-LM on the Pixel 9a | GPU via LiteRT-LM; prepare after download (V8); llama.cpp for phones without a usable GPU |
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

**V2. One model: MedGemma 2 E4B. Runtime: LiteRT-LM** (Google's own build, GPU on both platforms,
low host memory per Google), through a React Native module (`react-native-litert-lm` or our own
thin module over LiteRT-LM's Swift and Kotlin APIs). llama.cpp (llama.rn) stays the fallback if
LiteRT-LM's GPU path fails on a phone class (its CPU path was 3× slower than llama.cpp, F16).
*Rejected:* a smaller model for smaller phones (F4).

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
model once (the 3.7-minute first GPU load, F16), on charger, so the first draft doesn't wait for it.

**V9. The organization provides the file.** An admin downloads the model once (accepting
Google's terms) and puts it on the organization's Firstline server; phones fetch it on Wi-Fi from
there and check a fixed checksum. Same question as the speech packs (`voice-tinyasr` board, Q7).
Firstline doesn't host or ship the weights (README, Licence).

**V10. Beta** (README D7), and an admin switch per organization, off by default.

## How the shared rules apply

| README rule | Here |
| --- | --- |
| D1 optional, D4 greyed with a link, D5 suggestions only, D7 Beta | Apply as written |
| D2 connection setting, D3 server flag, D9 batches, D10 free server memory | Don't apply (no server). The server only says whether the organization switched it on and where phones get the file |
| D6 least data out | Met by not leaving the phone |
| D8 record of suggestions | The draft note itself records model and origin (V4); no separate table in Phase 1 (VN6) |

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

### Phase 0: shared contract, no behaviour change

- [ ] `packages/shared/src/medgemma/visit-notes/`: the instructions, the answer shape, the
  checks of V6 and V7 as plain functions with tests
- [ ] The made-up transcripts and expectations move from the spike into the package's tests; a
  script runs them against any llama.cpp server (Kyle's Mac) so prompt changes can be compared
- [ ] `drafted` block on `SubjectiveNoteContent` (optional; old notes unchanged)
- [ ] Docs page stays "planned"

**Done when:** the package's tests pass, and the script gives the spike's results on the Mac.

### Phase 1: iPhone, draft from a video call transcript (needs an app release)

- [ ] Runtime module (V2) and the two iOS entitlements (F10); measure on an 8 GB and a 12 GB iPhone
- [ ] Download from the organization's server with progress and checksum (V9, F13); admin upload
  and switch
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

With the Android release (and the speech work on `feat/tinyasr-voice`).

### Phase 5: server fallback

Where an organization runs MedGemma (README Phase 2), phones without the model can queue the
transcript for the server once synced. Needs the README's Phase 0 first.

## Coordinating with

- **MedGemma folder** ([README](README.md)): same model and terms; this request adds the phone as
  a place to run. Its Phase 0 (connection, admin section) is not needed for Phases 0–4 here.
- **Voice dictation with TinyASR** (`origin/feat/tinyasr-voice`, board `voice-tinyasr`): speech
  packs download to phones too; use one answer for where phones get model files (V9).
- **Languages** (`feat/languages`): the draft is written in English for now; a clinician language
  setting would change the instructions only.

## Open questions

On the board **visit-notes** (https://questions.testing.firstline.care/b/visit-notes), each with the recommended answer first.

| # | Question | Recommended default |
| --- | --- | --- |
| VN1 | Which phones must it run on? | 8 GB and up; others keep the transcript |
| VN2 | Runtime | LiteRT-LM on the GPU, llama.cpp as fallback |
| VN3 | Where phones get the 4.7 GB file | The organization's own Firstline server, on Wi-Fi |
| VN4 | Does today's call consent cover a drafted note? | Yes, but the patient's join text adds "and a draft note for the doctor" |
| VN5 | First slice | Video-call transcripts only; in-person later |
| VN6 | A record of drafts beyond the note itself? | No, the note records model and origin |

## Tracking

| Phase | Status |
| --- | --- |
| Spike | Done (30 Dec 2026) |
| 0 | Not started |
| 1 | Not started |

Next task: Kyle's answers on the board, then Phase 0.
