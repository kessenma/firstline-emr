# Open questions: EHR exchange

All answered 2026-12-29; see README → Decisions from Kyle. New questions go on the `ehr-exchange` board.

| ID | Question | Default | Needed by |
|---|---|---|---|
| Q1 | Which transfer matters most first? | Patients handed to a local hospital abroad (OpenMRS, Bahmni), A patient summary the patient carries, for any hospital | Phase order |
| Q2 | Is there a hospital on Epic or Oracle that might try it? | Not yet: build and test on the sandboxes, mark it Beta | Phase 7 |
| Q3 | Will you register the free developer apps when phase 2 starts? | Yes, I'll register both when phase 2 starts | Phase 5 |
| Q4 | Patient-facing sign-in: one Firstline app or one per organization? | One app per organization, no central service (current default) | Phase 5 |
| Q5 | Open-source order | OpenMRS first, Medplum as the test server, Bahmni checked after OpenMRS | Phase 4 |
| Q6 | C-CDA documents: still out? | Keep C-CDA out; use the International Patient Summary (current default) | Phase 3 |
| Q7 | Fix the two import gaps now? | Yes: one branch off main, with synthetic test records | Phase 0 |
