# Questions: EHR exchange

All answered on the `ehr-exchange` board on 2026-12-29. What each answer changes is in
README → [Decisions from Kyle](README.md#decisions-from-kyle). New questions go on the same board.

| ID | Question | Answer | Needed by |
|---|---|---|---|
| Q1 | Which transfer matters most first? | The local hospital abroad (OpenMRS, Bahmni), and a summary the patient carries | Phase order |
| Q2 | Is there a hospital on Epic or Oracle that might try it? | Not yet: build and test on the sandboxes, mark it Beta | Phase 8 |
| Q3 | Will you register the free developer apps? | Yes, both, when phase 5 starts | Phase 5 |
| Q4 | Patient-facing sign-in: one Firstline app or one per organization? | One shared app with a relay at firstline.care, set up like the push gateway | Phase 6 |
| Q5 | Open-source order | OpenMRS first, Medplum as the test server, Bahmni after OpenMRS | Phases 2–4 |
| Q6 | C-CDA documents: still out? | Yes; use the International Patient Summary | Phase 1 |
| Q7 | Fix the two import gaps now? | Yes: one branch off main, with synthetic test records | Phase 0 |
