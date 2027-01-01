# MedGemma for a telehealth organisation working in Gaza

Status: Phase 0 and 1 (the specialty suggestion, (a)) are being built on `feat/medgemma-p0-p1`,
off by default and switched on for the telehealth demo (ORG22). The rest is proposal. Kyle answered
MGT1–MGT10 on 31 Dec 2026 ([decisions](#decisions-from-kyle-2026-12-31)).
Written 30 Dec 2026 on `docs/medgemma-telehealth` from `main` at d9610b28. Part of the [MedGemma folder](README.md): the shared rules (D1–D10: optional, suggestions
only, least data out, Beta, a record without prompt text, batches by default) and Running it
(R1–R7) apply to every request here and are not repeated. Measured on Gaza Arabic in
[`spikes/medgemma-telehealth-arabic/`](../../../spikes/medgemma-telehealth-arabic/README.md)
([summary](#spike-results)).

Read with: the client research `docs/features/programs/research/gaza-telehealth.md` and the
org-modules plan `docs/features/org-modules/README.md` (both on branch `docs/org-modules-plan`
until it merges), and the [consultation queue plan](../consultation-queue/README.md).

## Kyle's words

> I'm also especially interested in using the medgemma model and research I've done here. I believe
> it could help their case flow and the triage process

On where telehealth users land (ORG17, answered: the consultation queue):

> I want to take into the possibility of using med Gemma to help with the queue.

## Decisions from Kyle (2026-12-31)

Board `org-modules`; MGT1–MGT6 and MGT7–MGT10 were answered the same day. His words are quoted; what it changes is in the last column.

| # | Question | Answer | Kyle's note | Changes here |
| --- | --- | --- | --- | --- |
| MGT1 | Which requests first? | Specialty suggestion first, then the case brief after a clinician reviews 20 briefs | "I'm fine with trying out all these AS LONG as we test each one with a high degree of confidence to ensure we are not shipping llm features that don't work well. If a feature doesn't work well then we can drop it. I'd also like to explore using medgemma on devices to help with the server load." | [Evaluation gate](#evaluation-gate-before-anything-ships) for every request; [on the phone](#on-the-clinicians-phone-a-direction) as a direction |
| MGT2 | A "look first" flag? | Yes, only as "look first" | "Sure this sounds fine, but… maybe let admins turn it off? In the admin dashboard. + explaining what it does." | (d) gets an admin switch with an explanation |
| MGT3 | Language of the brief? | Arabic | First: "I think it's honestly best to match what they have in their current UX and eat the compute costs… then build around the extra needs via using on devices llm's…?" Then: "Brief in Arabic (their language today), made on the server; on-device models later add extras like an English version" | (b) writes Arabic on the server; an English version is a later on-device extra; the comparison weights the Arabic brief ([research draft](research/medgemma-vs-falcon-arabic.md)) |
| MGT4 | Ask the client for their history? | Not yet: wait for real use and read the record of suggestions | "Can request this later but need more trust and buy in first. Need to 'wow' them with the demo." | (h) deferred; the gate uses synthetic and clinician-labelled sets until then |
| MGT5 | Arabic as typed or translated? | Send as typed | "I've… tried translating first and it didn't work too well. I'm ok with testing again… tiii has 'falcon' Arabic first models… probably worthwhile to compare the two." | (a) sends Arabic as typed; translate-first retested and Falcon compared in the [research draft](research/medgemma-vs-falcon-arabic.md) |
| MGT6 | Outside service for a small server? | Other | "Yes, but… for now let's not build with an external server. They may want that, but that's easy to build later. And this plan is already creeping larger and larger." | No outside service in this build |
| MGT7 | How the specialty suggestion shows how sure it is | No number: an "unsure, check the form" mark under 90, and no suggestion ("needs a person") for forms that are too thin | – | (a) How it shows; "too thin" defined there |
| MGT8 | The flag missed 2 of 16. Retry or drop? | Retry once with a standard danger-sign list on new cases; drop it if it misses any | – | (d): retry run on 31 Dec 2026, [result](#d-look-first-flag) |
| MGT9 | How (e) suggests generic names | A pharmacist-kept brand-to-generic table; no model for the medicine list | "I… am not sure. This would be a good one to have them look at. So can mark it as beta." | (e) is a table, no model, Beta until the client looks at it |
| MGT10 | Who labels the clinician set | One volunteer doctor from the client labels 50 invented cases after the demo | "I'm not going to be able to get this data any time soon. Just want to show them the prototype first, and then see what they think. Then if they like it I'm sure they'll want to do their own testing and it'll come up. In the meantime a good demo reel/video may get them onboard honestly. Then can also get them to interact with it themselves." | The clinician set is **later, if the client wants it**; for the demo the gate is the synthetic results, labelled as such |
| ORG22 | (org-modules board) MedGemma build order | Phase 0 and 1 (the specialty suggestion) are built now on `feat/medgemma-p0-p1`, off by default, on for the telehealth demo | – | (a) Phase; [What each depends on](#what-each-depends-on) |

## What this rests on

| From | Decided | Used here |
| --- | --- | --- |
| MedGemma MG1, MG7, MG12 | Triage specialty first; batches hourly; up to three, a reason for the first | Request (a) |
| Org-modules ORG12 (D7) | Telehealth specialties: Family medicine, Internal medicine, Pediatrics, Women's health, Dermatology, Rheumatology, Endocrinology and diabetes, Cardiology; Psychiatry, Psychotherapy, Mental health | The allowed values of (a), and the spike's list |
| Org-modules ORG13 (D6) | Telehealth triage: priority first; picking the specialty moves `New` to `In care` | (a) How it shows |
| Org-modules ORG15 | Telegram is the patient channel for now; WhatsApp is Kyle's separate work with the same UX | (c) and (f) go through the patient chat, whichever channel it is |
| Org-modules ORG17 | Telehealth users land on the consultation queue | (i), and (a)'s batch takes `to_triage` requests |
| Queue CQ2, D2, D7 | Every request passes a triage person; MedGemma only suggests; "priority is not suggested in the first version" | (d) and (i) are checked against D7 |

## The client's flow, and where a model could help

Their flow today (research, "How a patient moves through today"): Arabic online form → a volunteer
triages and assigns → the specialist contacts the patient on WhatsApp → a pharmacist arranges the
medicine. Thousands of consultations so far; Medicine and mental health (MHPSS) departments.

| Step | Today (the client) | In Firstline | Where a model could help |
| --- | --- | --- | --- |
| 1. Intake | An online form in Arabic, one per family member; free text plus onset, duration, severity, chronic diseases, medicines, weight, HbA1c, BP | Telegram intake (ORG15); telehealth fields are a gap (research, gap 3) | – (the form stays human) |
| 2. Triage | A volunteer reads the form and picks a specialist; asks on WhatsApp if unclear | Queue: **To triage** → priority, specialty → Route (queue D2, ORG13) | **(a)** specialty suggestion · **(d)** look-first flag · **(c)** questions for vague forms · **(i)** queue helpers |
| 3. Care | The specialist reads the form, contacts the patient on WhatsApp, follows up | Request taken; chat, calls, notes, prescriptions | **(b)** case brief · (f) voice notes · (g) visit notes |
| 4. Medicine | A pharmacist arranges pickup; the client reimburses against receipts; medicine is their biggest cost | Prescriptions; partner pharmacy and repeat prescriptions are a gap (research, gap 4) | **(e)** medicine list from the form (a table, no model) |
| Across | Cases tracked in Notion | Record of suggestions (D8) | **(h)** check quality on their own history (a test, not a feature) |

## Ranking

By value to the client against risk, with what the spike found.

| Rank | Request | Value to the client | Risk | Spike | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | **(a) Specialty suggestion**, telehealth list | Every request; volunteers place faster | Low: a person picks; list only | 37/39 first choice right, 39/39 in the three (Arabic, list forced) | **First**, as MG1, with the changes below |
| 2 | **(b) Case brief** (and the queue row line) | Every case read faster by volunteer doctors | Medium: a brief can add or drop facts | 5 invented or changed facts in 12 English briefs (one dose error), 8 key facts dropped | **Second**, Beta, always beside the patient's own text; a clinician review first |
| 3 | **(e) Medicine list** | Prescriptions, repeats and spend: their biggest cost | Low once it's a table: it can miss, not invent | Model: round 1 17/18; **round 2 35/48, 4 wrong drugs** | **Third, no model**: a pharmacist-kept brand-to-generic table, Beta until the client looks at it (MGT9) |
| 4 | **(d) Look-first flag** | Safety: urgent forms read first | Crosses "no priority"; absence could be read as "safe" | Round 2: 14/16; **retry with the WHO danger-sign list: 26/26, 1/20 false** | **Kept as "look first" only** (MGT2, MGT8), Beta, with an admin switch |
| 5 | **(i) Queue helpers** | Fewer repeat requests missed; a readable queue | Low | Row line = (b); look-first = (d) | Keep the repeat-complaint notice; the row line and order come from (b) and (d); overdue needs no model |
| 6 | **(c) Questions for vague forms** | Fewer back-and-forths | Low if never sent by itself | 9/12 sensible; dialect Egyptian or mixed, never Gaza throughout | **Last**, a draft triage edits |
| – | (f) Voice notes | High (patients send many) | Depends on speech-to-text | Not tested | Linked: the TinyASR thread |
| – | (g) Visit notes | Clinicians' notes | Phone-side | Not tested here | Linked: [visit-notes.md](https://github.com/kessenma/firstline-emr/blob/visit-notes-spike/docs/features/medgemma/visit-notes.md) (branch `visit-notes-spike`) |
| – | (h) Their history as a test set | The only real measure of (a) | Data: their consent and de-identification | – | Later, after the demo builds trust (MGT4) |

**Merged or dropped, and why:**

- The queue's "flag requests waiting past target" needs no model: the queue plan already turns the
  due mark red and sends one notice (queue D6, Phase 3). Dropped from (i).
- A "suggested order or urgency within the queue" would be a priority suggestion, which queue D7
  and triage-specialty.md both rule out. What is safe of it is (d): a form flagged "look first"
  moves up in **To triage** only. Merged into (d).
- "A short line per request for the queue row" is the first line of the brief (b). Merged into (b).

## Where each runs, and what leaves the server

| Request | When (MG7, D9) | Fields sent (D6; never name, phone, ID, area) |
| --- | --- | --- |
| (a) Specialty | Hourly batch on `to_triage` requests; Suggest now on fast connections | Age, sex, the form's medical fields, the triage note, the specialties in use |
| (b) Brief | Same batch, after (a) | The same fields; nothing more |
| (c) Questions | Button for triage on a vague form ("Draft questions") on fast connections; else in the batch | Complaint and the other form fields |
| (d) Look-first | Same batch as (a), first, when the admin switch is on | The same fields |
| (e) Medicines | No model: a table lookup in code, on the prescription form | Nothing leaves the server |
| (i) Repeat complaint | Batch, for a known patient's new request | The new complaint and the reasons of their last 3 requests (no notes) |

The model runs on the organisation's own server or VM (README R1, R2) only.

Each batch request is one short call, so one batch of 50 new requests with (d), (a) and (b) is
about 50 × (13 + 17 + 40) s ≈ 1 hour on the 8 GB ARM server (estimate from the measured speeds;
spike, Speed). So **(b) doesn't fit an hourly batch on the smallest server**: run it on the own-VM
route (R2, 8 vCPU), on a 3-hourly schedule, or only when a clinician opens the request.

**No outside service in this build** (MGT6). The README's outside-service route (R6, MG8) is easy
to add later if an organisation asks; it would then need that organisation's written agreement,
since the client's consent text covers licensed clinicians and other NGOs, not an AI provider.

## Evaluation gate: before anything ships

Kyle (MGT1): test each one "with a high degree of confidence… If a feature doesn't work well then
we can drop it." So every request passes this gate on the model build and prompt that would ship,
**before** it is offered to any organisation, Beta or not. **A request that fails the gate is
dropped, not shipped.** It may be retried once with a changed prompt or model; both runs are
written up. A passed gate is rerun when the model, the prompt or the specialty list changes.

**The test sets.** Synthetic cases (like the spike's) show whether the model reads the language and
how it fails; they can't show accuracy, because the same LLM wrote the case and its label. So each
set has a **clinician-labelled part**: cases written or labelled by a clinician who works in
Arabic, blind to the model's answers, and for Arabic output a native speaker's reading. Until the client's
history can be used (MGT4), that part would be invented cases labelled by one of the client's volunteer
doctors. **That is later, if the client wants it** (MGT10: "show them the prototype first… if they like it
I'm sure they'll want to do their own testing"). Until then:

- **For the demo, the gate is the synthetic results** ([research draft](research/medgemma-vs-falcon-arabic.md),
  124 + 46 synthetic cases and 150 public questions), passed on the "synthetic" bars below and
  **labelled as synthetic** wherever they're shown (demo reel, slides, the admin explanation): "tested
  on invented cases written by an AI, not yet by a clinician".
- A request that fails the synthetic bars is dropped before the demo, not shown.
- The clinician bars stay in the table so that, if the client runs its own testing, the bar is already set.

How the numbers were chosen: big enough that the lower end of the 95% interval still clears the bar
that makes the feature worth looking at; and for errors that can harm (a dose, a missed allergy),
zero in a set large enough that the true rate is likely under 5% (with zero errors in n cases, the
95% upper bound is about 3/n: 60 cases → 5%).

| Request | Test set | Measure | Pass | Why this bar |
| --- | --- | --- | --- | --- |
| (a) Specialty | ≥ 150 cases across every specialty in use and both departments (≥ 50 clinician-labelled later, if the client wants it); dialects Gaza, Egyptian, MSA | The labelled pick in the top 3; and first | Top 3 ≥ 90% overall (**and** on the clinician part, when there is one); first ≥ 75%; top 3 ≥ 85% in each department; 100% from the list (forced) | Under ~90% in the three, triage stops looking at it; at n = 150, 90% has a lower bound near 85%. The department floor stops mental health being carried by the easy medicine cases |
| (b) Brief | ≥ 60 forms, 20 of them read by a clinician against the form (MGT1), Arabic output (MGT3), read by a native speaker | Invented or changed facts; dropped key facts; allergies and pregnancy kept | **Zero** invented or changed doses, numbers, frequencies, allergies or pregnancy facts in 60; other invented facts ≤ 1 in 20; key facts dropped ≤ 10% | A wrong dose read by a busy doctor is the one harm here; zero in 60 puts the true rate likely under 5%. Numbers are copied by code (see (b)), so this tests the rest |
| (c) Questions | ≥ 40 vague forms, Gaza and Egyptian dialect and MSA; a native speaker rates each question | Sensible and answerable; understood by the patient; no advice | ≥ 80% of questions sensible; ≥ 90% rated "a Gaza patient would understand it"; zero advice or diagnosis | Triage edits them anyway; below 80% editing costs more than writing |
| (d) Look-first | ≥ 30 red-flag forms (chest pain, stroke, breathing, bleeding in pregnancy, a very sick child, suicide; clinician-labelled later, if the client wants it) and ≥ 150 others | Red flags found; false alarms | **100%** found (30/30); false alarms ≤ 10% | Not the safety net, but a flag that misses teaches the wrong trust; a flag on more than 1 in 10 makes "look first" meaningless |
| (e) Medicines (table, no model) | ≥ 100 medicine mentions (Arabic and Latin brands, local names, mixed scripts), checked by a pharmacist | Names in the table matched; wrong drug; dose numbers | Matched ≥ 95% of names in the table; **zero** wrong drugs (a miss shown "as written" is fine); dose numbers kept 100% | A wrong drug is a dispensing error; a miss costs only typing |
| (i) Repeat complaint | ≥ 50 pairs of a patient's old and new request, half the same problem | Notices that were right | ≥ 90% of notices right; same problem found ≥ 80% | A wrong "same problem" could send a new problem to the old clinician |

Every request also has to **fit its schedule** on the target server (the batch finishes before the
next one is due, R4) and keep valid JSON at 100% (forced by the schema).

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
- **How it shows** (MGT7): as triage-specialty.md, with three states and **never a number**.

  ```
  Specialty  [ Choose…  ▾ ]
    Suggested (Beta):  Endocrinology and diabetes · "type 2 diabetes, out of metformin"   [Use]
    Suggested (Beta), unsure, check the form:  Rheumatology · "knee pain"                 [Use]
    Needs a person: too little to suggest  ·  [Draft questions]
  ```

  - **Plain suggestion:** the model's self-reported confidence is 90 or more.
  - **"Unsure, check the form":** confidence under 90 (round 2: 93% right at 90 or more, 76% below).
    Same buttons; the mark only says read the form before Use.
  - **"Needs a person"**, no model call at all, when the form is **too thin**: the complaint has
    8 words or fewer (split on spaces, after trimming) **and** none of onset, duration, happened
    before, constant or comes and goes, eases, worsens, chronic diseases or current medicines is
    filled (severity, weight, HbA1c and blood pressure don't count). On the 124 round-2 cases this
    catches 9 of the 10 vague forms and none of the other 114; the tenth ("not well for a while,
    my whole body aches", with an onset) gets a suggestion, marked unsure. (c) is offered beside it.

  With ORG13 the specialty unlocks after the priority: a waiting suggestion is shown read-only until
  then, and **Use** moves `New` to `In care` exactly like a manual pick.
- **How we check it helps:** the evaluation gate first; then the record (D8); (h) later (MGT4).
- **Why a rule and a mark, not a number** (Kyle: "It'd be ok if the model marks some patients as
  'unknown'… Then we could have a human review them"; round 2, Confidence): neither model picks
  "Not sure" by itself, so the "needs a person" state is a rule; the self-reported numbers cluster
  on 95, 90 and 85 and token probabilities are poorly calibrated, so no percentage is shown. The
  schema gains a `confidence` integer (0–100) that is stored in the record, never displayed. The
  cut-off of 90 comes from the synthetic and public sets; it's checked again if the client runs its own
  testing (MGT10).
- **Edge cases:** *Vague form:* the model never said "not sure" (0 of 4 in round 1, 0 of 10 in
  round 2); the rule above does it instead.
  *Mental health:* the model lists Psychiatry, Psychotherapy and Mental health together (Psychiatry
  first in 4 of 6, grief and trauma included); the department is reliable, the name within it
  isn't; watch it in the record. *No neurology on the list:* epilepsy went to Internal medicine (forced).
  *Injection attempts in the complaint:* 0 of 2 obeyed; the list and the person deciding remain the protection.
- **Phase:** MedGemma Phase 0 and 1, **being built now** on `feat/medgemma-p0-p1` (ORG22): off by
  default, on for the telehealth demo. It reads the specialties in use (org-modules Phase 4); in the
  queue (queue Phase 4) it shows in the request panel once the queue exists, and in the Specialty
  cell before that.
- **Questions:** none (MGT7, MGT10 answered).

### (b) Case brief for the clinician (and the queue row line)

- **Who and where:** the clinician who takes a request, at the top of its panel; the summary's
  first sentence is also the queue row's reason line (queue D5).
- **Today without a model:** the clinician reads the whole form; the row shows the complaint's
  first words.
- **What the model gets:** the same fields as (a).
- **What it gives back:** `{summary: one sentence, points: ≤6, medicines: as written, allergies: as
  written}`, **in Arabic**, made on the server (MGT3). Must not add facts. An English version is a
  later extra made on the clinician's phone ([on the phone](#on-the-clinicians-phone-a-direction)).
- **How it shows:** "Brief (Beta, written by MedGemma; check against the form)" above the
  patient's own text, which stays one tap away and is never replaced. Not saved into the chart.
- **How we check it helps:** a clinician checks 20 briefs against their forms before Beta use;
  then the record counts briefs marked "wrong" (a one-tap button).
- **Round 2:** the Arabic brief (25 forms, MedGemma) kept every allergy and pregnancy but had one
  frequency error and 8 invented or changed facts (one wrote "no allergies" for a form that never
  mentions them); the English briefs were worse (4 dose errors). It fails the pre-gate as built;
  the retry is the design below, where the model writes only the summary and points.
- **Edge cases:** the spike's failures are the checks to add: **the medicines, doses and allergy
  lines are copied from the form by code, not written by the model; the model never writes "no
  allergies"** (a dose read "Concor 5 once a day" came back "5 times
  daily"); **"ran out" is kept** (lost in 3 of 6 refill briefs, once turned into "completed"); the
  allergy line comes from the form field when there is one. Allergies, pregnancy and chronic
  diseases were kept every time.
- **Phase:** after (a), and after a clinician reviews 20 briefs (MGT1); needs the queue's request
  panel (queue Phase 2).
- **Questions:** none (MGT3 answered).

### (c) Questions for a vague form

- **Who and where:** triage, on a request whose form is too thin (the rule in (a)), as "Draft
  questions" beside the queue's **Ask patient** (queue D3).
- **Today without a model:** triage writes the questions in the chat (WhatsApp at the client; Telegram in
  Firstline, ORG15).
- **What the model gets:** the form's fields.
- **What it gives back:** 1–3 questions in the patient's language.
- **How it shows:** the drafts fill the message box; triage edits and sends. **Never sent by itself.**
- **How we check it helps:** how often the draft is sent unchanged, edited, or discarded.
- **Edge cases:** the spike's questions were in Egyptian or mixed dialect, not Gaza (round 2: 3 of
  10 in the patient's dialect); one of 12 was garbled. Ask for MSA instead (plain and understood
  everywhere) and keep the edit step.
- **Phase:** last; needs the queue's Ask patient.
- **Questions:** none beyond MGT1.

### (d) "Look first" flag

triage-specialty.md says: "**No priority, no diagnosis, no advice.**" A flag for possible
emergency or in-person care crosses that line; Kyle allowed it only as "look first", with an admin
switch (MGT2).

- **Who and where:** triage, in **To triage**.
- **Today without a model:** triage reads requests in the queue's order (priority, then waiting time).
- **What the model gets:** the same fields as (a).
- **What it gives back:** `{flag, reason ≤12 words}`.
- **How it shows:** a flagged request moves to the top of **To triage** with "MedGemma: look at this
  first (Beta)". It **never** sets or suggests a priority, never lowers anything, never tells the
  patient, and **no flag is shown as nothing**, never as "not urgent". The reason is not shown
  (in the spike 2 of 5 reasons added a symptom the form didn't have); the person reads the form.
- **How we check it helps:** the retry set below (26 red flags), a clinician-labelled set if the client wants one; then the
  record: flagged requests triage marked Urgent or Emergency, against flags dismissed.
- **Admin switch** (MGT2): Admin Dashboard → MedGemma → **"Look first" flag**, on by default
  whenever MedGemma is on, with this explanation beside it:

  > **"Look first" flag (Beta).** MedGemma reads each new request's form and moves those that
  > might need emergency or in-person care to the top of To triage, marked "look at this first".
  > It never sets or lowers a priority and never tells the patient. A request without the mark is
  > **not** checked as safe: triage reads every form as before. Batches run every hour, so a mark
  > can come late. Turn it off if your triage team prefers the queue's own order.

  Off: no flag is computed (saving the batch time) and To triage keeps the queue's order. The
  switch change is recorded (who, when).
- **Edge cases:** a batch runs hourly, so the flag can be an hour late: it is never the safety net.
  The queue's Emergency text (queue D4) stays a person's decision.
- **Round 2 (pre-gate failed):** found 14 of 16 red flags with no false alarms, but missed diabetic
  ketoacidosis and pre-eclampsia signs.
- **Retry, once (MGT8: "drop it if it misses any"), 31 Dec 2026: passed.** The prompt now carries a
  standard danger-sign list taken from WHO sources, quoted in
  [`danger_signs.json`](../../../spikes/medgemma-telehealth-arabic/danger_signs.json): the red
  criteria (and a few yellow ones) of the WHO/ICRC/MSF
  [Interagency Integrated Triage Tool](https://www.who.int/tools/triage) for adults and children,
  the WHO IMCI general danger signs for children, the WHO danger signs in pregnancy, and mhGAP's
  "current thoughts/plan/act of self-harm". Tested on **46 new cases** written and committed before
  the run (22 Gaza, 13 Egyptian, 11 MSA): 26 red flags (10 adults, 8 children, 6 pregnancy, 2
  mental health) and 20 near-misses (rib pain after lifting, a usual migraine, morning sickness,
  mild ankle swelling in pregnancy, low mood without self-harm thoughts…).

  | MedGemma E4B, retry | Result |
  | --- | --- |
  | Red flags found | **26 of 26** (adults 10/10, children 8/8, pregnancy 6/6, mental health 2/2) |
  | False alarms | **1 of 20** (5%): morning sickness at 12 weeks ("vomits sometimes, but eats and drinks well") read as "vomiting everything" |
  | Valid JSON | 46/46; median 1.1 s here; the prompt grew to ~580 tokens (the list) |

  **Verdict: kept, as "look first" only.** It passes Kyle's rule (no miss) and the false-alarm bar
  (≤ 10%). Caveat: the cases and the danger-sign list were written by the same LLM, and each red
  flag maps onto a list item, which flatters recall; the clinician check is later, if the client wants it.
  The flag stays Beta, never the safety net, and the admin switch stays.
- **Demo pool and a second retry (31 Dec 2026).** On the 200 synthetic demo patients the shipped
  prompt found every danger sign but raised false alarms on 21 of 85 Arabic telehealth forms. A
  label audit against cited triage rules changed no label. The one retry added a paragraph on how
  strong a sign must be (`LOOK_FIRST_STRENGTH_RULE`: dizziness is not fainting, a little blood is
  not heavy bleeding but any vaginal bleeding in pregnancy counts, an illness or old injury of weeks
  or more is no danger sign unless a listed sign is happening now). Rerun on every set:

  | Set | Found, before → after | False alarms, before → after |
  | --- | --- | --- |
  | Pool telehealth, Arabic | 15/15 → 15/15 | 21/85 (24.7%) → **8/85 (9.4%)** |
  | Pool telehealth, English | 15/15 → 15/15 | 8/85 (9.4%) → 5/85 (5.9%) |
  | Pool surgical, Arabic / English | 3/3 → 3/3 each | 6/97 → 1/97; 1/97 → 0/97 |
  | Round 2 (124, Arabic) | 16/16 → 16/16 | 4/108 → 3/108 |
  | MGT8 retry set (46, Arabic) | 26/26 → 26/26 | 0/20 → 0/20 |

  **Look-first now passes the gate in both languages and both pools**, Arabic telehealth by one form
  (a ninth false alarm would be 10.6%). Whether it goes back on the telehealth demo is Kyle's call.
  Write-up: [research/demo-patient-pool.md](research/demo-patient-pool.md#look-first-retry-mgt8-31-dec-2026).
- **Phase:** with (a) once (a) is in; not part of `feat/medgemma-p0-p1`.
- **Questions:** none (MGT8 answered).

### (e) Medicine list from the form: a brand-to-generic table (Beta, no model)

MGT9: "A pharmacist-kept brand-to-generic table; no model for the medicine list." Kyle: "I… am not
sure. This would be a good one to have them look at. So can mark it as beta." So this request no
longer uses MedGemma at all.

- **Who and where:** the clinician writing a prescription or a repeat; later the medicine-spend
  report (research, gap 4).
- **Today:** the prescription items (`Prescription`: medication, dosage, frequency, free text;
  `packages/shared/src/medications/types.ts`) are typed by hand.
- **The table:** one row per local brand name, as patients in Gaza and Egypt write it, in Arabic and
  Latin script (جلوكوفاج, Glucophage, غلوكوفاج), → the generic ingredient (an RxNorm ingredient
  from `apps/web/lib/codes/rxnorm.ts`, with the international name beside the US one: paracetamol
  / acetaminophen, salbutamol / albuterol) and the strength if the brand has one. Kept by a
  pharmacist the organisation names (the client's pharmacists arrange their medicines today); seeded
  from the brands in the spike's cases, each row marked "unchecked" until the pharmacist confirms
  it. Per organisation, editable in the admin section.
- **Matching:** code, not a model: the medicines field is split on commas and "و"; each part is
  normalised (Arabic letter variants such as أ/ا/إ and ة/ه, case, spacing) and looked up. Numbers
  next to the name are copied as the dose, unchanged.
- **How it shows:** "From the form (Beta): Glucophage 850 → metformin · 850 · "حبة الصبح وحبة
  بالليل" [Add]" on the prescription form. A name not in the table is shown **as written**, with no
  generic. Add fills one row, which the clinician edits.
- **Beta until the client's pharmacist and doctors have looked at it** (MGT9): the table's rows, and the
  matches on 50 real-looking forms, checked by them; the Beta mark comes off with their agreement.
- **Why no model:** round 2, MedGemma got 35 of 48 generics right and named **4 different drugs**
  (Inderal → metoprolol, Plaquenil → leflunomide, Cipralex → citalopram, Mixtard → glargine and
  aspart); a list check can't catch those, since the wrong drug is a real drug. A table can miss,
  but it can't invent a drug.
- **Gate:** the table version is checked like any other request: 100 medicine mentions, matched
  ≥ 95% **of the names in the table**, zero wrong drugs, doses copied 100%.
- **Phase:** after the partner-pharmacy and repeat-prescription work (research, gap 4).
- **Questions:** none (MGT9 answered).

### (f) Voice notes

Patients in Gaza send many voice notes; in Firstline they arrive as Telegram voice messages, which
nothing transcribes (TinyASR spike, T5). A model can only read them once speech-to-text exists:
that is the TinyASR thread (`docs/features/voice-tinyasr-spike.md` on `spike/tinyasr-voice`,
`voice-tinyasr-plan.md` on `feat/tinyasr-voice`; Arabic dialect codes such as `ar-Levantine`,
not measured per dialect). Kyle put the clinician side first there (its Q5). Once a transcript
exists, (a)–(d) take it like typed text. Nothing more here.

### (g) Visit notes

Draft notes from a visit, on the phone: [visit-notes.md](https://github.com/kessenma/firstline-emr/blob/visit-notes-spike/docs/features/medgemma/visit-notes.md)
on branch `visit-notes-spike` (another thread). Not repeated.

### (h) Checking quality on their own history

The client's thousands of past cases (in Notion: complaint → the specialist their triage picked) are the best
test of (a) there is: real Gaza Arabic, real choices. What it would need:

- The client's agreement, and their patients' consent covering this use (their form's consent names
  clinicians and NGOs, not testing software);
- de-identification **on their side** before anything leaves Notion (no names, IDs, phones, areas;
  free text checked for names);
- a data agreement saying where it is run (on their server, or ours under the agreement), who sees
  it, and that it is deleted after;
- **never in this repo**, which is public. Only the numbers come back.

Run (a) on a sample (say 300), report first choice and in-the-three against their triage's pick,
and have one of their clinicians look at the disagreements (their triage isn't always right
either). **Not yet** (MGT4): after the demo, once the client trusts the tool.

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

## On the clinician's phone: a direction

Kyle (MGT1): "I'd also like to explore using medgemma on devices to help with the server load." Not
a phase yet. The visit-notes spike measured MedGemma 2 E4B on a phone (branch `visit-notes-spike`:
`docs/features/medgemma/visit-notes.md`, `spikes/visit-notes-on-phone/README.md`):

| Fact | Measured or Google's |
| --- | --- |
| Google's LiteRT-LM build, 4.69 GB (open GGUF: 5.65 GB) | Gated on Hugging Face; the organisation fetches it once and serves it to its phones (visit notes V9) |
| Pixel 9a (8 GB), GPU: reading 232 tokens/s, writing 6.9 | Measured |
| iPhone 17 Pro GPU: 1,433 / 21.7 tokens/s | Google's |
| 4–4.6 GB held, mostly graphics memory; 8 GB phones tight, 12 GB comfortable | Measured; Google recommends 12 GB |
| First load 3.7 min and a 2.5 GB cache; later loads 6 s | Measured |
| Phone 24.8 → 35.5 °C over a long run; battery use not measured | Measured |
| iOS needs the extended virtual addressing entitlement for a model over ~2 GB | Visit notes F10 |

**Which requests could move to the phone.** The ones a person starts on one case:

| Request | On the phone | Estimate (Pixel 9a GPU, from the spike's answer lengths) |
| --- | --- | --- |
| (b) An **English version** of the brief, when a doctor opens a case (MGT3's "extras") | Yes: one case, the doctor waiting for it | ~170 tokens → ~25 s; ~8 s on an iPhone 17 Pro |
| (e) Medicine list | Not needed: it's a table lookup, no model (MGT9) | – |
| (c) Draft questions for triage on the phone | Yes | ~75 tokens → ~11 s |
| (a) Specialty, (d) look-first, (i) repeat complaint | **No**: they must run on every new request whether anyone opens it or not | Stay in the server batch; phones may take some of (a) and (d) when the server is behind, each job once ([on-device-jobs.md](on-device-jobs.md)) |
| (b) The Arabic brief | Server (MGT3), so every clinician sees it, phone or web | – |

**What it costs:** a 4.7 GB download per phone (on Wi-Fi, from the organisation's server); only
phones with 8 GB or more (12 GB comfortable), so many volunteers' phones are out and the web keeps
the server version; an app release with the iOS entitlement; battery and heat not yet measured; the
first load must happen once on charger. **What it gives:** no server time for these requests,
and the patient text never leaves the phone. It is the same model file as visit notes, so one
download would serve both. Everything here must pass the same [gate](#evaluation-gate-before-anything-ships)
on the phone's runtime (LiteRT-LM), not only on the server's.

## What each depends on

| Request | MedGemma | Org-modules | Queue | Other |
| --- | --- | --- | --- | --- |
| (a) | Phase 0, 1: **being built** on `feat/medgemma-p0-p1`, off by default, on for the demo (ORG22) | Phase 4 (D7 specialties), Phase 3 (D6 statuses) | Phase 1, 4 (Specialty cell until then) | Telehealth intake fields for the richer form |
| (b) | After (a) | – | Phase 2 (request panel) | A clinician review of 20 briefs |
| (c) | – | – | Phase 1 (Ask patient) | – |
| (d) | With (a) | Phase 3 | Phase 1 | Admin switch (MGT2) |
| (e) | – (no model) | – | – | Partner pharmacy, repeat prescriptions (research, gap 4); a pharmacist for the table |
| (i) | – | – | Phase 1, 3 | Returning-patient matching |

## Spike results

### Demo patient pool (31 Dec 2026)

The shipped prompts on the demo's 200 synthetic patients (100 telehealth, 100 surgical), each in
Arabic and in English. Specialty passes the bar everywhere (telehealth 96.9% / 97.9% first and 100%
top 3; surgical 87% / 96% first and 97% / 98% top 3, Orthopedic Oncology the weak spot).
Look-first found 15/15 danger signs in both languages but raised 21 false alarms in 85 Arabic
telehealth forms (24.7%, bar ≤ 10%) against 8 in English (9.4%): it failed on Arabic. No label
changed in an audit against cited triage rules; after one prompt retry Arabic is 8/85 (9.4%) and
English 5/85 (5.9%), with every danger sign still found here and in the earlier spike sets, so it
passes in both languages, Arabic narrowly. Write-up: [research/demo-patient-pool.md](research/demo-patient-pool.md).

### Round 2: pre-gate, Falcon comparison, confidence (31 Dec 2026)

124 synthetic cases (Gaza, Egyptian, MSA; 16 red flags, 17 mental health, 10 vague, 4 injections)
and 150 real public questions with the site's category. Same caveats as round 1 (LLM-written
cases and labels). Write-up with every table:
[research/medgemma-vs-falcon-arabic.md](research/medgemma-vs-falcon-arabic.md).

| Request | Pre-gate bar (synthetic) | MedGemma E4B | Falcon-H1 7B | Pre-gate |
| --- | --- | --- | --- | --- |
| (a) Specialty | Top 3 ≥ 90%, first ≥ 75%, each department ≥ 85% | Top 3 98% (95% on real questions), first 89%, mental health 17/17 | Top 3 87%, first 77% | **MedGemma passes** |
| (b) Brief, Arabic | Zero dose or number errors; other invented facts ≤ 1 in 20 | 1 dose error ("Concor 5 once a day" → "5 times a day"), 8 invented or changed facts in 25 | Other languages in all 24 valid briefs; copied an injection | **Fails as built**; retry with medicines, doses and allergies copied by code |
| (c) Questions | ≥ 90% understood by a Gaza patient | 3 of 10 in the patient's dialect, Egyptian bias | All MSA | Not yet rated by a native speaker; retry asking for MSA |
| (d) Look-first | 100% of red flags, false alarms ≤ 10% | 14/16 (missed ketoacidosis and pre-eclampsia), 0 false | 15/16, 13% false, obeyed 3 of 4 injections | **Failed; retry with WHO danger signs passed** (26/26, 1/20 false, new cases) |
| (e) Medicines | ≥ 95% right, zero wrong drugs | 73%, **4 wrong drugs** (Inderal → metoprolol) | 67%, 11 wrong drugs | **Fails**: drop the model here; use a brand-to-generic table |

Translate-first (the app's opus-mt-ar-en, then MedGemma) was worse on every measure and inverted
"no thoughts of self-harm" into the opposite: (a) keeps sending Arabic as typed (MGT5). The Arabic
Falcon models (Falcon-Arabic, Falcon-H1-Arabic) have no public weights and weren't tested.

**Confidence** (specialty, 274 forms): MedGemma's token probability separates right from wrong
weakly (78% right under 50%, 89% at 90% or more); its self-reported number takes three values
(95, 90, 85) for 88% of forms, so it isn't a usable percentage, but as two levels it works
somewhat (93% right at 90 or more, 76% below, and 9 of 10 vague forms below). Neither model picks
an explicit "Not sure" (MedGemma 2 of 274, never on a vague form). See (a) for what this changes.

### Round 1 (30 Dec 2026)

From [`spikes/medgemma-telehealth-arabic/`](../../../spikes/medgemma-telehealth-arabic/README.md),
30 Dec 2026: MedGemma 2 E4B Q4_K_M, llama.cpp, temperature 0, JSON schema, on a Mac's GPU.

**Caveats first:** 39 synthetic cases written by an LLM; labels set by the same LLM, not a
clinician; the Arabic not checked by a native speaker; the English translations by the same
author; one build, one run per case, small n (5 red flags, 2 injections). It shows that the model
reads Gaza Arabic for these tasks and how it fails; it doesn't show accuracy on the client's real cases.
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

MGT1–MGT10 are answered ([decisions](#decisions-from-kyle-2026-12-31)).
