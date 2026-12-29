# Sample records through Firstline's import

Written 2026-12-29. Sample records from two live test servers were run through Firstline's
import mapper (`apps/web/lib/fhir/import/mapResource.ts`, the same function a file import or a
pull uses), to see how much of another system's data Firstline already takes. Counts only; no
patient content is reproduced here. The samples stay on the Mac and are **not** in the repo:
Oracle's terms keep its data Oracle's ([02-oracle-health.md](02-oracle-health.md) §7).

Script: `map-samples.ts` in the local research folder (run with `bun`). It calls `mapResource`
on each line of `<Type>.ndjson` and counts what comes out.

## Samples

| Server | What | How it was read |
|---|---|---|
| Oracle Health open sandbox (`fhir-open.cerner.com`, R4) | 5 test patients: 45 Patient, 200 Condition, 14 AllergyIntolerance, 115 MedicationRequest, 20 Procedure, 50 Encounter, 176 Observation, 177 DocumentReference, 5 FamilyMemberHistory | No login; read-only |
| OpenMRS dev3 (`dev3.openmrs.org`, FHIR2 module, R4) | 5 demo patients: 195 Condition, 6 AllergyIntolerance, 5 MedicationRequest, 200 Encounter, 200 Observation, 4 Practitioner | OpenMRS's published demo login; GET only |
| OpenEMR 8.6.0 (baseline) | The fixtures already in the repo (`apps/web/lib/fhir/__fixtures__/openemr-8.6.0`) | — |
| Epic sandbox | none | Every patient read needs a token (401), so this waits for Kyle's free fhir.epic.com app ([01-epic.md](01-epic.md) §5) |

## What each record became

**Oracle Health**

| Type | Taken | Skipped / not taken |
|---|---|---|
| Patient | 45 of 45 | — (1 warning: date of birth with month only) |
| Condition | 103 problems | 97 marked entered-in-error in the sandbox (correctly skipped) |
| AllergyIntolerance | 13 | 1 entered-in-error |
| MedicationRequest | 113 medicines | 2 entered-in-error |
| Procedure | 17 surgeries | 3 entered-in-error |
| Encounter | 47 visits | 3 with no date |
| Observation | 152 vitals and labs | 23 not taken (social history, no category), 1 computed |
| DocumentReference | 0 | 171 PDFs and 6 other files are links (`attachment.url`), not inline; a file can't follow them, a pull could (`readBinary`) |
| FamilyMemberHistory | 0 | 5 have a relationship but no condition, so nothing to keep |

**OpenMRS**

| Type | Taken | Skipped / not taken |
|---|---|---|
| Patient | 5 of 5 | — |
| Condition | 195 problems | — (codes are CIEL and SNOMED; **no ICD-10** on any of them) |
| AllergyIntolerance | 6 | — |
| MedicationRequest | 5 | — |
| Encounter | 200 visits | — |
| Practitioner | 4 | — |
| Observation | 58 labs | **124 vital signs not taken** (see below), 18 other |

## Two import gaps this found

Both are small, both fix code that already exists, and neither needs a hospital.

1. **Oracle's record numbers are dropped.** Firstline keeps a patient identifier for matching
   only when its type is `MR`, `PT` or `PI`, and it reads only the first coding of the type
   (`apps/web/lib/fhir/patient.ts`: `id.type?.coding?.[0]?.code`). Oracle puts its own code set
   first (`.../codeSet/4`, code `10`) and the standard `MR` second. Result: **0 of 45** Oracle
   patients keep an MRN; reading any coding instead of the first would keep it on **45 of 45**.
   Without it, a second pull of the same patient can't be recognised by record number.
2. **OpenMRS vital signs are dropped.** OpenMRS files vitals under the category `exam`, not
   `vital-signs`, and codes them with CIEL concepts; only 15 of 124 carry a LOINC code (diastolic
   pressure). Firstline takes only `vital-signs` and `laboratory` and matches vitals by LOINC
   (`apps/web/lib/fhir/import/mappers/observation.ts`). Fix: treat `exam` readings with a known
   vital code as vitals, and add the eight CIEL codes for temperature, height, weight, systolic,
   diastolic, pulse, respiratory rate and oxygen saturation.

## What already works

- Everything Oracle marks entered-in-error was skipped, as it should be.
- Problems, allergies, medicines, surgeries, visits and vitals map without changes for Oracle.
- Problems, allergies, visits, medicines and practitioners map without changes for OpenMRS.
- Nothing threw. Every record became an intent, a skip with a reason, or "not taken".

So the clinical mapping is close for both. The open questions are in connecting, not in
reading the records ([README.md](../README.md)).
