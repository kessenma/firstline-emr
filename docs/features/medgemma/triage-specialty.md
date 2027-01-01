# Request: suggest a specialty at triage

Status: first in line (Kyle, MG1). Part of the [MedGemma folder](README.md); the shared rules
(connection, batches, greyed buttons, suggestions only, record, Beta) are there.

## Kyle's words

> The other main feature I am building is for the triage staff to be assisted by that LLM to help
> with assigning patients to the right specialty.

> when patients need triage placements the model could run in intervals set up by the admin?
> every hour, every 3, every 6, 12, or 24?

## Who and where

Triage staff (and admins) on the web patient dashboard, in the **Specialty** cell of a patient's
row (`apps/web/components/patient-dashboard/cells/SpecialtyCell.tsx`). Triage sets status and
priority first; the specialty unlocks after both
([triage page](../../../apps/docs/content/docs/clinicians/triage.mdx)).

## Today without a model

Triage reads the chief complaint and chart, messages the patient if needed, and picks a
specialty from the list. Picking it notifies that specialty's clinicians; with none approved,
**No Clinicians Available** offers others
(`apps/web/components/patient-dashboard/modals/NoSpecialtyDoctorsModal.tsx`). Unchanged without a
model: a greyed line with the docs link, or nothing if the admin hid MedGemma buttons (MG4).

## What the model gets

Only these fields of the one patient (D6 in the README):

- chief complaint, diagnosis text, diagnosis category, ICD-10 code if set
  (`apps/web/db/schema/patients.ts`)
- age in years and gender as recorded (no date of birth)
- the latest triage note (**Additional Notes**), if any
- the organisation's specialty list with each field (`apps/web/db/schema/specialties.ts`), and
  which specialties have an approved clinician

Not sent: name, contact details, record number, messages, images.

## What it gives back

Up to three specialties **from the list**, best first, with one short reason for the first (at most
12 words, "hand injury, tendon"), or "not sure", as JSON in a fixed shape (forced by the runtime
where it can). The answer is kept short because writing is most of the time on a small server
(MG12, Kyle: "start with 3 and see how that goes, I'm ok with tinkering"; measured on ARM: 58
tokens, 16 s a patient, against 50 and 14 s for one; README, Measured on an 8 GB ARM server).
Anything not in the list is dropped (D5). No priority, no diagnosis, no advice. Answer limit
generous (1,024 tokens), because the model may think first (README, Facts).

## When it runs

**In batches** (README R4, D9): every 1, 3, 6, 12 or 24 hours as the admin sets (default every
hour), and **Run now** in the admin section. A batch takes patients who:

- have no specialty yet, are not discharged, and have a chief complaint or a diagnosis, and
- have no suggestion for their current details (the input fingerprint in the record, D8).

At most 50 a batch, oldest first, stopping before the next batch is due. On this server, the
free-memory check runs first (R5). Each result is saved as a waiting suggestion in the record.

**Suggest now**, on one row, only when the admin marked the connection as fast enough (own machine
with 8 vCPU or more, or an outside service). It runs that one patient at once, 60 seconds at most.

## How it shows

```
Specialty  [ Choose…  ▾ ]
  Suggested (Beta):  Hand & Upper Extremity · "laceration over flexor tendons"   [Use]
                     Orthopedic Trauma · "open wound after blast"                [Use]

no suggestion yet:   MedGemma suggests at 14:00            [Suggest now]  ← only on fast connections
details changed:     (old suggestion hidden) MedGemma suggests at 14:00
nothing connected:   greyed line "Needs MedGemma, an optional local model · What it does"
```

- **Use** fills the cell as if triage picked it, so the usual notification and the No Clinicians
  Available check run unchanged. The record marks it taken; picking another specialty marks it
  changed.
- The suggestion never fills the cell by itself, and never changes status or priority.
- Triage never waits for the model: an urgent patient is placed by hand as today.

## How we check it helps

- The record (D8) shows how often triage took the first suggestion, another one, or neither.
- Before calling it useful: about 50 demo or de-identified cases with the specialty a clinician
  chose, run through the prompt; report how often the clinician's pick is first, and in the three.
  Run the same set on the 4-bit E4B and on any outside model an organisation uses.
- Kyle or a clinician reviews a sample before the Beta mark comes off.

## Edge cases

| Case | Handling |
| --- | --- |
| Chief complaint in Arabic | Sent as typed; check language quality first (README, Risks). If poor, use the translation service's English text when one exists |
| Empty chief complaint and diagnosis | Not taken into a batch; no Suggest now |
| The model names a specialty not in the list | Dropped; if nothing is left, "not sure" |
| Empty answer (thinking used the limit) | Counted as "no answer", retried once in the next batch, then left |
| Patient text that tries to steer the model | Answers outside the list are dropped (D5); the suggestion is never acted on without a person |
| Specialty with no approved clinician suggested | Shown with "no clinician yet"; Use leads to the usual No Clinicians Available dialog |
| Details change after a suggestion | Fingerprint differs: old suggestion hidden, patient goes into the next batch |
| Batch postponed (memory) or model down | The row says "MedGemma suggests at <next time>"; the admin section shows why |
| Outside service | Same flow; the record keeps the model name (R6) |
| Telehealth intake (programs) | Same cell, same flow (`docs/features/programs/`) |

## Phase

Phase 1 of the folder, after Phase 0: the batch runner (from `apps/web/instrumentation.ts`, like
`apps/web/lib/my-cases/sweep.ts`), `POST /api/medgemma/triage-specialty` for Suggest now (triage
and admins only, chart access checked), prompt built on the server, the cell change, the record,
a docs section on the triage page.

**Done when:** on a local stack with llama.cpp server, Run now fills waiting suggestions from the
list only, Use sends the usual notification, the model's memory is free two minutes after the
batch, and with the env unset the cell shows the greyed line.

## Questions

MG7 in the README (schedule default and Suggest now).
