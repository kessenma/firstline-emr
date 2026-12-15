# Testing checklist

One place for everything Kyle checks at the end. Agents append in each phase's write-up; nothing
here is removed.

Each phase adds three parts:

1. **Checked automatically**: command, pass counts, date.
2. **For a person**: `- [ ]` items only a human can check (a real phone, a real OpenEMR, wording
   in a language the agent can't read, how a screen feels).
3. **Found along the way (not fixed)**: things outside the phase's scope.

## Environments

| What | Why | How |
|---|---|---|
| Scratch Postgres + web dev server | Every phase | Local, on spare ports; never the shared dev database |
| Test OpenEMR 8.6.0 | Phases 0, 2, 3, 4, 6 | `scripts/openemr-test/` (Docker, this Mac). Made-up patients only |
| Second FHIR checker | Phases 0, 2, 7 | `scripts/fhir-validate/` |
| The test install on Kyle's test server | Every phase check | `agents.md` → Where to test; runbook from P0-F |
| iOS simulator and the plugged-in Pixel | Phases 1, 4, 5 (and the old `main` build against the new server in Phase 1) | See the mobile guides |
| TestFlight build | Phase 5 release | Kyle |
| A real organization's OpenEMR | Before telling anyone it works | Only with their say-so; not part of any automatic run |

## How to rerun everything

```
scripts/openemr-test/up.sh
bun scripts/openemr-test/e2e/phase-1.ts     # and phase-2.ts, phase-3.ts, …
scripts/openemr-test/down.sh
```

Details: `scripts/openemr-test/README.md` (local stack, test install, OpenEMR on the test server)
and `scripts/fhir-validate/README.md`.

## Phase 0

### Checked automatically · 2026-12-13

- Baseline before any change (`origin/main` 72f3303): web types 1 error (old
  `scripts/migrate-license-keys.ts`); web tests 119 pass / 0 fail (with the local sharp darwin
  binaries; 110/1 without); shared 42/0; mobile types 0; mobile jest 207 pass / 4 fail (App,
  SharedComponents, AdminContext, adminApi: old mocks); docs code-refs 109 refs ok.
- After Phase 0 (`openemr` 0bfaa2f): web types 1 (same); web tests 191 pass / 0 fail; shared 42/0;
  mobile types 0; code-refs 109 ok; `db:check`, `db:baseline:check` ok; commitlint ok.
- Test OpenEMR 8.6.0 (`up.sh && register-clients.ts && seed.ts && verify.ts`): from reset 18/18
  checks answered, 0 not as expected; second run without reset the same (clients reused, seed
  skipped 10). V8 on 7.0.0 (`v8-old-image.sh`) exit 0. Results: `fhir-mapping.md` → V1–V18.
- The same on the test server over HTTPS (`remote-up.sh`, `remote-run.sh`): `/fhir/metadata`
  200 with a valid certificate, 35 resources; verify 18/18 twice; stopped and removed after.
- Test install t2 deployed at 5c05340 (`SOURCE_COMMIT` matched), seeded (16 patients, 10 staff);
  sign-in page loads; web sign-in as the demo admin works; iOS simulator signed in (1.0.133).
- Pixel 9a against t2 (APK from `openemr-android-build`, unlocked with `hermes-android`): server
  address accepted, organization confirmed, signed in as the demo admin ("Welcome back, Amira!",
  Triage + Administrator); 0 patients, as t2 had no sync service then (Q23; since 2026-12-13 it runs one, see Phase 5). On Google's "save
  password" prompt the agent tapped "Never", which puts the app on the never-save list of the
  phone's Google Password Manager (later runs press Back instead). App uninstalled after; package list identical (361); screen timeout back to
  30 s, stay-on 0, phone relocked.
  Later Phase 0 merges changed only scripts and docs.

### Second FHIR checker (P0-D) · 2026-12-13

- `scripts/fhir-validate/validate.sh` (HL7 validator_cli 7.0.10 in eclipse-temurin:21-jre,
  `-version 4.0.1`, `-tx n/a`, example.org URLs allowed) on P0-C's six fixture outputs
  (`bun lib/fhir/scripts/dump-fixtures.ts <dir>`): Patient, Patient-empty, Organization,
  Location, Practitioner, Bundle → 0 errors, 14 warnings, exit 0. Cold cache 23 s; rerun
  6 s offline (`--network none`).
- Warnings: 10 × dom-6 (no narrative `text`; best practice) and 4 × BCP-47 language code not
  checked (terminology off). With `--tx` (tx.fhir.org): 0 errors, 7 warnings (dom-6 only).
- Against US Core 8.0.0 `us-core-patient`: Patient passes; Patient-empty lacks `identifier`
  and `name` (expected; the readiness check O3 blocks sending such a patient).
- OpenEMR 8.6.0 export, for comparison: with `-ig hl7.fhir.us.core#8.0.0` the Condition line
  is clean; every Patient line has `us-core-sex` valueCoding.system "DataAbsentReason" (not an
  absolute URI). Without the IG every US Core extension is "unknown" (90 errors on 30 lines).

### For a person

- [ ] Look over the docs page `/openemr/` at phone width (checked at 1280 px only).

### Found along the way (not fixed)

- The web date picker (`components/form/DatePickerFormField.tsx`) takes local `startOfDay` and
  sends `toISOString().split("T")[0]`; east of UTC that stores the day before. Export can't
  correct it.
- Android builds from `main` fail (Q22); fixes are on `openemr-android-build`.
- Firstline FHIR output has no narrative `text` (dom-6 warning). Optional; Phase 2 decides.
- Import must tolerate OpenEMR's non-URI `Coding.system` in `us-core-sex`.
- OpenEMR's allergy list via its own API showed "Penicillin ()": the reaction may not be stored.

## Phase 1

### Checked automatically · 2026-12-13 (`openemr` 2ca41c2)

- Web types 1 error (old, same as baseline); web tests 295 pass / 10 skip / 0 fail (the skips are
  ICD-10 search tests that need `CODES_TEST_DATABASE_URL`; they ran on a scratch DB: 8/8);
  shared 68/0; mobile types 0; docs code-refs 111 refs ok; docs build ok; commitlint ok.
- `scripts/openemr-test/e2e/phase-1.ts` on a fresh scratch stack (baseline → code lists → seed):
  17 passed, 0 failed, twice in a row.
- Migration from `main`: a DB built with `main`'s code and seed plus four awkward patients (20
  patients, 120 old fields): every old field equals the summary of the rows the migration made,
  0 mismatches; record numbers 1–20 in creation order, next 21. Script:
  `~/.hermes/cache/scratch/oe/p1-migrate-test.sh <worktree>` (not in the repo).
