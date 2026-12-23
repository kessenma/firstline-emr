# Phase 9: patient edits in the portal

Branch `pp-p9-edits` off `patient-portal` after Phases 5, 7 and 8 are merged. Runs beside Phases
10 and 11. Web only.

Read: README → D12, D13, F16, F29, Flow "Patient chart edit", Edge cases "Chart and edits";
`contract.md` → Patient portal API (Phase 9 rows); `apps/web/lib/patient/patientDetails.ts` and
`apps/web/lib/patient/chartChanges.ts` (Phase 8).

Defaults used until answered: R2-Q1 (apply at once; removing an allergy becomes a request),
R2-Q4 (which details a patient may change).

## Owns

- New: `apps/web/app/api/portal/health/items/` (POST, PATCH), edit forms in
  `apps/web/components/patient-portal/health/` and `apps/web/components/patient-portal/me/`,
  `apps/web/lib/portal/edits.ts` (+ tests: what a patient may change, the allergy-removal
  request).
- Edits: `apps/web/app/api/portal/me/route.ts` (add PATCH), the Me and My health pages, texts
  `packages/shared/src/patient-portal/texts/health.ts`, `packages/shared/src/patient-portal/texts/me.ts`.

## Checklist

- [ ] Details: phone, e-mail, city, country, occupation editable through `applyPatientDetails`
  with actor patient, via portal; validated like the staff form (country from the shared country
  list); name and date of birth show "Ask the care team to change this", which opens the composer
  with a prefilled message.
- [ ] Allergies and medicines: add (source `patient`), edit text/reaction/dose of any item, stop a
  medicine (`inactive`), through `createListItems`/`updateListItem` with actor patient. Removing
  an allergy posts a message to the care team ("I'm not allergic to <X> any more") instead and
  answers 202; the item stays.
- [ ] Care team told: one in-app notice per patient per 10 minutes of edits
  (`notificationService`, type `patient_update`, text without values), and the chart's "From
  patient" mark.
- [ ] Problems stay read only.
- [ ] Every edit form in all 8 languages; errors in the patient's language.

## Docs (same package; rules: `docs.md`)

- [ ] `apps/docs/content/docs/patients/portal/documents.mdx`: section "Changing your details" (what you can change,
  what goes to the care team, removing an allergy). Shot `portaldocs-04-…` (web-phone).
- [ ] `apps/docs/content/docs/clinicians/portal-patients.mdx`: changes patients make ("From patient", the care team
  notice, link to History in patient-chart). `apps/docs/content/docs/clinicians/patient-chart.mdx`: the "From
  patient" mark (one line). Shot `portalstaff-02-…` (web).

## Done when

- Browser as a seeded portal patient: add an allergy, change a medicine's dose, change the phone
  number, try to remove an allergy; in the staff chart (another browser) the changes show with
  "From patient", History names the patient, the care team got one notice, and the allergy
  removal arrived as a chat message.

## Checks

Web types, web tests, guards, commitlint; browser look of the forms (390 px, light, dark,
English, Arabic).
