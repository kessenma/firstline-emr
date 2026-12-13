# Questions for Kyle

All open questions live here, answerable in one sitting. Each has a default, and work goes on
with the default until it is answered. When one is answered, the lead moves it to the README's
"Decisions from Kyle" and rewrites what it touches.

Agents: add new questions at the bottom of "Open", numbered on from the last one, with the
phase that needs the answer and the default you used. Numbers are never reused.

## Open

| # | Question | Default being used | Needed by |
|---|---|---|---|
| Q17 | OpenEMR has no place for family history, and refuses smoking and drinking over its API. Should each sent patient also get one "Firstline summary" document holding those, so nothing is left behind? Each re-send would add a new dated copy, since documents can't be replaced. | Not yet (Kyle, 2026-12-13: fine, as long as it comes back). It is asked again at the Phase 3 phase check, with screenshots of note documents in OpenEMR; see README → Tracking → "Come back to". | End of Phase 3 |

## Answered

Moved to README → "Decisions from Kyle" on 2026-12-13: Q1–Q16 and Q18. What changed because of them:

- **Q3 (notes).** Researched: OpenEMR refuses notes over FHIR but takes file uploads into a
  patient's Documents through its own API. Each finished note now goes over as a text document
  in Phase 3 (README O11, D6, D20). It shows in the chart's Documents, not as a typed OpenEMR
  note. Once visits exist (Phase 4) the document is tied to its visit.
- **Q13 (medicine orders).** Researched: each line of a medicine order is a doctor's order for
  one drug, which is exactly what OpenEMR accepts over FHIR. They are in file export in Phase 2
  and sent in Phase 3. Prescriptions follow in Phase 4 (their lines have no ids yet).
- **Q14 (no known allergies).** HL7 publishes its own free code for it; Firstline uses that. The
  SNOMED code is added beside it only if it turns out to be in SNOMED's free set.
- **Q6 and the ICD-10 rework.** OpenEMR uses ICD-10-CM from the US government's free yearly
  files. Phase 1 ships the same list in one new code table, so search works on a new install.
- **Q5.** Imports warn and never block. Limiting which patients a phone holds stays separate work.
- **Q16 (call transcripts).** Sent to OpenEMR with the other notes, labelled as unreviewed
  machine transcripts. The rule from here on: send everything OpenEMR will take (README D11).
- **Q15, Q18.** A phase is ready to merge once it passes on the test install; Kyle merges. The
  test install holds no real data and can be redeployed and seeded freely.
- **"Test mode" without sign-in.** Not built: test accounts, made-up data and a throwaway
  database already exist, and a switch that turns sign-in off in a medical-records app can be
  left on in the wrong place. Say if you still want it.

## Wording waiting for approval

Drafts of legal or privacy wording go here (Phase 3 adds the "What leaves your server" row and a
privacy policy sentence). Nothing here is applied until Kyle says so.

_None yet._

## Blocked edits

Edits an agent wasn't allowed to make (for example a `CLAUDE.md`), with the exact text.

_None yet._