- Fresh DB from baseline + seed: 16 patients numbered; rows per kind problem 3 (2 coded),
  surgery 3, family 2, allergy 15 (12 "no known allergies"), medicine 4 + 2 previous.
- ICD-10-CM FY2027: 74,879 codes load in about 1 s on deploy; search median 0.6–5 ms per query.
- Backup and restore (P1-D): a new backup restored into a fresh DB gives the same rows (19/19
  patients, 33 rows, every column) and record numbers; an old-style backup gives rows from text
  by the same rule as the migration; server-only exchange tables round-trip (Phase 2 contract).
- Test install t2 at 2ca41c2 (`SOURCE_COMMIT` matched), wiped and seeded; the deploy loaded the
  code list by itself. Browser pass (light and dark, both demo admins): chart lists, record
  number, ICD-10 search ("diab", "E119"), add / edit / resolve / reactivate / remove, medicines
  stop, "no known allergies", patient info without the old fields, note → problem list, full and
  anonymous PDF, create-patient with lists, intake lists (English, Arabic), CSV split on ";",
  401 without a session on code search and list routes. Two bugs found there were fixed
  (2ca41c2) and re-checked on t2 through the API (409; end date cleared).
- Old phone app (P1-F, `apps/mobile` unchanged from `main`) against the new server on a local
  stack with its own PowerSync, iOS simulator and Pixel 9a: history shows as summary text; a line
  added on the phone becomes a `legacy_app` row; a deleted line or a cleared field comes back
  after sync and nothing is lost on web; removing on web reaches the phone; a patient created on
  the phone gets one row per allergy and medicine; gender Other / Prefer not to say shows without
  a crash; `mrn` syncs without errors; ICD-10 codes on a web note are kept when the note is edited
  on the phone (the old app doesn't show codes). All pass on both. (Pixel used a copy of the APK
  with only cleartext allowed, to reach `http://localhost`.) Pixel signed in on t2 at the new
  build with the unmodified APK.

