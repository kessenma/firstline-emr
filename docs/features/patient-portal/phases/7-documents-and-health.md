# Phase 7: documents and My health (read only)

Branch `pp-p7-documents` off `patient-portal` after Phases 2 and 4 are merged. Runs beside
Phases 5 and 6. Web only.

Read: README → D14, D22, F17, F26, F29, F30; `contract.md` → Patient portal API (Phase 7 rows);
prototype picture 9 (`PatientScreens.tsx` on branch `patient-portal-prototype`);
`apps/web/lib/visits/service.ts`, `apps/web/lib/clinical/listItems.ts`, the patient prescription
page under `apps/web/app/rx-order/patient/`.

## Owns

- New: `apps/web/app/portal/(app)/documents/page.tsx`, `apps/web/app/portal/(app)/documents/prescriptions/[id]/page.tsx`,
  `apps/web/app/portal/(app)/health/page.tsx`, routes `apps/web/app/api/portal/documents/`,
  `apps/web/app/api/portal/prescriptions/[id]/`, `apps/web/app/api/portal/intake/`,
  `apps/web/app/api/portal/health/route.ts` (GET), `apps/web/lib/portal/documents.ts` (+ tests),
  components under `apps/web/components/patient-portal/documents/` and
  `apps/web/components/patient-portal/health/`, texts
  `packages/shared/src/patient-portal/texts/documents.ts`, `packages/shared/src/patient-portal/texts/health.ts`.
- Needs from lead: the `PortalPrescription`, `PortalPrescriptionDetail`, `PortalVisit`,
  `PortalIntake` types in `packages/shared/src/patient-portal/types.ts` (send the exact lines).

## Checklist

- [ ] Prescriptions: every rx order of the patient that was sent to them (`patient_link_sent_at`
  set), newest first; status words for patients (ready, collected, partly collected, cancelled);
  detail page shows medicines, dose text, prescriber, dates and the pharmacy QR the patient page
  shows today, with no access code asked (D22). Opening it does not stamp
  `patient_link_opened_at` (that stays the code page's).
- [ ] Visit summaries: `listEncounters` minus removed ones; date, kind in patient words (clinic
  visit, video call, home visit, field visit), reason, clinician name, vital signs of that visit
  with units as stored; never the encounter `note`, never clinical notes, never lab results in v1.
- [ ] Health questions: shows whether the intake form was sent and when; "Open the form" POSTs
  `/api/portal/intake`, which reuses a valid intake token or makes one (`findExistingValidToken`,
  `generateIntakeToken`) and answers the existing form's address; the form opens in the same tab.
- [ ] My health (read): allergies (incl. "no known allergies"), current medicines, active
  problems; inactive and removed ones hidden; items from the patient marked "Added by you".
- [ ] Chips on the messages page (Phase 5) link here; if Phase 5 isn't merged yet, leave the
  links in a note for the lead.
- [ ] Texts in all 8 languages.

## Docs (same package; rules: `docs.md`)

- [ ] Create `apps/docs/content/docs/patients/portal/documents.mdx` "Documents and your health":
  prescriptions (no code needed in the portal), visit summaries (what they show), health
  questions, My health. ~300 words. Shots `portaldocs-01-…` documents, `portaldocs-02-…` a
  prescription, `portaldocs-03-…` My health (web-phone).
- [ ] `apps/docs/content/docs/patients/prescription-link.mdx`: one line and link for portal patients.
- Needs from lead: `documents` in `apps/docs/content/docs/patients/portal/meta.json`.

## Done when

- Browser as a seeded portal patient with a sent prescription, two visits with vitals, allergies
  and medicines: every page shows the right items; the prescription QR matches the patient rx
  page's; the form opens prefilled as from Telegram.
- Another patient's prescription id → 404.

## Checks

Web types, web tests, guards, commitlint; browser look at 390 px, light and dark, English and
Arabic.
