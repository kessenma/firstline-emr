# Phase 1: the patient side

Goal: a patient can use everything they read in German, next to the eight languages of today;
the patient pages are checked right to left; a draft language reaches patients only when
switched on.

Small, and it matters most. It keeps the patient tables as they are (D19): no new system here.

Read first: `workers.md`, `contract.md` → Languages, Draft state. `recon.md` R2 lists the tables.

Needs: Phase 0 A merged (for `uiLanguageOf` and the setting). Does not need B to E.

## A. German on the patient side · `lang-p1-patient-german`

Owns: the 24 patient tables in `recon.md` R2 (all but the message translation route), and
the two language lists.

Must not touch: `packages/shared/src/patient-portal/`, `apps/web/lib/portal/`,
`apps/web/app/api/translate/route.ts`, the Go bot.

Steps:

1. Add `German` to `PATIENT_LANGUAGES` and `LANGUAGE_TAGS` (`de`) in
   `packages/shared/src/org/types.ts`, and to `Languages` and the name tables in
   `packages/shared/src/constants/languages.ts`. German is left to right.
2. Add a German entry to each table. Keep each table's shape. Tone: formal "Sie", short
   sentences (D14). Placeholders as in English.
3. Offer German in the language menus (intake form, the "about" page popover, the prescription
   page) **only** when `PATIENT_DRAFT_LANGUAGES` contains it. Unset: the menus are as today.
4. Patient legal templates: a German draft, saved with "translation checked" off (D15).
5. The second tag list in `apps/web/lib/fhir/patient.ts`: add `de`.
6. Report what the portal's text test will need once both branches meet (do not edit it).

Tests:

- Every table has a German entry with the same placeholders as English.
- With the setting unset, each language menu lists exactly today's languages.
- `toPatientLanguage("German")` is `German`; `uiLanguageOf` maps it to `de`.
- The existing tests of these tables pass unchanged.

Done when:

- [ ] Setting unset: the HTML of the intake form, the prescription page and the video-call page
      equals the base for all eight languages; bot replies made by the web are equal too.
- [ ] Setting on: the three pages show German in a browser. Pictures in `testing.md`.
- [ ] Shared and web tests: same failing names as the base.
- [ ] The German rows appear in `packages/shared/src/i18n/review/de.csv` as `machine`, audience `patient` (after 0B; if
      0B is not merged yet, say so under "Needs from lead").

## B. Patient pages right to left, and the draft gate · `lang-p1-patient-pages`

Second wave. Owns: the patient-facing components under `apps/web/components/telegram-patient/`,
`apps/web/components/rxQrCode/`, the patient video-call view, the patient print view.

Steps:

1. Look at every patient page in Arabic (it exists today) and fix what is wrong in right to
   left: doses, dates and codes in left-to-right elements (`<Clinical>`), typed text with
   `dir="auto"`, icons that point.
2. The 38 strings on the prescription page and the others written straight into components
   (`recon.md` R2, R9): hand-mark them so they join the catalog.
3. Draft note: a patient page in a draft language shows one line, in that language and in
   English, that the text was translated by machine (wording in the glossary).
4. One place decides "may this patient language be offered and sent": a function over the
   setting and `status.json`. Used by the menus and by every sender of patient text.
5. Printed output handed to a patient (the prescription page's print): the same rules; check
   the print preview in Arabic and German.

Done when:

- [ ] Pictures of each patient page in Arabic and German, with a prescription holding a
      decimal dose and an English drug name.
- [ ] A sender asked to write in a draft language that is off writes English, and a test holds it.
- [ ] Nothing changes for the seven languages in use today (Q4).

## C. The Go bot's own texts · later, with Phase 5

The bot (`apps/notifications-server`) holds 18 sentence-like literals of its own, some in
Arabic and English. They move with the other server-made text (Phase 5), because they need
the receiver's language from the web.

## Phase check (lead)

- [ ] A and B merged; checks on the merged tree.
- [ ] A patient with language German walks the intake form to the confirmation, opens a
      prescription link and a video-call link, on the local stack, with the setting on.
- [ ] The same walk in Arabic shows no reordered dose, date or code.
- [ ] `status` shows the patient rows for `de` and `ar`; an export of "patient and safety rows
      only" is ready to send to a reviewer.