### For a person

- [ ] Check the new intake-form strings (P1-C wrote them; not machine-checked):

  | Key | English | Arabic | Farsi | Pashto | Turkish | Urdu | Spanish | French |
  |---|---|---|---|---|---|---|---|---|
  | currentMedications.itemPlaceholder | Medicine name | اسم الدواء | نام دارو | د درمل نوم | İlaç adı | دوائی کا نام | Nombre del medicamento | Nom du médicament |
  | currentMedications.addAnother | Add another medicine | إضافة دواء آخر | افزودن داروی دیگر | بل درمل اضافه کړئ | Başka bir ilaç ekle | ایک اور دوائی شامل کریں | Añadir otro medicamento | Ajouter un autre médicament |
  | allergies.itemPlaceholder | What are you allergic to? | ما الذي لديك حساسية منه؟ | به چه چیزی آلرژی دارید؟ | تاسو له څه شي سره الرجي لرئ؟ | Neye alerjiniz var? | آپ کو کس چیز سے الرجی ہے؟ | ¿A qué es alérgico? | À quoi êtes-vous allergique ? |
  | allergies.addAnother | Add another allergy | إضافة حساسية أخرى | افزودن آلرژی دیگر | بله الرجي اضافه کړئ | Başka bir alerji ekle | ایک اور الرجی شامل کریں | Añadir otra alergia | Ajouter une autre allergie |
  | removeEntry | Remove | إزالة | حذف | لرې کول | Kaldır | ہٹائیں | Quitar | Retirer |

- [ ] Look at the chart's "History, Allergies & Medicines" section and say whether one section
      (or five) feels right (Q26).
- [ ] Print a chart to PDF from a real browser print dialog (agents rendered the print view).
- [ ] Try the old phone app against t2 now that a sync service runs there (Q23, 2026-12-13).

### Found along the way (not fixed)

- Server backups made with `main`'s code leave out every column whose database and code names
  differ (names, medicines, dates); fixed on this branch (P1-D), but backups already taken that
  way can't bring those back.
- Backup column maps miss required columns of `med_orders` and `admin_notifications`, so those
  rows fail to restore; a few other columns aren't mapped (rx orders' timestamps and QR fields,
  thread messages, notification category).
- PDF export: the "Notes" part was empty (it read `patient.notes`). Fixed 2026-12-13
  (openemr-pdf-fixes, 85b390d): finished notes print, newest first; drafts left out.
- CSV upload: "Try Again" re-uploads rows that already succeeded; the preview has no medicines
  column.
- The intake form lays out left to right in Arabic, Farsi, Pashto and Urdu.
- Patient info edit shows date of birth and country empty though set; date of birth shows a day
  early (see the date picker note in Phase 0).
- Dark theme: the red "Remove" links and the date-picker icon are low contrast.
- The chart has a "Medicines" list and the older "Medications" (orders) section side by side.
- The dashboard asks for `/api/missions` 17 times on load.

## Phase 2

### Checked automatically · 2026-12-13

- `scripts/openemr-test/e2e/phase-2.ts` on a fresh scratch stack (baseline → code lists → seed,
  object storage): 11 passed, 0 failed, twice in a row (P2-E); HL7 validator 95 files, 0 errors.
  Import of the 8.6.0 fixture: one summary notification, none per patient. `phase-1.ts` on the
  same stack: 17/17.
