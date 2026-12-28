# Request: suggest a specialty at triage

Status: proposed, first in line (MG1). Part of the [MedGemma folder](README.md); the shared rules
(endpoint, greyed buttons, suggestions only, record, Beta) are there.

## Kyle's words

> The other main feature I am building is for the triage staff to be assisted by that LLM to help
> with assigning patients to the right specialty.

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
model: the button shows greyed with the docs link.

## What the model gets

Only these fields of the one patient (D6 in the README):

- chief complaint, diagnosis text, diagnosis category, ICD-10 code if set
  (`apps/web/db/schema/patients.ts`)
- age in years and gender as recorded (no date of birth)
- the latest triage note (**Additional Notes**), if any
- the organisation's specialty list with each field (`apps/web/db/schema/specialties.ts`), and
  which specialties have an approved clinician

Not sent: name, contact details, record number, messages, images (images could come later with
the multimodal build; out of scope here).

## What it gives back

Up to three specialties **from the list**, best first, each with one short reason ("hand injury,
tendon"), or "not sure". Anything not in the list is dropped (D5). No priority, no diagnosis, no
advice.

## How it shows

```
Specialty  [ Choose…  ▾ ]  [ Suggest ]            ← greyed + "Needs MedGemma" link when off

after Suggest:
  Suggested (Beta):  Hand & Upper Extremity · "laceration over flexor tendons"   [Use]
                     Orthopedic Trauma · "open wound after blast"                [Use]
  Not what you need? Choose from the list as usual.
```

- **Use** fills the cell as if triage picked it, so the usual notification and the No Clinicians
  Available check run unchanged.
- The suggestion never fills the cell by itself, and never changes status or priority.
- While waiting: a spinner in the button, at most 20 seconds, then "No answer from MedGemma" and
  the normal picker.

## How we check it helps

- The record (D8) shows how often triage took the first suggestion, another one, or neither.
- Before calling it useful: a set of about 50 demo or de-identified cases with the specialty a
  clinician chose, run through the prompt; report how often the clinician's pick is first, and in
  the three.
- Kyle or a clinician reviews a sample before the Beta mark comes off.

## Edge cases

| Case | Handling |
| --- | --- |
| Chief complaint in Arabic | Sent as typed; check language quality first (README, Risks). If poor, offer the translation service's English text when one exists |
| Empty chief complaint and diagnosis | Button disabled: "Add a chief complaint first" |
| The model names a specialty not in the list | Dropped; if nothing is left, "not sure" |
| Patient text that tries to steer the model | Answers outside the list are dropped (D5); the suggestion is never acted on without a person |
| Specialty with no approved clinician suggested | Shown with "no clinician yet"; Use leads to the usual No Clinicians Available dialog |
| Endpoint slow or down | Timeout, message, normal picker; the admin section shows the last error |
| Telehealth intake (programs) | Same cell, same flow (`docs/features/programs/`) |

## Phase

Phase 1 of the folder, after Phase 0. Server route `POST /api/medgemma/triage-specialty` with the
patient id (triage and admins only, chart access checked), prompt built on the server, web cell
change, record, docs section on the triage page.

**Done when:** on a local stack with a model, Suggest returns choices from the list only, Use
sends the usual notification, and with the env unset the button is greyed with a working link.

## Questions

None beyond MG1–MG5 in the README.
