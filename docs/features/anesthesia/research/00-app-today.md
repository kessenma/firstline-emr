# What Firstline has today that an anesthesia workflow would touch

Read on 19 Dec 2026 at `origin/main` `ae8619ac`. Paths are from the repo root.

## People and roles

| What | Today | Where |
| --- | --- | --- |
| Account types | 2: `Doctor`, `Triage` | `apps/web/db/schema/users.ts` (`accountTypeEnum`) |
| Specialties | 8, all orthopedic (Hand & Upper Extremity, Foot & Ankle, Spine, Sports Medicine & Arthroscopy, Orthopedic Trauma, Pediatric Orthopedics, Orthopedic Oncology, Total Joints & Arthroplasty) | `packages/shared/src/constants/doctor-specialties.ts` |
| Care-team roles per patient | 5: `surgeon`, `assistant`, `consulting`, `triage`, `coordinator`. No anesthesia role | `apps/web/db/schema/patientCareTeam.ts` (`careTeamRoleEnum`) |
| Who may open a chart | Specialty match, care-team member, triage or admin. A doctor outside the specialty joins the care team first | `packages/shared/src/care-team/chart-access.ts` |
| Marketing site | The "Join Care Team" mock-up already shows **Anesthesiologist** ("Manages anesthesia and perioperative care") and **Circulating Nurse** as roles. The app has neither | `apps/site/components/aboutPage/sections/patient-dashboard-features/ActionsFeature.tsx` |
| Roadmap | "Use Firstline for specialties beyond orthopedics, set up per instance": Planned | `apps/docs/content/docs/about/roadmap.mdx` |

## The patient's path through surgery

| What | Today | Where |
| --- | --- | --- |
| Status | 5 values: Pre-Op / Not Cleared, Pre-Op / Cleared, Peri-Op / In Surgery, Post-Op / In-Patient, Post-Op / Discharged | `apps/web/db/schema/patients.ts` (`statusEnum`) |
| "Cleared" | Set by triage. Not an anesthesia assessment: no ASA class, airway exam or fasting field anywhere | `apps/docs/content/docs/clinicians/triage.mdx` |
| "In Surgery" | Set when a doctor joins as Surgeon (Lead). It marks a stage of care, not that an operation is running now | `apps/docs/content/docs/clinicians/doctor.mdx` |
| Surgery date | One timestamp on the patient | `patients.surgery_date` |
| The operation itself | No record of a case: no start/end times, no theatre, no team for that day, no checklist | none |
| Height, weight, allergies | Height and weight are typed values with units on the patient. Allergies are coded list rows with reaction and severity | `patients.height_value/weight_value`, `apps/web/db/schema/patientListItems.ts` |

## Measurements

| What | Today | Where |
| --- | --- | --- |
| Visits | `patient_encounters`: class `AMB`, `VR`, `HH`, `FLD` (in person, video, home, field); status planned / in_progress / finished / cancelled / entered_in_error. No class for an operation | `apps/web/db/schema/encounters.ts` |
| Readings | `patient_observations`: one row per reading with LOINC code, value, UCUM unit, `effective_at`, who recorded it. Categories: `vital_signs`, `laboratory` | same file |
| Vital signs known to the forms | 8: temperature, pulse, respiration, blood pressure (systolic + diastolic parts), SpO2, height, weight, BMI. No end-tidal CO2, no pain or sedation score | `packages/shared/src/visits/vitals.ts` |
| Entering vitals on the phone | A bottom sheet, one set at a time, works offline ("Waiting to sync"). Built for a clinic visit, not for a set every 5 minutes | `apps/mobile/src/components/patient-chart/visits/VitalsFormSheet.tsx`, `apps/docs/content/docs/clinicians/mobile-app/visits-and-vitals.mdx` |
| Sync | Visits and readings are in the `clinical_lists` bucket and upload from the phone through `visitUpload.ts`. Every staff phone gets every patient's rows | `apps/powersync-server/config/sync-rules.yaml`, `apps/mobile/src/services/powersync/uploadRoutes.ts` |

## Medicines

| What | Today | Where |
| --- | --- | --- |
| Prescriptions (Rx) | For a pharmacy, sent to the patient on Telegram. Free text: medication, dosage, frequency | `patients.ts` (`rxOrders`), `encounters.ts` (`rxOrderItems`) |
| Med orders | "Request for Unavailable Medications": a request to the admins to find a medicine | `apps/web/db/schema/medOrders.ts` |
| Medicines given to the patient | Nothing records a dose that was given: no drug, dose, route, time, who gave it | none |
| Checks | None. The docs say so: no allergy, dose or interaction checks | `apps/docs/content/docs/leadership/status-and-limits.mdx` |

## Notes and voice

| What | Today | Where |
| --- | --- | --- |
| Note types | 5: `procedure`, `subjective` (SOAP), `blank`, `triage`, `patient_call` | `apps/web/db/schema/notes.ts` |
| Procedure note | Attending, procedure name, diagnosis, CPT/ICD-10 codes, notes, plan. Nothing about anesthesia | same file |
| Voice dictation on the phone | Three modes. **Hands-free** already talks and listens: it reads a prompt aloud, takes speech with the phone's own speech recognition, and moves on at a trigger word ("next", "done"). A small on-device language model fills the procedure note's fields from a transcript | `apps/mobile/src/components/patient-chart/notes/voice-dictation/` (`useHandsFreeDictation.ts`, `constants.ts`) |
| Vocabulary hints | The dictation word list has "local anesthetic", "general anesthesia", "spinal anesthesia" | `.../voice-dictation/medicalVocabulary.ts` |

## Phone app

| What | Today | Where |
| --- | --- | --- |
| Tablets | A tablet layout exists for navigation and the patient table | `apps/mobile/src/components/tablet/` |
| Bluetooth | Not used: no Bluetooth library, no Bluetooth permission in `Info.plist` | `apps/mobile/package.json`, `apps/mobile/ios/FajrEMR/Info.plist` |
| Camera, microphone, speech | Permissions are there (photos, dictation) | `Info.plist` |
| Keeping the screen on | No keep-awake library | `apps/mobile/package.json` |
| Charts | `react-native-chart-kit` is installed (used in the admin statistics) | `apps/mobile/package.json` |
| Android | Not distributed yet | `status-and-limits.mdx` |
| OpenEMR exchange | Visits and vitals move to and from OpenEMR as FHIR. Anything new here would be Firstline-only at first | `docs/features/openemr-compatibility/fhir-mapping.md` |

## In one paragraph

Firstline follows a patient before and after an operation and stops at the theatre door. It knows
who the surgeon is, but not who gave the anesthetic, what was given, or what the patient's pulse
was at any minute of the case. The pieces closest to an anesthesia record are the readings table
(timestamped, coded, offline-first) and the hands-free dictation.