- Docs (P2-F): code-refs 113 references in 27 pages resolve; shots 80/108; build exit 0; internal
  links in `out/` 0 problems; browser pass of 7 changed pages, light and dark.

### Phase check · 2026-12-13 (`openemr` e7b074a, test install)

- `phase-2.ts` 11/11 twice in a row on the lead's scratch stack after every merge (last on
  5840ae7: validator 95 files, 0 errors; a re-import that adds nothing sends no notification).
  `phase-1.ts` 17/17. Web types 1 (old error); web tests 436 pass / 30 skip / 0 fail; shared 68/0;
  docs code-refs 113 resolve, build exit 0.
- The validator now loads US Core 6.1.0 as well as IPS: offline runs failed to resolve the chief
  complaint category without it (16 errors), the first, online run didn't.
- Only `app/api/admin/data-exchange/**` and `app/api/patient/[id]/export/fhir` reach the export,
  import and job code (grep).
- Test install: deployed three times (12cc979, 7b9e65c, e7b074a), each PASS, harness session ended
  each time. Browser pass, light and dark, as an admin, a non-admin and signed out:
  export all (11 types, Patient 16 lines = shown), import of the 8.6.0 fixture zip (9 new,
  1 merged, 2 skipped as sent from Firstline), re-import (nothing new), undo (back to 16
  patients), gzipped NDJSON accepted, a text file refused, chart FHIR export (Bundle, no Telegram
  content), Data Exchange APIs 403 for a non-admin and 401 signed out, 0 console errors on the
  exchange pages. Recheck after fixes: report stays after a reload, duplicates labelled
  "Patient 3 in the file: O. K., born 1990", mission shown, outcome wording per status, no
  notification for a no-op re-import, PDF Full/Anonymous alternated 13 times with every capture in
  the asked mode.
- Signed-out page requests redirect to sign-in on the test install (307), signed-in pages load,
  a non-admin is sent away from `/admin`.
- The phone app is unchanged in Phase 2 (no simulator or Pixel pass due).

### For a person

- Read the import and export docs pages (`/openemr/import/`, `/openemr/export/`) once for tone.
- Questions Q31–Q34 (`questions.md`).

### Import size · 2026-12-13

Made-up patients from `scripts/openemr-test/size/gen-patients.ts` (2 problems, ~1.3 allergies,
2 medicines, 0.5 surgeries, 0.5 family history each), imported through the job routes with
`size/measure-import.ts` on a fresh seeded scratch DB each. Mac mini (Apple silicon, 24 GB,
12 cores); Postgres 17 local; `next dev` (development mode), Bun 1.4.5.

| | 1,000 patients | 5,000 patients |
|---|---|---|
| File (zip / NDJSON) | 117 KB / 2.9 MB | 574 KB / 14.4 MB |
| List items / links written | 6,296 / 8,296 | 31,564 / 41,564 |
| Plan (preview) | 0.5 s, 1 step | 1.0 s, 1 step |
| Apply | 7.8 s, 1 step | 78.6 s, 10 steps |
| `patients` growth | 1.24 MB | 4.96 MB |
| `patient_list_items` growth | 1.61 MB | 7.63 MB |
| `external_identifiers` growth | 13.4 MB | 52.4 MB |
| `pg_database_size` growth | 16.6 MB | 65.4 MB |
| Phone: new `patients` rows, JSON (estimate) | 1.20 MB (69 KB gzip) | 6.03 MB (341 KB gzip) |

- The phone figure is an estimate (all columns of the new rows as JSON; no sync service run).
  `patients` syncs to every phone, and a second time to admins' phones. List items and links
  aren't synced.
