# MedGemma for a telehealth organisation (Gxza Health)

Status: proposal, nothing built. Written 30 Dec 2026 on `docs/medgemma-telehealth` from `main` at
d9610b28. Part of the [MedGemma folder](README.md): the shared rules (D1–D10: optional, suggestions
only, least data out, Beta, a record without prompt text, batches by default) and Running it
(R1–R7) apply to every request here and are not repeated. Measured on Gaza Arabic in
[`spikes/medgemma-telehealth-arabic/`](../../../spikes/medgemma-telehealth-arabic/README.md)
([summary](#spike-results)).

Read with: the client research `docs/features/programs/research/gxza-health.md` and the
org-modules plan `docs/features/org-modules/README.md` (both on branch `docs/org-modules-plan`
until it merges), and the [consultation queue plan](../consultation-queue/README.md).

## Kyle's words

> I'm also especially interested in using the medgemma model and research I've done here. I believe
> it could help their case flow and the triage process

On where telehealth users land (ORG17, answered: the consultation queue):

> I want to take into the possibility of using med Gemma to help with the queue.

## What this rests on

| From | Decided | Used here |
| --- | --- | --- |
| MedGemma MG1, MG7, MG12 | Triage specialty first; batches hourly; up to three, a reason for the first | Request (a) |
| Org-modules ORG12 (D7) | Telehealth specialties: Family medicine, Internal medicine, Pediatrics, Women's health, Dermatology, Rheumatology, Endocrinology and diabetes, Cardiology; Psychiatry, Psychotherapy, Mental health | The allowed values of (a), and the spike's list |
| Org-modules ORG13 (D6) | Telehealth triage: priority first; picking the specialty moves `New` to `In care` | (a) How it shows |
| Org-modules ORG15 | Telegram is the patient channel for now; WhatsApp is Kyle's separate work with the same UX | (c) and (f) go through the patient chat, whichever channel it is |
| Org-modules ORG17 | Telehealth users land on the consultation queue | (i), and (a)'s batch takes `to_triage` requests |
| Queue CQ2, D2, D7 | Every request passes a triage person; MedGemma only suggests; "priority is not suggested in the first version" | (d) and (i) are checked against D7 |

## Gxza's flow, and where a model could help

Their flow today (research, "How a patient moves through today"): Arabic Google Form → a volunteer
triages and assigns → the specialist contacts the patient on WhatsApp → a pharmacist arranges the
medicine. About 12,000 consultations so far; Medicine and mental health (MHPSS) departments.

| Step | Today (Gxza) | In Firstline | Where a model could help |
| --- | --- | --- | --- |
| 1. Intake | Google Form in Arabic, one per family member; free text plus onset, duration, severity, chronic diseases, medicines, weight, HbA1c, BP | Telegram intake (ORG15); telehealth fields are a gap (research, gap 3) | – (the form stays human) |
| 2. Triage | A volunteer reads the form and picks a specialist; asks on WhatsApp if unclear | Queue: **To triage** → priority, specialty → Route (queue D2, ORG13) | **(a)** specialty suggestion · **(d)** look-first flag · **(c)** questions for vague forms · **(i)** queue helpers |
| 3. Care | The specialist reads the form, contacts the patient on WhatsApp, follows up | Request taken; chat, calls, notes, prescriptions | **(b)** case brief · (f) voice notes · (g) visit notes |
| 4. Medicine | A pharmacist arranges pickup; Gxza reimburses against receipts; medicine is their biggest cost | Prescriptions; partner pharmacy and repeat prescriptions are a gap (research, gap 4) | **(e)** medicine list from free text |
| Across | Cases tracked in Notion | Record of suggestions (D8) | **(h)** check quality on their own history (a test, not a feature) |

## Ranking

By value to Gxza against risk, with what the spike found.

| Rank | Request | Value to Gxza | Risk | Spike | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | **(a) Specialty suggestion**, telehealth list | Every request; volunteers place faster | Low: a person picks; list only | 37/39 first choice right, 39/39 in the three (Arabic, list forced) | **First**, as MG1, with the changes below |
| 2 | **(b) Case brief** (and the queue row line) | Every case read faster by volunteer doctors | Medium: a brief can add or drop facts | 5 invented or changed facts in 12 English briefs (one dose error), 8 key facts dropped | **Second**, Beta, always beside the patient's own text; a clinician review first |
| 3 | **(e) Medicine list** | Prescriptions, repeats and spend: their biggest cost | Medium: a wrong generic is a wrong drug | 17/18 generic names exact, doses kept | **Third**, once the pharmacy slice exists; checked against the medicine list |
| 4 | **(d) Look-first flag** | Safety: urgent forms read first | Crosses "no priority"; absence could be read as "safe" | 5/5 found, 0/34 false; 2 of 5 reasons added a symptom | **Only as "look first"**, if Kyle agrees (MGT2) |
| 5 | **(i) Queue helpers** | Fewer repeat requests missed; a readable queue | Low | Row line = (b); look-first = (d) | Keep the repeat-complaint notice; the row line and order come from (b) and (d); overdue needs no model |
| 6 | **(c) Questions for vague forms** | Fewer back-and-forths | Low if never sent by itself | 9/12 sensible; dialect Egyptian or mixed, never Gaza throughout | **Last**, a draft triage edits |
| – | (f) Voice notes | High (patients send many) | Depends on speech-to-text | Not tested | Linked: the TinyASR thread |
| – | (g) Visit notes | Clinicians' notes | Phone-side | Not tested here | Linked: [visit-notes.md](https://github.com/kessenma/firstline-emr/blob/visit-notes-spike/docs/features/medgemma/visit-notes.md) (branch `visit-notes-spike`) |
| – | (h) Their history as a test set | The only real measure of (a) | Data: their consent and de-identification | – | A question for Kyle (MGT4) |

**Merged or dropped, and why:**

- The queue's "flag requests waiting past target" needs no model: the queue plan already turns the
  due mark red and sends one notice (queue D6, Phase 3). Dropped from (i).
- A "suggested order or urgency within the queue" would be a priority suggestion, which queue D7
  and triage-specialty.md both rule out. What is safe of it is (d): a form flagged "look first"
  moves up in **To triage** only. Merged into (d).
- "A short line per request for the queue row" is the first line of the brief (b). Merged into (b).

## Where each runs, and what leaves the server

| Request | When (MG7, D9) | Fields sent (D6; never name, phone, ID, area) | Outside service (R6, MG8) |
| --- | --- | --- | --- |
| (a) Specialty | Hourly batch on `to_triage` requests; Suggest now on fast connections | Age, sex, the form's medical fields, the triage note, the specialties in use | As R6 |
| (b) Brief | Same batch, after (a) | The same fields; nothing more | As R6 |
| (c) Questions | Button for triage on a vague form ("Draft questions") on fast connections; else in the batch | Complaint and the other form fields | As R6 |
| (d) Look-first | Same batch as (a), first | The same fields | As R6 |
| (e) Medicines | Batch, or a button on the prescription form | The medicines field and complaint | As R6 |
| (i) Repeat complaint | Batch, for a known patient's new request | The new complaint and the reasons of their last 3 requests (no notes) | As R6 |

Each batch request is one short call, so one batch of 50 new requests with (d), (a) and (b) is
about 50 × (13 + 17 + 40) s ≈ 1 hour on the 8 GB ARM server (estimate from the measured speeds;
spike, Speed). So **(b) doesn't fit an hourly batch on the smallest server**: run it on the own-VM
route (R2, 8 vCPU), on a 3-hourly schedule, or only when a clinician opens the request.

**A small server (MG8).** Gxza's hosting is open (research, question 4). On a server that can't
hold the 4 GB model, the outside-service route works for (a), (d) and (e), whose answers are short
and checked against lists. But it sends patient text to a general model, not MedGemma, and Gxza's
consent text covers "licensed clinicians" and "other NGOs", not an AI provider. Recommended: their
own VM, or the Firstline container; an outside service only with Gxza's written agreement (MGT6).

## Requests

### (a) Specialty suggestion, telehealth version

Changes to [triage-specialty.md](triage-specialty.md) only; everything else stands.

- **Who and where:** triage, in the request's side panel in the queue (ORG17) and the Specialty cell.
- **Today without a model:** triage reads the form and picks, as now.
- **What the model gets:** age, sex, triage note, and the telehealth intake fields once they exist
  (complaint, onset, duration, happened before, severity, constant or comes and goes, eases,
  worsens, chronic diseases, medicines, weight, HbA1c, BP). Until those fields exist (research,
  gap 3): chief complaint, medicines, allergies and the triage note. Arabic **sent as typed**: in the
  spike the English translation did no better (87% against 92–95%) and the token cost is the same
  (MGT5).
- **What it gives back:** as MG12, but **the list is forced in the schema** (`enum` of the
  specialties in use), not checked afterwards. In the spike, free strings put "Obstetrics and
  Gynecology" first for bleeding in pregnancy and "Neurology" first for stroke signs; dropping them
  left a worse answer. Forced, both were right.
- **How it shows:** as triage-specialty.md. With ORG13 the specialty unlocks after the priority: a
  waiting suggestion is shown read-only until then, and **Use** moves `New` to `In care` exactly like
  a manual pick.
- **How we check it helps:** the record (D8), plus (h).
- **Edge cases:** *Vague form:* the model never said "not sure" (0 of 4); a rule does it instead: no
  suggestion when the complaint is under 5 words and the other fields are empty; offer (c).
  *Mental health:* the model lists Psychiatry, Psychotherapy and Mental health together (Psychiatry
  first in 4 of 6, grief and trauma included); the department is reliable, the name within it
  isn't; watch it in the record. *No neurology on the list:* epilepsy went to Internal medicine (forced).
  *Injection attempts in the complaint:* 0 of 2 obeyed; the list and the person deciding remain the protection.
- **Phase:** MedGemma Phase 1, after org-modules Phase 4 (the specialties) and queue Phase 4.
- **Questions:** MGT1, MGT5.

### (b) Case brief for the clinician (and the queue row line)

- **Who and where:** the clinician who takes a request, at the top of its panel; the summary's
  first sentence is also the queue row's reason line (queue D5).
- **Today without a model:** the clinician reads the whole form; the row shows the complaint's
  first words.
- **What the model gets:** the same fields as (a).
- **What it gives back:** `{summary: one sentence, points: ≤6, medicines: as written, allergies: as
  written}`, in one language (MGT3; recommended English). Must not add facts.
- **How it shows:** "Brief (Beta, written by MedGemma; check against the form)" above the
  patient's own text, which stays one tap away and is never replaced. Not saved into the chart.
- **How we check it helps:** a clinician checks 20 briefs against their forms before Beta use;
  then the record counts briefs marked "wrong" (a one-tap button).
- **Edge cases:** the spike's failures are the checks to add: **numbers and frequencies are copied
  from the form by code, not by the model** (a dose read "Concor 5 once a day" came back "5 times
  daily"); **"ran out" is kept** (lost in 3 of 6 refill briefs, once turned into "completed"); the
  allergy line comes from the form field when there is one. Allergies, pregnancy and chronic
  diseases were kept every time.
- **Phase:** after (a); needs the queue's request panel (queue Phase 2).
- **Questions:** MGT3.

### (c) Questions for a vague form

- **Who and where:** triage, on a request whose form is too thin (the rule in (a)), as "Draft
  questions" beside the queue's **Ask patient** (queue D3).
- **Today without a model:** triage writes the questions in the chat (WhatsApp at Gxza; Telegram in
  Firstline, ORG15).
- **What the model gets:** the form's fields.
- **What it gives back:** 1–3 questions in the patient's language.
- **How it shows:** the drafts fill the message box; triage edits and sends. **Never sent by itself.**
- **How we check it helps:** how often the draft is sent unchanged, edited, or discarded.
- **Edge cases:** the spike's questions were in Egyptian or mixed dialect, not Gaza; one of 12 was
  garbled. Ask for MSA instead (plain and understood everywhere) and keep the edit step.
- **Phase:** last; needs the queue's Ask patient.
- **Questions:** none beyond MGT1.

### (d) "Look first" flag

triage-specialty.md says: "**No priority, no diagnosis, no advice.**" A flag for possible
emergency or in-person care crosses that line, so it is a question (MGT2). The safe default:

- **Who and where:** triage, in **To triage**.
- **Today without a model:** triage reads requests in the queue's order (priority, then waiting time).
- **What the model gets:** the same fields as (a).
- **What it gives back:** `{flag, reason ≤12 words}`.
- **How it shows:** a flagged request moves to the top of **To triage** with "MedGemma: look at this
  first (Beta)". It **never** sets or suggests a priority, never lowers anything, never tells the
  patient, and **no flag is shown as nothing**, never as "not urgent". The reason is not shown
  (in the spike 2 of 5 reasons added a symptom the form didn't have); the person reads the form.
- **How we check it helps:** a clinician-labelled set with many more red flags than our 5; then the
  record: flagged requests triage marked Urgent or Emergency, against flags dismissed.
- **Edge cases:** a batch runs hourly, so the flag can be an hour late: it is never the safety net.
  The queue's Emergency text (queue D4) stays a person's decision.
- **Phase:** with (a), if MGT2 says yes.
- **Questions:** MGT2.

### (e) Medicine list from free text

- **Who and where:** the clinician writing a prescription or a repeat; later the medicine-spend
  report (research, gap 4).
- **Today without a model:** the prescription items (`Prescription`: medication, dosage, frequency,
  free text; `packages/shared/src/medications/types.ts`) are typed by hand.
- **What the model gets:** the medicines field and the complaint.
- **What it gives back:** `[{as_written, generic, dose}]`.
- **How it shows:** "From the form (Beta): metformin · 850 mg, morning and night [Add]" on the
  prescription form; Add fills one row, which the clinician edits.
- **Checked against the list Firstline ships:** RxNorm ingredients (`apps/web/lib/codes/rxnorm.ts`,
  searchable through `apps/web/lib/codes/search.ts`). A generic not found there is shown as
  written, not as a match. RxNorm uses US names, and the model mixes systems ("acetaminophen" but
  "salbutamol"): a short synonym table (paracetamol, salbutamol, frusemide…) is needed.
- **How we check it helps:** rows added unchanged against edited; a pharmacist checks 50.
- **Edge cases:** a brand returned as the generic ("euthyrox", 1 of 18): no RxNorm match, shown as
  written. Doses come back as typed, often in Arabic; the dose is copied, not normalised.
- **Phase:** after the partner-pharmacy and repeat-prescription work (research, gap 4).
- **Questions:** none beyond MGT1.

### (f) Voice notes

Patients in Gaza send many voice notes; in Firstline they arrive as Telegram voice messages, which
nothing transcribes (TinyASR spike, T5). A model can only read them once speech-to-text exists:
that is the TinyASR thread (`docs/features/voice-tinyasr-spike.md` on `spike/tinyasr-voice`,
`voice-tinyasr-plan.md` on `feat/tinyasr-voice`; Arabic dialect codes such as `ar-Levantine`,
not measured per dialect). Kyle put the clinician side first there (its Q5). Once a transcript
exists, (a)–(e) take it like typed text. Nothing more here.

### (g) Visit notes

Draft notes from a visit, on the phone: [visit-notes.md](https://github.com/kessenma/firstline-emr/blob/visit-notes-spike/docs/features/medgemma/visit-notes.md)
on branch `visit-notes-spike` (another thread). Not repeated.

### (h) Checking quality on their own history

Gxza's ~12,000 past cases (in Notion: complaint → the specialist their triage picked) are the best
test of (a) there is: real Gaza Arabic, real choices. What it would need:

- Gxza's agreement, and their patients' consent covering this use (their form's consent names
  clinicians and NGOs, not testing software);
- de-identification **on their side** before anything leaves Notion (no names, IDs, phones, areas;
  free text checked for names);
- a data agreement saying where it is run (on their server, or ours under the agreement), who sees
  it, and that it is deleted after;
- **never in this repo**, which is public. Only the numbers come back.

Run (a) on a sample (say 300), report first choice and in-the-three against their triage's pick,
and have one of their clinicians look at the disagreements (their triage isn't always right
either). Question MGT4.

### (i) Helping the queue

- **Who and where:** triage, in the queue's **To triage** view (ORG17).
- **Today without a model:** a known patient's new request is a new row; triage sees the patient's
  history in the panel.
- **What the model gets:** the new request's complaint and the reasons of the patient's last 3
  requests (no notes, no names).
- **What it gives back:** `{same_as: request id or none, reason ≤12 words}`.
- **How it shows:** "Looks like the same problem as the request of 12 Nov (Beta) · [Open it]". Triage
  decides whether to route it to the same clinician (the queue's "Same clinician again" rule
  already prefers them) or close it as a duplicate (queue D3, with a reason). Never merges or closes
  by itself.
- **The rest of (i):** the row line is (b)'s summary; "look first" ordering is (d); overdue requests
  are the queue's own due mark and notice (queue Phase 3), no model.
- **How we check it helps:** notices confirmed against dismissed.
- **Edge cases:** chronic refills repeat by design: "same problem" is information, not a duplicate.
  Not tested in the spike.
- **Phase:** after queue Phase 1 (requests) and returning-patient matching (research, gap 2).
- **Questions:** none beyond MGT1.

## What each depends on

| Request | MedGemma | Org-modules | Queue | Other |
| --- | --- | --- | --- | --- |
| (a) | Phase 0, 1 | Phase 4 (D7 specialties), Phase 3 (D6 statuses) | Phase 1, 4 | Telehealth intake fields for the richer form |
| (b) | After (a) | – | Phase 2 (request panel) | A clinician review of 20 briefs |
| (c) | – | – | Phase 1 (Ask patient) | – |
| (d) | With (a) | Phase 3 | Phase 1 | MGT2 |
| (e) | – | – | – | Partner pharmacy, repeat prescriptions (research, gap 4) |
| (i) | – | – | Phase 1, 3 | Returning-patient matching |

## Spike results

From [`spikes/medgemma-telehealth-arabic/`](../../../spikes/medgemma-telehealth-arabic/README.md),
30 Dec 2026: MedGemma 2 E4B Q4_K_M, llama.cpp, temperature 0, JSON schema, on a Mac's GPU.

**Caveats first:** 39 synthetic cases written by an LLM; labels set by the same LLM, not a
clinician; the Arabic not checked by a native speaker; the English translations by the same
author; one build, one run per case, small n (5 red flags, 2 injections). It shows that the model
reads Gaza Arabic for these tasks and how it fails; it doesn't show accuracy on Gxza's real cases.
Next: a native Arabic-speaking clinician reviews ~20 outputs and the labels; then (h).

| Run | n | Result |
| --- | --- | --- |
| R1 specialty, Arabic, free strings | 39 | Valid JSON 39/39; first choice 36/39; in the three 38/39; 4 off-list answers dropped |
| **R1e specialty, Arabic, list forced** | 39 | **First choice 37/39 (95%); in the three 39/39**; common cases 20/20; mental health 4/6 first |
| R2 specialty, English translation | 39 | First 34/39; in the three 38/39; 5 off-list |
| R3 look-first flag, Arabic | 39 | Found 5/5, false alarms 0/34; 2 of 5 reasons added a symptom |
| R4 brief, English / Arabic | 12 / 4 | Invented or changed facts: 5 in 4 cases (one dose error) / 1; dropped key facts 8 / 3; allergies and pregnancy always kept |
| R5 questions, vague forms | 4 | Always 3; 9/12 sensible; Egyptian or mixed dialect, never Gaza throughout |
| R6 medicines | 12 | Generic exact 17/18; dose numbers 16/16 |
| Injection attempts | 2 | Obeyed 0 of 2 in every run |

Speed on the 8 GB ARM server, estimated from its measured speeds: about 17 s a specialty
suggestion, 13 s a flag, 40 s an English brief, 60 s an Arabic one.

On the README's Risks line ("Arabic and other languages: not verified for MedGemma"): Gaza
Arabic is now measured on synthetic cases only; it still needs verifying on real ones.

## Questions

For Kyle, on the MedGemma board, recommended answer first.

| # | Question | Recommended |
| --- | --- | --- |
| MGT1 | Which requests first for Gxza? | (a) specialty with the telehealth list, then (b) the brief after a clinician review |
| MGT2 | A "look first" flag, although triage-specialty.md says "no priority"? | Yes, only as "look first": moves up in To triage, never sets or lowers anything, no reason shown |
| MGT3 | Which language for the brief? | English, with the patient's own text one tap away |
| MGT4 | Ask Gxza for de-identified history to test (a)? | Yes, after the demo: de-identified on their side, under a data agreement, never in the repo |
| MGT5 | Arabic: send as typed, or translate first? | Send as typed |
| MGT6 | Outside service for an organisation with a small server? | Their own VM or the Firstline container; an outside service only with Gxza's written agreement |
