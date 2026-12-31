# Request: phones help the server with MedGemma jobs, without running anything twice

Status: plan, round 1, nothing built. Written 31 Dec 2026 on `docs/medgemma-telehealth` from `main` at
d9610b28, with the server side as it stands on `feat/medgemma-p0-p1` (f92cf04a) and the phone
runtime as planned in [visit-notes.md](https://github.com/kessenma/firstline-emr/blob/visit-notes-spike/docs/features/medgemma/visit-notes.md)
(branch `visit-notes-spike`, 0fc2f2b4). Part of the [MedGemma folder](README.md): D1–D10 and R1–R7
apply and are not repeated. The specialty and look-first prompts were measured on a Pixel 9a
for this plan ([Measured on the Pixel 9a](#measured-on-the-pixel-9a)).

## Kyle's words

> If you also want to test the on device med Gemma features on the pixel that would be helpful
> too. Not sure… how flushed out you got that UX though, and how it could / would interact with
> the server. I'd like it to be complementary for when the server is overwhelmed and when users
> use their own phones the same jobs aren't ran twice on the server too. So medgemma can be used
> for other activities if needed.

Earlier (MGT1): "I'd also like to explore using medgemma on devices to help with the server load."

## Goal

When the organisation's MedGemma server falls behind, staff phones that already carry the model
run some of the **same** jobs the hourly batch would have run, for patients already on that phone.
A phone's answer goes back to the server, is checked exactly like a server answer, and is stored
in the same record. **A job is done once**: by the server or by one phone, never both. The server
then has time left over for requests that don't fit its schedule today (the brief, visit-notes
fallback).

## Who and where

- **Helpers:** triage staff and admins on the phone app. They hold every chart
  (`sync_scope = 'all'`, `apps/powersync-server/config/sync-rules.yaml`, "Who holds which chart"),
  so their phones hold every `to_triage` patient the specialty and look-first jobs need. Doctors'
  phones hold only their own charts (`patient_access`) and help only with jobs on those (later job
  types).
- **Who sees the results:** triage, on the web and the phone, as today: a suggestion made on a
  phone looks the same as one made on the server. Admins see where each ran in the record.

## Today without phones

The batch runner on `feat/medgemma-p0-p1` (`apps/web/lib/medgemma/`) runs every 1–24 hours from
`instrumentation.ts`, at most 50 patients, oldest first; on "this server" it waits when under 4 GB
is free (`batchGate.ts`) and tells admins once a day. Each answer is a row in
`medgemma_suggestions` (request, patient, `fingerprint` = sha-256 of the fields sent and the list
offered, state, suggestions, reason, confidence, model, `runs_on`, `source`, outcome). The phone app
has no MedGemma model; its MedGemma buttons are greyed (`apps/mobile/src/components/my-cases/MedGemmaButton.tsx`).

## What this rests on

| From | Fact | Used here |
| --- | --- | --- |
| feat/medgemma-p0-p1 | `medgemma_suggestions` with an input fingerprint and outcomes; `/api/server-info` carries `medgemma {available, hidden, features, suggestNow, nextRunAt}`; batch gate on free memory | The job key reuses the fingerprint; the phone flag rides on server-info |
| Visit notes V2, V8, V9, F16 | One model on phones: MedGemma 2 E4B via LiteRT-LM (llama.cpp fallback); 8 GB+ phones; the file comes from the organisation's server; prepare once after download | Same file, runtime and gate; nothing new to download |
| Telehealth MGT7 | No number shown; "unsure, check the form" under 90; "needs a person" for too-thin forms with no model call | Applied by the server to phone answers too |
| Telehealth MGT8, gate | Look-first flag passed with the WHO danger-sign list; every request passes the gate on the build that ships | The phone build passes the gate on its own (J8) |
| README R4, MG10 | Batches every 1–24 hours; no batch while the web image builds | Both are reasons a server is "behind" |
| This plan's Pixel run | Pixel 9a GPU: ~8.6 s a specialty job, ~7.4 s a flag, answers agree with the server's | Phones are worth asking; about 2× the 8 GB ARM server per job |

## Which jobs a phone may run

| Job | On a phone? | Why |
| --- | --- | --- |
| (a) Specialty suggestion (batch) | **Yes, first** | Short (≈ 300 tokens in, 50 out); every `to_triage` patient is on triage phones; the answer is a list pick the server can check |
| (d) Look-first flag (batch) | **Yes, with (a)** in the same claim, flag first | Short; same fields; a boolean the server can check. A phone can make the flag *sooner* than the hourly batch |
| (b) Arabic case brief | **Later**, only after it passes the gate (it fails as built) | ≈ 40–60 s on the server, est. 25–35 s on the Pixel; free text is harder to check than a list |
| (b) English version of the brief (MGT3 extra) | On the doctor's own phone, on demand, **not** a shared job | A personal extra; nobody else would run it |
| (g) Visit notes | Phone-only by nature (the transcript is on the phone) | Registered as a job (J10) so the visit-notes server fallback never redoes one |
| (c) Draft questions | On the asking person's phone, on demand, later | A person is waiting; not a batch job |
| Suggest now, the admin test prompt | **Server only** | A person on the web is waiting for the server's answer |
| (i) Repeat complaint | **Server only** for now | Reads across a patient's past requests; keep cross-request reads on the server |
| Any job for a patient the phone doesn't hold | **Never** | Privacy rule (J6) |
| Any job when the phone's model build isn't approved | **Never** | Gate rule (J8) |

## Architecture decisions

**J1. One shared job record: a small `medgemma_jobs` table.** Job key = `request` + `patient_id` +
`fingerprint` (the fingerprint already built on `feat/medgemma-p0-p1`), unique. Columns: `state`
(`open`, `leased`, `done`, `needs_person`, `failed`), `lease_holder` (`server` or a phone: user id +
device id), `lease_until`, `attempts`, `answer_id` → the `medgemma_suggestions` row, `late_answers`
(count, and the later answers' picks only, for the agreement count; never shown). Server-only, like
`medgemma_suggestions`; no sync rule names it. *Rejected:* lease columns on `medgemma_suggestions`
itself: the record would fill with rows that are only claims, and its counts (`waiting`, `taken`)
would need a filter everywhere.

**J2. The server also takes leases.** The batch runner claims its 50 jobs through the same function
(`lease_holder = 'server'`, lease = the batch's time box), so a phone can never claim what the batch
is running and the batch skips every key that is `leased` (lease not expired) or `done`. One code
path for both; the "needs a person" rule (too-thin form) is applied **at claim time on the server**
and marks the key `needs_person` with no model call, so no phone ever gets a too-thin form.

**J3. A lease, granted by the server, with an expiry.** `POST /api/medgemma/jobs/claim`
`{requests, max (≤ 5), device, modelBuild}` → up to 5 job keys `{request, patientId, fingerprint,
promptVersion, list, leaseUntil}`, leased for **10 minutes** (5 jobs × ~16 s on the Pixel, with room
to spare). The claim returns ids and the fingerprint only: **no patient text** goes to the phone
(J6). A phone that can't finish posts `release` for the rest; one that goes quiet lets them expire,
and the next batch or phone takes them.

**J4. A phone's answer is checked like a server answer.** `POST /api/medgemma/jobs/result`
`{key, fingerprint, promptVersion, modelBuild, answer, durationMs}`. The server: the build is
approved (J8); the prompt version is current; the fingerprint still matches the patient's details
**now**; the answer goes through the **same parser** as server answers (names only from the
organisation's list, at most three, reason cut to 12 words, confidence 0–100; flag a boolean); then
it is stored as a `medgemma_suggestions` row with `runs_on = 'phone'`, `source = 'phone'` and the
model build. Invalid answer: `no_answer` (`why = 'invalid'`), the key goes back to `open` once
(a second invalid answer from any runner makes it `failed`, as a server error does).

**J5. First valid answer wins.** The insert is `ON CONFLICT (key) DO NOTHING` on the answered key.
A later answer for a `done` key (a phone that came back after its lease expired and the batch ran
it, or two runners after an expiry) is **not stored as a suggestion and not shown**; it adds one to
`late_answers` with its picks, so the admin can see how often phone and server agreed when both ran.
A late answer for a key nobody finished is accepted (its lease expired, but it is still the first
valid answer).

**J6. Phones run jobs only for charts they already hold.** The server grants a key only if the
person may open that chart by the chart rule (`evaluateChartAccess`, the same rule sync uses). The
phone builds the prompt **from its own synced data** with the shared prompt builder and computes the
fingerprint itself; if its patient isn't synced yet or its fingerprint differs from the claim's (its
copy is older or newer than the server's), it releases the key with `why = 'stale'` instead of
running. A phone never fetches a patient to help. Nothing leaves the phone but the answer.

**J7. When phones help: the server says "behind".** The server computes it each minute (the sweep
that already runs) and serves it on `/api/server-info` →
`medgemma.phones = {help, behind, requests, approvedBuilds}`. Behind is any of:

- the open jobs × the server's seconds per job (from `lastRunMs / lastRunCount`) won't finish before
  the next slot (the queue is longer than one batch can do);
- a batch is overdue: `nextRunAt` passed more than 15 minutes ago, or the last batch waited for
  memory (`lastPostponedAt` in this slot), or a web image is building (MG10);
- the model connection is down (health check failed), or no model is connected and the admin chose
  phones only (question ODJ2).

The admin switch (`System Tools → MedGemma → Phones may help`: Off · When the server is behind ·
Always) and the approved builds change rarely, so they also ride in `org_reference` for phones that
start offline; "behind" changes often, so it is read from server-info. A stale flag costs one claim
that comes back empty.

**J8. The phone's build passes the gate on its own.** LiteRT-LM's `.litertlm` is a different file
and runtime from the server's GGUF, so it passes the [telehealth gate](telehealth.md#evaluation-gate-before-anything-ships)
on its own (same bars, same sets). The server keeps the list of approved builds (file sha-256 +
runtime version); a phone with another build gets no keys. The Pixel run below is a pre-check (20 +
20 cases), not the gate.

**J9. Phone conditions** (all, checked before each claim): the person opted in; the admin switch is
on and the request is on; the model is downloaded and **prepared** (visit notes V8); 8 GB or more and
enough free memory now; **charging, or battery ≥ 50%**; on Wi-Fi or another unmetered network;
thermal status nominal or light (`PowerManager.getCurrentThermalStatus()` < MODERATE on Android,
`ProcessInfo.thermalState` nominal or fair on iOS); and either the app is open and idle (no call,
no recording, no visit-notes draft running, screen on) or the OS gave a background window that
keeps the CPU awake (Phase J3); on the Pixel a dozing phone ran jobs about 5× slower. A
visit-notes draft or anything the person starts always comes first: the helper finishes its current
job (≤ 10 s) and releases the rest.

**J10. Visit notes become jobs too.** When visit notes land, a draft started on a phone registers its
key (`visit_note` + patient + transcript fingerprint) as `leased` by that phone, so the visit-notes
server fallback (its Phase 5) skips it, and the other way round.

**J11. Same rules, no new numbers.** The server applies MGT7 to phone answers exactly as to its own:
"unsure, check the form" when the stored confidence is under 90, "needs a person" by the too-thin
rule (J2). No confidence number is shown anywhere, on the phone or in the record. The look-first flag
stays Beta, behind its admin switch, never the safety net.

**J12. What the server gains.** Every job a phone finishes is one the batch skips. With "When the
server is behind", phones absorb the overflow; with "Always", the batch only picks up what phones
leave, the model sleeps more (`--sleep-idle-seconds`), and the server's hour goes to work that
doesn't fit it today: the brief (b) (≈ 50 × 40 s, too long for an hourly batch on 8 GB), Suggest now,
and the visit-notes fallback for phones without the model.

## How it shows

**Phone, Settings → MedGemma** (only when the admin switch is on and the phone has 8 GB or more):

```
Help with MedGemma on this phone  (Beta)                          [  ○ ]
  Runs MedGemma suggestions for patients already on this phone when your
  server is busy. Only on Wi-Fi, while charging or above 50 % battery,
  with the app open.
  Model: MedGemma 2 E4B · 4.7 GB · Downloaded · Ready   [Remove]
         (or: Not downloaded · [Download on Wi-Fi] · needs 4.7 GB free)
         (or: Preparing… keep the phone on charger, about 1–4 minutes)
  Today: helped with 23 suggestions
```

The same download serves visit notes; removing it says so. Turning it off releases any held keys.

**The record** (admin, System Tools → MedGemma → record, which lists `medgemma_suggestions`): each
row gains a small "ran on a phone" (with the person's name) or "ran on the server". Triage's own
suggestion line is unchanged ("Suggested (Beta) …", "unsure, check the form", "needs a person"):
where it ran doesn't change what it means, and no number is shown.

**Admin, System Tools → MedGemma:** "Phones may help: Off · When the server is behind · Always",
the requests phones may take, the approved model build; and a small table, today and last 7 days:

| | Server | Phones |
| --- | --- | --- |
| Jobs done | 41 | 23 |
| Phones that helped | – | 3 |
| Late answers dropped (agreed / differed) | – | 2 (2 / 0) |
| Released as stale or expired | – | 4 |

Plus a status line: "Server: behind since 10:05 (queue longer than one batch)" or "keeping up".

## Flow

```
instrumentation sweep (each minute) ─► behind? ─► /api/server-info medgemma.phones.behind
                                                         │
phone: opted in · switch on · build approved · prepared · charging/≥50% · Wi-Fi · cool · idle
                                                         │ yes
                                                         ▼
POST claim (≤5) ─► server: chart rule · too-thin → needs_person · lease 10 min ─► keys (no text)
                                                         ▼
phone: build prompt from its own synced chart ─► fingerprint matches? ── no ─► release (stale)
                                                         │ yes
                                                         ▼
LiteRT-LM, JSON schema forced ─► POST result ─► server: build · prompt version · fingerprint now
                                                   · same parser ─► first valid wins (J5)
                                                         ▼
medgemma_suggestions (runs_on = phone) ─► triage sees it like any suggestion
batch runner: skips leased and done keys; takes open and expired ones
```

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Phone goes offline mid-claim | Finishes what it can, holds the answers; posts when back. Key still open → accepted; key done → a late answer (J5) | J0 |
| Lease expires, nobody posted | The key is `open` again; the next batch or phone takes it | J0 |
| Phone and server both answer (after an expiry) | First valid stored and shown; the second counted in `late_answers` (agreed or differed), never shown | J0 |
| Two phones claim at once | One `UPDATE … WHERE state = 'open' OR lease_until < now() RETURNING` per key: only one gets it | J0 |
| Patient's details change after the claim | The phone's fingerprint differs → released as stale; or the server rejects the result (fingerprint not current) and the key for the new details is a new job | J0 |
| Answer invalid (off the list, not JSON) | `no_answer`, key back to open once; second invalid → `failed` | J0 |
| Answers conflict (phone says A, server would say B) | Not detected unless both ran; then counted. The phone build is gated on its own (J8) | J0 |
| Phone build not approved (other file, older runtime) | No keys; Settings says "This phone's model isn't the approved one" with Download | J1 |
| Prompt changed on the server, phone app older | Result refused (prompt version); the phone stops claiming until the app updates | J1 |
| Admin turns phones off | Claims stop; held leases run out; answers posted after that are still checked and accepted if first | J0 |
| Person loses chart access mid-claim | The server re-checks the chart rule at result time; refused | J0 |
| Phone unplugged below 50 %, gets hot, leaves Wi-Fi | Finishes the current job, releases the rest | J1 |
| Person starts a visit-notes draft or a call | Same: the helper yields | J1 |
| Model not prepared yet (first GPU load) | No claims until prepared; preparation runs on charger after download (visit notes V8) | J1 |
| Demo space | Claims are scoped to the visitor's space like everything else; the demo server keeps phones off | J0 |
| No model connected, admin chose phones only | Phones are the only runner; "behind" is always true; Suggest now stays greyed | J1 (if ODJ2 allows) |

## Phases

### Phase J0: the server seam, no phone change (can land right after `feat/medgemma-p0-p1`)

- [ ] `medgemma_jobs` (J1) with a migration; the batch runner claims through it (J2), with the
  too-thin rule at claim time; no change in what the batch does
- [ ] `medgemma_suggestions`: `runs_on` gains `phone`, `source` gains `phone`, a `model_build` column
- [ ] `packages/shared/src/medgemma/jobs/`: the specialty and flag prompt builders, the fingerprint
  and the answer parser as plain functions, used by the server now and by phones later; a
  `promptVersion`
- [ ] `claim`, `result`, `release` routes behind the admin switch (off by default), with the chart
  rule and J4's checks; "behind" computed in the sweep and shown in the admin section;
  `/api/server-info` `medgemma.phones`
- [ ] A test client (script) that claims, runs the prompt on a llama.cpp server or LiteRT-LM on a
  phone over adb, and posts

**Done when:** the batch's results are unchanged on the existing tests; the script claims 5, posts 5,
the batch skips them and the record shows "ran on a phone"; an expired lease is taken by the batch;
a late answer is counted and not shown; a too-thin form is never leased.

### Phase J1: iPhone helper, app open (waits for visit-notes Phase 1)

Needs visit-notes Phase 1's runtime module, iOS entitlements, download from the organisation's
server and device gate.

- [ ] The phone build passes the gate (J8) on an 8 GB iPhone; the build goes on the approved list
- [ ] Settings row; the claim loop with J9's conditions; posting with an outbox for offline answers
- [ ] Admin: phones switch, approved build, the server/phones table

**Done when:** with the server stopped, an iPhone on charger with the app open clears 20 waiting
specialty suggestions, triage sees them as usual, and restarting the server runs none of them again.

### Phase J2: Android (waits for visit-notes Phase 4)

Same as J1 on Android once the Android app ships; the Pixel numbers below are its first measurement.

### Phase J3: background window (waits for visit-notes Phase 1's background check, V3)

Android WorkManager with `requiresCharging`, unmetered network and device idle; iOS
`BGProcessingTask` with `requiresExternalPower`, **if** visit-notes Phase 1 finds the GPU usable in
the background on iOS. Until then: app open only.

### Phase J4: more job types

- [ ] (b) the Arabic brief, once it passes the gate on both builds
- [ ] Visit-notes drafts registered as jobs (J10), with visit-notes Phase 5

## Measured on the Pixel 9a

31 Dec 2026, Kyle's Pixel 9a (Tensor G4, 8 GB, Android 16), on a USB charger. LiteRT-LM 0.21.0,
Google's `medgemma-2-e4b-it.litertlm` (4.69 GB), GPU, context 8192, thinking off, greedy, **JSON
schema forced** through LiteRT-LM's response format (`ResponseFormat.json`, LLGuidance), the same
schema the server runs used (list as an enum). A throwaway app loads the model once and runs every
job in a fresh conversation, built from the visit-notes spike's app. Same prompts as the server runs
(`run.py`'s specialty prompt with the 11-name list; `run_flag_retry.py`'s WHO danger-sign flag).
20 specialty cases from `cases.json` (9 common, 3 mental health, 4 red flags, 2 vague, 1 refill,
1 injection) and 20 flag cases from `cases_flag_retry.json` (10 red flags, 10 near-misses). Raw
answers, samples and scores:
[`spikes/medgemma-telehealth-arabic/results/pixel/`](../../../spikes/medgemma-telehealth-arabic/results/pixel/README.md).

**Speed** (GPU unless marked; LiteRT-LM's own counters):

| | Specialty | Specialty + confidence (the shipped prompt, MGT7) | Look-first flag (WHO list) |
| --- | --- | --- | --- |
| Jobs | 20, run twice | 20 | 20, run twice |
| **Time per job**, median (range) | **8.6 s** (7.4–9.9) | 10.3 s (9.2–11.9) | **7.4 s** (7.1–7.7) |
| Tokens in / out, median | 299 / 47 | 328 / 56 | 581 / 26 |
| Reading / writing, tokens/s | 234 / 7.4 | 245 / 7.4 | 230 / 7.3 |
| CPU, phone awake (3 jobs each) | 13.9 s (13.4–15.4); 71 / 5.6 tokens/s | – | 14.1 s (14.0–14.2) |
| Server, for comparison | 1.9 s (Mac mini, Metal); ~17 s (8 GB ARM server, estimate) | – | 1.1–1.4 s; ~13 s |

**Agreement with the server's MedGemma** (same cases, same prompts, same schemas):

| | Result |
| --- | --- |
| Specialty | **Same first choice 19/20** (c11: Family medicine before Internal medicine; the labels allow both). The same three in any order 14/20, same order 10/20; the phone's first was always in the server's three (20/20). Against the labels: first right 17/20 on both, in the three 20/20 on both |
| Specialty + confidence | Same first 19/20. **"Unsure, check the form" (under 90) the same on 18/20**: the phone marked 8 unsure, the server 6 (c03: 85 against 90; p02: 85 against 90, where both put Psychiatry first for an epilepsy refill the labels give to Internal medicine). Its numbers cluster the same way (95, 90, 85) |
| Look-first flag | **Same flag 20/20**: red flags 10/10, false alarms 0/10, as on the server. Reasons differ in wording only |
| Invalid answers | **0 of 100** on the GPU (and 0 of 12 on the CPU) with the schema forced by LiteRT-LM; no fallback parsing needed |
| Repeat | The cold and warm runs gave the same answer, character for character, 40/40 (greedy) |

**Load, memory, battery, heat:**

| | Measured |
| --- | --- |
| First load after install (GPU) | **43 s**, writing a 2.75 GB GPU cache (the visit-notes run took 221 s; the cause of the difference was not looked into) |
| Later loads | **6.6 s** (GPU); CPU 86 s |
| Memory | **4.3 GB** held (PSS peak), 3.7 GB of it graphics memory; same as visit notes |
| Battery | No drop to measure: the phone sat at its 80 % charge limit on the charger ("Not charging"), so the charger carried the load: 80 → 80 %, battery counter −2.5 mAh over 40 jobs. Charger input: **4.8 W** while running against 0.8 W idle with the screen on. From that, **about 0.009 Wh a job**, so roughly 2 % of the 9a's ~19.7 Wh battery for 40 jobs, ~5 % for a 50-request batch (100 jobs, ~14 min) on battery (estimate, not measured unplugged) |
| Heat | 40 warm jobs (5.5 min): skin 28.5 → 34.6 °C, SoC 37 → 45 °C, GPU sensor peak 71 °C, battery 27 → 32 °C; 20 more jobs: skin 35.5 °C. Thermal status 0 (no throttling) throughout; Android's first skin step is 39 °C |

**What it changes in the plan:**

- **A phone is worth asking.** One Pixel does a specialty + flag pair in ~16 s: ~225 requests an hour
  if left running, about twice the 8 GB ARM server's estimate (~30 s), a fifth of the Mac mini's
  speed. One triage phone on charger clears a 50-request backlog in ~14 minutes.
- **Same answers, near enough, for these two jobs.** The differences were in the second and third
  names and in the unsure mark on two forms, never in the department or the flag. That supports J5
  (first valid answer wins, no second opinion), but 40 cases are a pre-check: the phone build still
  passes the full gate on its own (J8).
- **Heat and battery set J9's limits**: charging or ≥ 50 %, stop at moderate thermal status; skin
  temperature rose about 1 °C a minute, so claims stay small (5) and a long session will reach the
  first throttling step after roughly 10 minutes of continuous jobs (extrapolated, not reached).
- **GPU first; the CPU is a usable fallback, if the phone stays awake.** Awake, the CPU path gave the
  same picks with 0 invalid answers in 14 s a job (against 8 s) and drew more (~7 W at the charger
  against ~4.8 W). A first CPU run while the screen had dozed off ran at 10 / 1.6 tokens/s (65–75 s
  a job) and sped up the moment the phone was unlocked. So **a helper runs only with the screen on
  (app open) or inside an OS background window that keeps the CPU awake** (J9, Phase J3). The
  visit-notes run's slow CPU numbers (11 / 1.7 tokens/s, "cause not confirmed") may have the same
  cause; not checked.
- **The first load is short enough** (43 s here, up to 3.7 min in the visit-notes run) to do once on
  charger right after download (visit notes V8); after that, 6.6 s.
- **Not tested:** an iPhone; the drain unplugged; running in the background; the brief; more than
  ~10 minutes of continuous jobs.

## Coordinating with

- **Visit notes** (`visit-notes-spike`, its own thread): owns the phone runtime (V2), the model
  download (V9), the device gate and the prepare step (V8), and the job runner
  (`TranscriptionJobsContext`, V3). This plan adds no second runtime and no second download. What it
  asks of that work: the native module exposes a plain "system + user + JSON schema → text" call
  (the spike's app does this in 40 lines), one engine per phone shared by both, a lowest-priority job
  type that yields to a draft, and keeping the engine loaded a few minutes between helper jobs.
  Their VN1–VN3 answers (which phones, runtime, where the file comes from) are ours too.
- **MedGemma Phase 0 and 1** (`feat/medgemma-p0-p1`): J0 builds on its tables and runner; nothing
  there needs to change before it merges.
- **Telehealth** ([telehealth.md](telehealth.md)): its "On the clinician's phone" section said (a)
  and (d) stay in the server batch because they must run on every request; this plan keeps that
  (the server still owns every job) and lets phones take some when it is behind.

## Open questions

Board **org-modules**, section "On-device MedGemma". Kyle answered all four (31 Dec 2026).

| # | Question | Decision |
| --- | --- | --- |
| ODJ1 | Which jobs may phones take? | As recommended: the specialty suggestion and the look-first flag only; the brief once it passes the gate; visit notes registered later |
| ODJ2 | When do phones help? | When the server is behind, and the admin can choose Always. Designed so an organisation with no model server can run phones only later ([research/on-device-e4b.md, Phones only](research/on-device-e4b.md#phones-only-later-odj2)) |
| ODJ3 | Which phones, under which conditions? | As recommended: opt-in per person, 8 GB+, app open and idle, charging or ≥ 50 %, Wi-Fi; background later |
| ODJ4 | The phone runs a different build from the server. How do we trust it? | Kyle thought the two files were basically the same model; compared on 124 Arabic cases in [research/phone-vs-server-medgemma.md](research/phone-vs-server-medgemma.md). The phone build still passes the gate on its own |

## Tracking

Runtime, model file, phones, offline use, the in-app measurement, the iPhone build and the
TestFlight-behind-a-switch phase: [research/on-device-e4b.md](research/on-device-e4b.md) (31 Dec 2026).
Phone file against the server's GGUF: [research/phone-vs-server-medgemma.md](research/phone-vs-server-medgemma.md).

| Phase | Status |
| --- | --- |
| Pixel pre-check | Done (31 Dec 2026) |
| J0 | Not started |
| J1–J4 | Wait for visit notes |

Next task: J0 after `feat/medgemma-p0-p1` merges, beside the TestFlight build behind a switch
(research/on-device-e4b.md, D1).
