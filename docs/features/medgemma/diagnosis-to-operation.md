# Request: free-text diagnosis to a planned operation and minutes

Status: proposed. Part of the [MedGemma folder](README.md); the shared rules are there.

## Kyle's words

From the My cases board (Q39, round 2), on where a model could help a planner: "turn a free-text
diagnosis into an operation name and a minutes guess", later and optional; Kyle: "MedGemma later
and optional. Without a model, its buttons show greyed out" (`docs/features/my-cases/next.md`,
Decisions Q39).

## Who and where

- Clinicians marking a patient cleared, where S2 adds **planned operation and minutes** (Q41,
  `docs/features/my-cases/next.md` → Decisions).
- Planners adding or editing a case on the Theatre list (operation and planned minutes fields).

## Today without a model

The operation is typed by hand (`surgical_cases.operation` is free text). Minutes come from S2's
durations: the median of the last finished cases of the same operation (and surgeon once there
are 3 or more), else the specialty default, else 60 (Q38). That stays the source of minutes.

## What the model gets

- diagnosis text, diagnosis category, ICD-10 code if set, chief complaint
- the patient's specialty
- age in years
- the operation names already used in this organisation (normalised as S2's durations do:
  trimmed, lower case), with how often each was used, so it can pick one of them

Not sent: name, contact details, record number, notes beyond the fields above.

## What it gives back

- An operation name: one of the known names when one fits, else a short new name marked "new".
- Minutes: **not from the model** when the operation has history; the durations rule fills them.
  Only for a new name with no history does the model give a guess, shown as "guess" and rounded
  to 15 minutes.
- One short reason.

## How it shows

```
Planned operation  [ __________________ ]  [ Suggest ]   ← greyed + link when off
→ "Carpal tunnel release" (used 12 times) · 35 min (median of 12)   [Use]
→ "Flexor tendon repair" (new) · about 90 min (guess)                [Use]
```

Use fills both fields; the person can still edit them. Nothing is saved until they save the form.

## How we check it helps

- The record shows how often the suggested name was kept as is.
- Known names matter more than clever ones: a suggestion that reuses a known name keeps the
  durations learning clean (one name per operation). Count how many distinct names a mission ends
  with, with and without the button.

## Edge cases

| Case | Handling |
| --- | --- |
| No known operations yet (first mission) | Model may only suggest new names; minutes are the specialty default unless it gives a guess |
| Two known names for the same operation ("ORIF radius", "radius ORIF") | Suggest the more used one; merging names is a separate admin tool, not this request |
| Model's minutes guess far from the specialty default | Show both: "about 240 min (guess) · specialty default 90" |
| Diagnosis empty | Button disabled: "Add a diagnosis first" |
| Offline phone | Greyed with "Needs a connection to the server" (the model is on the server side) |

## Phase

Phase 3 of the folder, after Phase 1. Planned operation and durations are on `main` now
(`docs/features/my-cases/`). A button someone presses and waits on, so it shows only on a
connection marked fast enough for Suggest now (README R2, R4); otherwise greyed with "Needs a
faster MedGemma connection". Route
`POST /api/medgemma/operation`, buttons on the clearing form and the case editor (web, then
phone), record, docs on the My cases pages.

**Done when:** Suggest returns a known name with the durations rule's minutes, and only a new name
gets a model guess marked as such.

## Questions

None beyond MG6–MG9 in the README.