- Warning threshold: 1,000 new patients, plus a stronger line from 5,000 ("This takes over a
  minute. Keep this page open."), Kyle Q31, fourth round.

### Found along the way (not fixed)

- Import apply slows with size (128 patients/s at 1,000, 64/s at 5,000) and rewrites link rows
  about 3 times each, so `external_identifiers` takes 80% of the growth (13.4 KB per patient).
- The import report names possible duplicates by position ("Patient 3 in the file"), not by name,
  so the admin opens the chart to compare.
- The data exchange list labels every MedicationRequest "Medicine orders", including medicines the
  patient takes.
- The Anonymous PDF still shows the full date of birth, city, hospital and language (unchanged
  from before; Q40).
- Fixed along the way: chart PDFs printed the date of birth a day early west of UTC (0b26088); a
  PDF could print the previously chosen mode (70a6863).

## Phase 3

### Phase check · 2026-12-13 (`openemr` 4a0b4ad on the test install, fixes in 6e9bfa1)

- `phase-3.ts` 19/19 twice in a row on a local stack against the local OpenEMR 8.6.0, then
  `phase-3.ts`, `phase-1.ts` 17/17 and `phase-2.ts` 11/11 in sequence, twice. Once on the test
  install against an OpenEMR on the test server over HTTPS: 19/19, database checks through an
  SSH tunnel, none skipped. Connect, pull (preview, confirm), send two patients with notes, a
  call transcript, a surgery and a medicine order, send again (nothing new, no second note),
  pull again (sent records matched, notes skipped), an edit in OpenEMR (kept, "changed in
  OpenEMR"), a refused patient, a revoked sign-in ("Sign in to OpenEMR again").
- Without `FHIR_CONNECTION_KEY` the app starts; the 8 connection routes answer 503 naming the
  setting; other admin sections work. Three refused addresses (cloud metadata, a private
  address without the tick, `http://`) each answer 400 with a reason. No made-up patient name in
  the Phase 3 routes' log lines (failing send included).
- Web types 1 (old error); web tests 566 pass / 42 skip / 0 fail; DB suites each on a seeded
  scratch DB: import 571/0, jobs 573/0, send 571/0, pull 565/0, codes 572/0. Docs: code-refs 116
  resolve, build exit 0, 6,125 internal links 0 broken.
- Browser pass on the test install, light and dark, as an admin, a non-admin and signed out,
  against OpenEMR 8.6.0 on the test server: refused addresses, the three steps (version shown,
  clients start disabled, public key and menu path, test pull fails until enabled, OpenEMR
  consent for three months with offline access, test send), status panel, pull preview →
  import → undo (last pull back to Never), second pull adds nothing, readiness reasons, send
  confirm naming the server, results, send again (all Unchanged), the records and two note
  documents in OpenEMR with no second copy, pull after send ("Sent from Firstline earlier"),
  past runs, disconnect. Non-admin: no Data Exchange, 11 APIs 403. Signed out: 401 and a
  redirect to sign-in. 0 console errors over 23 steps.
- Fixed after the pass (6e9bfa1, unit tests; not yet seen in a browser): a second pull said "The
  file had no records Firstline reads" and offered Undo; now "Nothing changed in OpenEMR since
  the last pull" and no Undo. "What isn't sent" now lists the chief complaint. One pull sign-in
  message named the menu "Administration"; now "Admin". A failed patient create no longer
  returns the database error.
- The phone app is unchanged in Phase 3.
- Q17 screenshots: `scripts/openemr-test/screenshots/p3-documents.png`, `p3-arabic-note.png`,
  `p3-transcript.png`, `p3-t2-chart.png`, `p3-t2-documents.png`.

### For a person

- Q17 (a "Firstline summary" document per sent patient): look at the screenshots above.
- Approve or change the privacy wording drafts (`questions.md` → Wording waiting for approval).
- Read the connect and send docs pages once for tone.

### Found along the way (not fixed)

- Reopening a send from past runs shows "Patient 1, 2, 3" instead of names (names come from the
  pick list of the session that sent).
- Past runs says "2 sent" for a send where everything was unchanged, and a send's header counts
  patients that weren't ready ("3 of 3 patients", 1 not ready).
- The sign-in page is hard to read in dark mode (older, not Phase 3).
- Outcomes not seen in a browser (covered by `phase-3.ts`): Updated, "Changed in OpenEMR, kept",
  Refused by OpenEMR, Failed, a revoked sign-in; not tried: sending a whole mission, the
  private-network tick, saving the document category.
- Intake form (Q74, openemr-p4-units): the five new "height and weight" strings in the 7
  non-English languages are machine translations; a person needs to check them.

## Phase 4

### Checked automatically · 2026-12-14

- P4-G: `phase-4.ts` 21/22 ×4 locally against OpenEMR 8.6.0 (the failure was the SpO2 duplicate on
  pull, fixed below), then phase-1 20/20, phase-2 11/11, phase-3 24/24, phase-5 13/13.
  `phase-4-test-install.sh` on t2 21/22 (same failure; no LiveKit on t2, so the video visit is made
  through the visit route). Web types 1 (old), web tests 821/0.
- P4-G simulator against t2: visits and vitals show; phone vitals reach web; a web vital shows on
  the phone within about 10 s; light and dark. Old build (no visit tables) runs: charts, lists,
  prescriptions, adding a problem.
- P4-G t2 bucket for a doctor: `clinical_lists` has 4 visits / 2.1 KB, 17 observations / 11.5 KB,
  29 list items / 15.7 KB.
- `openemr-p4-spo2`: `phase-4.ts` 22/22 twice in a row (was 21/22: a pull re-added a sent SpO2);
  phase-1 20/20, phase-2 11/11, phase-3 24/24, phase-5 13/13 (local OpenEMR 8.6.0, scratch stack).
- `openemr-p4-spo2`: web 850/0/86 skip; DB IMPORT 860/0, SEND 859/0, PULL 852/0, VISITS 867/0;
  mobile types 0, jest 456 pass / 4 old suites.

### Phase check · 2026-12-14 (`openemr` 4c5fda1 on the test install)

- Merge checks green at 4c5fda1: web types 1 (old), web tests, mobile 4 old failing suites, the six
  DB suites 0 fail, `phase-4.ts` twice, then phase-1, 2, 3, 5.
- `phase-4-test-install.sh` on t2 at 4c5fda1: 22/22 in 263 s; t2 reseeded.
- Browser pass on t2, light and dark, 1440 px and 390 px: a doctor on the care team, a nurse, a
  doctor outside the team, an admin and signed out. Checked: a call's visit and its note; vitals in
  °F, ft/in and lb stored as entered and shown in each viewer's units; edit and remove a reading;
  five lab results; a SOAP note tied to its visit; a prescription with three drugs (patient link
  opens at its code gate, pharmacy page lists all three); remove a visit and Undo; the Units
  setting; typed height, weight and BMI on Patient Info; PDF Full and Anonymous (no header buttons,
  Anonymous free of names, phone, record number, city, hospital and staff names); the nurse's
  restore of another person's removal answers 403; new routes answer 401 without a session.
- Sent a patient to the remote test OpenEMR from Data Exchange: patient, problem, allergy, medicine,
  note, summary, 3 visits, 8 vitals, 3 prescriptions and the labs added; 3 removed vitals "not
  sent". Inside OpenEMR the visit shows its vitals, the labs document and the tied SOAP note.
- Organization Profile → Phones → larger list: `/api/org/profile` answers `extended`.
- Simulator pass on t2 (4c5fda1 JS in an earlier build; offline simulated by sending single requests to a
  closed port): units setting, readings in the viewer's units, tap → as entered; entry toggles convert and
  reach t2 as entered; Patient Info typed height and weight; the larger code list finds A59.9
  "trichomon" offline only with Larger list; visit Remove + Undo online and the "queued" message;
  Add vitals Save clear of the tab bar after light→dark and dark→light; phone backup as admin (140
  records, listed as mobile/clinical); light and dark.
- Browser pass of the follow-ups (`openemr-p4-followups-5`), light and dark: the prescription form's
  visit picker (defaults to today's open visit; "No visit" stays untied); Send panel and confirm text;
  PDF note visit line and typed BMI; Anonymous still free of names, phone and record number.
- `openemr-p4-tabbar` on the simulator against t2, light and dark: the chart's bottom bar stays after
  closing Add vitals (X, Cancel, Save) and Add problem with the keyboard up; the undo bar starts at 20
  minutes; the tab bar comes back after leaving the chart or a message thread.
- Q104 HEIC→JPEG (`openemr-followups-6`): `heic.test.ts` 9/0; IMPORT DB 1146/0 (with S3 1151/0) incl. a
  converted and a broken HEIC; PULL DB 1138/0; conversion checked in the web image's base; `next build`
  traces `libheif-js`.
- Q107 reminder (`openemr-followups-6`): `codeListNotices.test.ts` 5/0; route 403 for no session and
  non-admins; admin show false → true → false; browser light, dark and narrow; closing survives a
  reload; a second admin still sees it.

### For a person

- [ ] Phone offline add: vitals added with no network reach web once back online (needs a real
  phone or network control).
- [ ] Other sheets with the keyboard up (surgery, allergy, family history) and sheets on ordinary tab
  screens: the tab bar comes back as before (same code path as the checked ones; not tried).
- [ ] A real iPhone photo (HEIC) from OpenEMR comes over as a JPEG; many in one pull (each takes about
  0.3–1 s to convert).

### For a person (docs package P4-H, 2026-12-14)

- [ ] Code list notices (Q97): added in English to the root README and the staff terms of service
  (built-in text and template). The other 7 languages need translating by a person who can check
  them if the notices are also wanted in the patient documents, which today carry none.
- [ ] Read the "What leaves your server" row on Data and privacy (Q85, published; before/after in
  `questions.md` → Wording waiting for approval).
- [ ] Docs screenshot still owed: `oemrsend-04-visit` (a sent visit with its vitals, note and labs
  document inside it, shot in the test OpenEMR).
- [ ] Edge cases with no repo test (audit, `openemr-p4-followups-5`), each checked by a person:
  - Old `visits` rows at migration 0070: the planner is unit-tested (`lib/visits/legacy.test.ts`);
    the SQL was compared with it once on a scratch DB (log.md, P4-0: 344 fields, 0 mismatches).
    Repeat that check if 0070 changes, and on the test install's database before the merge.
  - Call transcript notes at migration 0070 get their call's visit only when the call is the same
    patient's: the SQL was checked once (P4-0). New transcripts are covered by `visits.db.test.ts`
    and `phase-4.ts`; the migration step itself has no test.
  - An old phone build from `main` against a server whose sync sends visits and observations runs
    normally (Q50): simulator or Pixel, open a chart with visits.
  - A phone backup on a build or database without the visit tables lists them with 0 rows and
    the server accepts it (`useBackupViewModel.ts` has no test; the server side is covered by
    `visits.db.test.ts` → restore of a backup from before Phase 4).

### Found along the way · Phase 4 check

Fixed on `openemr-p4-followups-5` (merged): a web prescription can now be tied to a visit (visit
picker); the Send panel and its confirm dialog name visits, vitals, lab results and prescriptions;
the PDF names each note's visit and shows the typed BMI.

Not fixed:

- OpenEMR 8.6.0's Prescriptions card shows no dose or frequency for a sent prescription, and its
  Filled column shows the time the page was opened (V28). Sending through OpenEMR's own
  prescription API would fill Details, but needs one more scope on the send sign-in (Q109).
- The phone's prescription and note forms have no visit picker (web has both): a prescription or
  note written on the phone is tied to no visit (Q110).
- Removing a single reading has no Undo (only a removed visit does; Q108).
- Fixed on `openemr-p4-tabbar` (merged): closing a sheet left the app's tab bar over the chart's own
  bottom bar; the undo bar could say "21 more minutes" right after a removal.
- Phone Patient Info: the number pad covers the Weight field and the screen doesn't scroll it up.
- Phone Add vitals: switching a field's units back and forth rounds the typed number (170 cm became
  169.9 cm after cm → ft/in → in → ft/in).
- Phone, dark: the Profile "Logout" label is hard to read.
- Older, also on `main` (fixed on `fix-chart-display`, off main): date of birth a day early for
  viewers west of UTC on the chart and the share drawer; prescription share drawer values hard to
  read in light mode; the patient and pharmacy prescription pages show only the first drug's
  diagnosis; SOAP note cards titled "subjective"; drawer button labels run together; low-contrast
  date/time icons and "Remove" text in dark mode.

## Phase 6

### Checked automatically · 2026-12-14 (packages P6-A, P6-B, P6-C)

- P6-A (`openemr-p6-server`): web types 1 (old); web 1256 pass / 105 skip / 0 fail; shared 220/0;
  DB suites SEND, PULL, JOBS and the new AUTOSEND 0 fail (AUTOSEND 14 tests, clean 3 runs in a
  row); phase-4 24/24, phase-3 24/24.
- P6-A live: tick-only run on the local OpenEMR 8.6.0, curl calling the tick route every 15 s;
  quiet 20 s / cap 60 s set on the settings row; unreachable simulated for one dev server by a
  preload. Seen: sent after the quiet period; changed in OpenEMR then here → needs attention,
  OpenEMR's edit kept; expired access token → refreshed and rotated, no pause; unreachable →
  backoff 30/60/120 s, one stuck notice to both admins with `stuck_since` moved back 24 h, drained
  on return; restore → paused, sent after an admin resume. No made-up names in the dev log.
- P6-B (`openemr-p6-ticker`): `go vet` and `go test -race` pass (Go 1.27, and Go 1.23 in Docker);
  12 ticker tests; Docker build. Live against a fake web app with no bot tokens: hint, floor and
  15 s default followed; 500/503 back-off 15 s then 30 s; a 404 waits 300 s and logs once; health
  `ok` → `not_configured` after 404 and off, HTTP 200 `healthy` throughout; web app unreachable →
  `down`, server still healthy. Against a real dev server without the route: one 404 log line.
- P6-C (`openemr-p6-admin`): web 1293 / 98 skip / 0 fail; `admin.db.test.ts` 8/8 twice; every
  route 401 / 403 / 400 / 200, live too (signed out, doctor, bad input, admin) plus 409/404.
  Browser pass light and dark, desktop and phone width, with the tick stub: card states set by
  SQL; the Q112 question both ways, "send existing" sending two made-up patients to the local
  OpenEMR; Send by hand, Retry, Pause/Resume, Off; non-admin sent from `/admin` to `/home`; the
  page ticks only while the ticker is silent (dev log).
- Merge checks at 2825459 (lead): web types 1 (old); web 1306/0; mobile 519 pass / 4 old suites;
  DB suites IMPORT, JOBS, SEND, PULL, CODES, VISITS, AUTOSEND, AUTOSEND_ADMIN 0 fail; phase-4
  24/24 twice, phase-1 20/20, phase-2 11/11, phase-3 24/24, phase-5 13/13.
- P6-E (`openemr-p6-docs`): code-refs 121 references pass; shots 107/137 (6 new, card states from
  a scratch stack with a made-up connection, states set by SQL); docs build 227 pages; 6165
  internal links in `out/`, none dead; send page read in light and dark.

### For a person

- [ ] The real ticker, web app and OpenEMR together (P6-D's `phase-6.ts`), incl. a manual send
  racing automatic sending and the "send existing" run stepped with no page open.
- [ ] The sign-in callback and the certificate check lifting their pauses in a live run (the
  helper they call is covered by the AUTOSEND DB test).
- [ ] A 401 from a wrong `FIRSTLINE_SERVICE_KEY` against the real tick route, and the web's
  `ticker_seen_at` moving with the real ticker.
- [ ] The test install: notifications server ticking with no bot tokens; a redeploy while a
  change waits sends it once.
- [ ] Kyle: the Q120 "What leaves your server" wording, published for his review (questions.md →
  Wording waiting for approval).
