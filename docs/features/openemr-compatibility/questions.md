# Questions for Kyle

All open questions live here, answerable in one sitting. Each has a default, and work goes on
with the default until it is answered. When one is answered, the lead moves it to the README's
"Decisions from Kyle" and rewrites what it touches.

Agents: add new questions at the bottom of "Open", numbered on from the last one, with the
phase that needs the answer and the default you used. Numbers are never reused.

## Open

| # | Question | Default being used | Needed by |
|---|---|---|---|
| Q70 | Visits get new tables (one for visits, one for measurements like vitals and labs). The old `visits` table holds one column per lab, so it can't hold codes, units or a blood pressure as one reading. New tables, or reuse the old one? | New tables. | P4-0 |
| Q71 | Each prescription line gets its own row on the server so it can be sent to OpenEMR. Should phones sync those rows too? Both apps already write prescriptions through the server and read the existing list. | Server only. | P4-0 |
| Q72 | A video call makes a visit. When should it appear? | When the call starts (planned); it finishes or is cancelled when the call ends. Only finished visits are sent. | P4-A |
| Q73 | A clinician enters vitals without choosing a visit. Where do they go? | Into the patient's open visit that day, else a new in-person visit. | P4-A |
| Q74 | Which units should the vitals form use? | Metric first (°C, kg, cm), with a switch per field; stored as entered. | P4-D |
| Q75 | Patients have a typed BMI field today. With height and weight as vitals, BMI can be worked out. What happens to the typed field? | Keep it; show the worked-out BMI beside it. | P4-D |
| Q76 | OpenEMR refuses lab results as records over its API. How should they go? | One text document per visit listing its labs, tied to the visit. | P4-C |
| Q77 | Notes go to OpenEMR as documents tied to the visit. Should SOAP notes also go as OpenEMR SOAP forms? That needs a new permission, so every connection would sign in again, and the note would show twice. | No, documents only. | P4-C |
| Q78 | OpenEMR prescriptions on import or pull: a Firstline prescription needs a prescribing doctor and pharmacy details. What should they become? | Medicine list rows, as today. | P4-B |
| Q79 | On import or pull, which OpenEMR documents become Firstline notes? | Clinical notes and plain-text documents become finished notes; PDFs and images are counted, not imported. | P4-B |
| Q80 | What should the phone do with visits? | Show visits, vitals and labs; add vitals offline; no lab entry. | P4-E |
| Q81 | Notes sent in Phase 3 are in OpenEMR but not tied to a visit, and OpenEMR can't move a document. Upload a second, tied copy? | No, leave them. | P4-C |
| Q82 | A clinician removes a vital that was already sent to OpenEMR. If OpenEMR has no way to mark it removed, what then? | Report it as "can't be removed in OpenEMR" on the send results. | P4-C |
| Q83 | Video calls aren't in backups, so a restored visit loses its link to the call (the visit itself stays). Accept, or add calls to backups? | Accept; adding calls to backups is separate work. | P4-0 |
| Q84 | The old visits table has a column for uploaded lab report files. It has no rows anywhere we can see. Carry it over? | No; photos stay in the patient's media. | P4-0 |
| Q85 | The privacy page row "What leaves your server" needs visits, vitals, lab results and prescriptions added. I draft the wording in questions.md and the page waits for your approval. | Draft it; page unchanged until approved. | P4-H |
| Q86 | OpenEMR makes the person who signed in for sending the visit's provider. Firstline's clinician name can travel as text in the visit reason. OK? | Yes; the Firstline name travels as text. | P4-C |
| Q87 | Drop the old `visits` table in the Phase 4 migration, after copying any rows? | Yes. | P4-0 |
| Q88 | Visits and measurements sync to phones. Put them in the existing lists bucket (phones download it again once) or a new one? | The existing lists bucket; there is no real data yet. | P4-0 |
| Q89 | On the phone, Admin → Patient Intake and Admin → Clear Test Data call server routes that never existed, so they fail on every server (found on the older-bugs branch off main). The web has working versions under other routes. Point the phone at the web's routes, or hide the two sections on the phone? | Point them at the web's routes. | Older bugs branch |
| Q90 | The web create-patient form has no gender field, so a patient made there can't be sent to OpenEMR until someone sets gender on the chart ("Not ready: No gender"). Add a gender field to the form? | Add it as optional, with "Prefer not to say". | Phase 3 follow-up |
| Q91 | When the certificate you chose to trust (Q35) expires, should Firstline refuse to connect until an admin checks and trusts the new one, or keep connecting and only warn? The status already warns 14 days before. | Refuse until it is trusted again. | Phase 3 follow-up |
| Q92 | On the web, many "dark" styles follow the computer's theme instead of the theme picked in Firstline, so with Firstline dark and the computer light some text becomes unreadable (found on the older-bugs branch). Make every dark style follow the Firstline theme? Screens look different only when the two themes differ. | Yes, follow the Firstline theme. | Older bugs branch |
| Q93 | The phone now carries 3,922 common ICD-10 codes for offline search (38 KB): codes seen at least 20 times in two US public health surveys, plus about 100 hand-picked conditions common in humanitarian settings (cholera, malaria, measles, malnutrition, burns …). Online, it searches the full 74,879. Keep this, take more (about 6,000 codes, 55 KB), or have a clinician review the hand-picked list first? | Keep 3,922 as is. | Phase 5 follow-up |
| Q94 | When an imported or pulled file has vitals that don't point at a visit, should Firstline keep them without a visit, or make one visit per day to hold them? | Keep them without a visit; the import report counts them. | P4-B |
| Q95 | A clinician removes a visit by mistake (its vitals go with it). Should it be possible to bring it back? | No; add it again. Removed rows stay on the server for the record. | P4-A |
| Q96 | Vitals saved without picking a visit go into an automatic visit for that day, so later vitals the same day join it. Should that visit ever close by itself? | No; it stays open and clinicians can finish it. | P4-A |
| Q97 | Phase 4 bundles a small LOINC list (vitals and common labs) and NLM's RxNorm prescribable list. LOINC's licence requires its notice, word for word, on the page Firstline is downloaded from (the repo README) and in the app's licence or terms page; NLM asks for a similar statement. The exact texts are in questions.md under "Wording waiting for approval". Add them there, as written? | Not applied until you approve. | Before merging openemr to main |
| Q98 | Lab results go to OpenEMR as one text document per visit. Put it in OpenEMR's "Lab Report" document folder, or with the other Firstline documents under "Medical Record"? | Medical Record, with the other Firstline documents. | P4-C |
| Q99 | OpenEMR drops a prescription's diagnosis, date and prescriber when it is sent. Add "for <diagnosis>" to the dosage text so the reason isn't lost? | No; the dosage text stays as written. | P4-C |
| Q100 | On the web chart, anyone who can open a patient's chart can add, edit and remove visits, vitals and labs, the same as the medical history lists. Limit that to Doctor and Triage accounts? | No; same as the lists. | P4-D |

## Answered

Kyle's answers on 2026-12-13 (fourth round):

From the survey page.

- **Q19** (Where reported medicines go in OpenEMR): Kyle, 2026-12-13: Send them through OpenEMR's own medication list.
- **Q20** ("Prefer not to say" as gender): Kyle, 2026-12-13: Send it as "other".
- **Q21** (Birth dates with only a year or month): Kyle, 2026-12-13: Leave the date empty, with a warning.
- **Q24** ("No known allergies" when a real allergy is added): Kyle, 2026-12-13: Server retires it; the chart asks the clinician to remove it first.
- **Q25** (Stopping a medicine on an old phone build): Kyle, 2026-12-13: OK: stopping a medicine needs the web until Phase 5.
- **Q26** (One chart section for the five lists, or five?): Kyle, 2026-12-13: One section.
- **Q27** (Record number in anonymous exports): Kyle, 2026-12-13: Leave it out.
- **Q29** (Newer ICD-10-CM editions on deploy): Kyle, 2026-12-13: Add-only on deploy; titles change only by hand.
- **Q30** (Order of ICD-10 search results): Kyle, 2026-12-13: Keep: shortest matching titles first.
- **Q31** (Warning for large imports): Kyle, 2026-12-13: 1,000, plus a stronger line at 5,000.
- **Q32** (What an undone import leaves behind): Kyle, 2026-12-13: Keep the job, log rows and notice as history.
- **Q33** (The "planned" column on the docs' "What moves" page): Kyle, 2026-12-13: Keep it, marked planned.
- **Q34** (A docs home page line for OpenEMR): Kyle, 2026-12-13: Don't add it.
- **Q35** (Self-signed certificates on a private network): Kyle, 2026-12-13: Add a "trust this certificate" option (pin its fingerprint).
- **Q36** (Log rows when the connection screen opens): Kyle, 2026-12-13: Keep logging every visit.
- **Q37** (Imported file patients vs. pulled patients): Kyle, 2026-12-13: Not yet; merging the duplicates works.
- **Q38** (A sent surgery later marked "entered in error"): Kyle, 2026-12-13: Rename it in OpenEMR; never delete.
- **Q39** (Confirming pulls): Kyle, 2026-12-13: Admin confirms each pull; a second waits refused; no notification.
- **Q41** (Where the lists go on the phone): Kyle, 2026-12-13: One block on the Info tab plus one dashboard card, like the web.
- **Q42** (Code search on the phone): Kyle, 2026-12-13: A small offline code list on the phone.
- **Q43** (Removed items on phones): Kyle, 2026-12-13: Don't sync them.
- **Q44** (Phone drafts and the lists): Kyle, 2026-12-13: Keep text in the phone's local draft until publish.
- **Q46** (Empty allergies cell and "None" in the phone CSV): Kyle, 2026-12-13: Also fix old builds and the server bridge.
- **Q48** (The unused old patient screen): Kyle, 2026-12-13: Delete it.
- **Q50** (Old builds downloading list rows they can't show): Kyle, 2026-12-13: OK.
- **Q52** (Setting a removed item back to active): Kyle, 2026-12-13: Keep: it's the only undo.
- **Q56** ("List items" vs. "Medicine orders" wording): Kyle, 2026-12-13: Call them "Medicine orders" in both places.
- **Q57** (Token hint on OpenEMR sign-in): Kyle, 2026-12-13: Fine as is.
- **Q62** (Approval for admins' own sync bucket): Kyle, 2026-12-13: Leave as is: removing an admin also removes their admin row.
- **Q63** (Approval for the staff directory on phones): Kyle, 2026-12-13: Yes, when convenient.
- **Q64** (Logical replication always on in the starter install): Kyle, 2026-12-13: Always on (simpler; one restart).
- **Q65** (The sync image on every self-hosted install): Kyle, 2026-12-13: Pin the upstream image version; build always (Coolify builds every service in the file).
- **Q66** (A self-signed certificate without CA:TRUE): Kyle, 2026-12-13: No: the generic reason.
- **Q67** (Lists in the CSV templates): Kyle, 2026-12-13: Yes, both templates.
- **Q68** (Surgery date and family relation on the create forms): Kyle, 2026-12-13: Yes, on both create forms.
- **Q69** (Largest text size on the phone): Kyle, 2026-12-13: Fix in the Phase 5 follow-up.

Kyle's answers on 2026-12-13 (third round):

- **Q28** (History fields on the web create-patient form?): Kyle, 2026-12-13: settled by the Q53 answer, problems, surgeries and family history go on the web form too.
- **Q58** (The phone dashboard's default Active view hides discharged patients, and its search does too, so a discharged…): Kyle, 2026-12-13: Leave as is: the Active view hides discharged patients, search too.
- **Q59** (The iPhone app docs page is about twice its word target after Phase 5. Split it into a folder (lists and addin…): Kyle, 2026-12-13: Split the iPhone app page into a folder: lists and adding patients; notifications, calls and dictation.
- **Q60** (Merge order for the two branches off this work that touch migrations: `fix-care-team-orders-sync` (off main) a…): Kyle, 2026-12-13: Merge the Q51 fix into main first; then the lead renumbers openemr's migrations on top and reruns the checks.
- **Q61** (The new `medication_orders` sync bucket (Q51 fix) follows `reference_data`: every row in `users` gets it, incl…): Kyle, 2026-12-13: Require an approved account for both patients and orders on phones, now (no real data yet). Built on the Q51 branch.
- **Q17 follow-up**: Kyle, 2026-12-13: put the chief complaint in the Firstline summary too.
- **Older bugs found along the way** (sign-in page in dark mode, phone-created patients' phone
  stored as JSON text, phone CSV country list, quoted CSV cells with line breaks): Kyle,
  2026-12-13: fix them on one small branch off main for him to merge.
- **Send wording in past runs**: Kyle, 2026-12-13: "2 unchanged" when nothing changed, and the
  header counts only ready patients.
- **Names on a reopened send**: Kyle, 2026-12-13: show them, looked up without writing an audit
  row (a small read-only lookup for admins).
- **Orders twice for admins (Q51 fix)**: Kyle, 2026-12-13: drop the duplicate from the admin-only
  bucket.
- **After Phase 5**: Kyle, 2026-12-13: carry on to Phase 4, then 6 and 7.

Kyle's answers on 2026-12-13 (second round):

- **Q17** (OpenEMR has no place for family history, and refuses smoking and drinking over its API. Should each sent patient also ge…): Kyle, 2026-12-13: Yes: one dated "Firstline summary" document per send, with a new dated copy each time its content changed (family history, smoking, drinking and other drugs). Built as P3-H.
- **Q22** (The phone app can't be built for Android from the repo today (an audio library doesn't compile against React Native 0.84…): Kyle, 2026-12-13: Merge the Android build fixes into `openemr` now, so every phase builds and tests on Android.
- **Q23** (The test install has no sync service, so the phone signs in but never shows patients. Add one to the test install?): Kyle, 2026-12-13: Add PowerSync to the test install, so phone checks run against it like the web ones.
- **Q40** (The Anonymous PDF shows initials but still the full date of birth, city, hospital and language (as before this work). Th…): Kyle, 2026-12-13: Trim the Anonymous PDF to the birth year only, with no city or hospital; language stays.
- **Q45** (The app has no way to require a minimum version. Build one now (an optional `minAppVersion` from `/api/org/profile` and…): Kyle, 2026-12-13: No minimum-version gate. Kyle decides 5b from evidence: no old-app writes for 30 days, plus the app versions phones report.
- **Q47** (Deploying the new sync rules makes every phone download all data again (the production PowerSync deploy stops the old ru…): Kyle, 2026-12-13: No real data yet, so now is the time to change the sync rules and get them right.
- **Q49** (A list change the server refuses (400 or 409) is dropped, as for every other table today. Keep it, or keep it on the pho…): Kyle, 2026-12-13: Keep as built: a refused change is dropped and undone on the phone at the next sync.
- **Q51** (The care-team queries in the sync rules (`powersync_views.*`) sync nothing, because views write nothing to the replicati…): Kyle, 2026-12-13: Fix it now on its own branch off main, checked on the simulator, for Kyle to merge separately.
- **Q53** (The phone's create-patient form now takes all five lists (problems, surgeries, family history, allergies, medicines) as…): Kyle, 2026-12-13: Keep all five lists on the phone, and add problems, surgeries and family history to the web create-patient form as well.
- **Q54** (Should the connection accept a certificate from the organization's own certificate authority? Today Firstline trusts onl…): Kyle, 2026-12-13: A toggle in the admin dashboard: the connection can trust the organization's own certificate authority. Built in P3-H.
- **Q55** (A pull has no mission choice: pulled patients get no mission. Add a choice like the file import?): Kyle, 2026-12-13: Add a mission choice to the pull, like the file import. Built in P3-H.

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

Kyle, 2026-12-13: all three drafts below are approved as written (English first, template
version bumped to 2026-12b). Applied on `openemr`. The other 7 languages still have the old
wording: they need translating (by a person who can check them).

Drafts of legal or privacy wording go here (Phase 3 adds the "What leaves your server" row and a
privacy policy sentence). Nothing here is applied until Kyle says so.

- **Patient privacy text** (`packages/shared/src/legal-content/templates/patient.ts`), optional,
  found in Phase 1 (P1-E): it names "symptoms, medicines, allergies, notes" but not past problems,
  past operations or family history, which Firstline already collected before Phase 1. Proposed:
  "Your health information: your symptoms, health problems and past operations, family health
  history, medicines, allergies, notes from your care team, and photos or voice messages you
  send." Default: no change. Phase 1 itself changes nothing that is collected (the record number
  is assigned by the server, not collected).
- **"What leaves your server" row** (`apps/docs/content/docs/leadership/data-and-privacy.mdx`),
  Phase 3 (P3-F). Proposed new last row of the table (same columns: Goes to | What | When):

  ```md
  | **Your own OpenEMR server** | Patients an admin chooses to send: their details, problems, allergies, medicines, medicine orders, surgeries and finished notes, including call transcripts and the names of the staff who wrote the notes | Only when an admin sends patients, if you [connect an OpenEMR server](/openemr/connect/) |
  ```

  Pulling sends no patient data out (Firstline only asks OpenEMR for its records), so it needs no
  row. Default: add the row as written.
- **Patient privacy notice sentence** (`packages/shared/src/legal-content/templates/patient.ts`,
  English `privacy`, end of "Who can see it"), Phase 3 (P3-F). Proposed: "{{org.name}} may also
  copy your information into another medical records system that {{org.name}} runs, such as
  OpenEMR." It keeps `{{org.name}}` standing alone. Applying it means bumping
  `LEGAL_TEMPLATE_VERSION` and translating it into the other 7 languages (unchecked, as the rest).
  Default: add it, English first. The staff policy's "Sharing" sentence ("people at {{org.name}}
  who need it") already covers note authors' names reaching the organization's own OpenEMR; no
  change proposed there.

**Waiting (P4-F, 2026-12-13): code list notices.** LOINC's licence (section 10) requires its notice
word for word on the page the software is downloaded from and in the app's licence or terms page;
NLM asks for its statement wherever RxNorm data is used. Today both sit only in
`apps/web/data/codes/README.md` and the bundle headers. Proposed: a section in the root README and
in the app's licence/terms page headed "Code lists: ICD-10-CM (CDC/NCHS), LOINC (Regenstrief),
RxNorm (NLM)" with, word for word:

> This material contains content from LOINC (http://loinc.org). LOINC is copyright © Regenstrief
> Institute, Inc. and the Logical Observation Identifiers Names and Codes (LOINC) Committee and is
> available at no cost under the license at http://loinc.org/license. LOINC® is a registered
> United States trademark of Regenstrief Institute, Inc.

> This product uses publicly available data courtesy of the U.S. National Library of Medicine
> (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not
> responsible for the product and does not endorse or recommend this or any other product.


## Blocked edits

Edits an agent wasn't allowed to make (for example a `CLAUDE.md`), with the exact text.

- **`AGENTS.md`, `apps/mobile/src/components/patient-chart/CLAUDE.md`,
  `apps/mobile/src/services/powersync/CLAUDE.md`** (Q51 fix, branch `fix-care-team-orders-sync`
  off main). The guides recommend Postgres views for sync rules; views never replicate, so the
  proposal says to sync from tables. The exact text is commit 8a9d23a on that branch (reverted
  in 5df18e8 so the branch leaves the guides unchanged): `git show 8a9d23a -- AGENTS.md
  apps/mobile/src/components/patient-chart/CLAUDE.md apps/mobile/src/services/powersync/CLAUDE.md`. Also (Q61 follow-up, commit 347f39e): in `apps/mobile/src/services/powersync/CLAUDE.md` the bucket
  table should say `reference_data` and `medication_orders` go to approved users
  (`users.authorized = true`), the `global` row should no longer list med and rx orders, and
  `user_care_team` and `medication_orders` get rows. Q63 (d9c3253): the same file's `staff_directory` row (line 39) should read "Approved users
  (`authorized = true`)" instead of "Every authenticated user".
- **`apps/mobile/src/services/powersync/CLAUDE.md`** (Phase 5, P5-A and P5-F). "**Synced tables**
  (27)" → "(30)", adding `telegram_link_codes`, `video_call_sessions`, `patient_list_items`, with:
  "`patient_list_items` is in its own `clinical_lists` bucket (same audience as `reference_data`);
  removed rows (`entered_in_error`) are left out of the sync." After the special write handlers:
  "Every synced table has an entry in `uploadRoutes.ts` (`route`, `special`, or `serverWrittenOnly`
  with a reason); a guard test fails when a schema table has none. A handler throws
  `UploadRetryError` for 401, a 404 while the patient is still uploading, 5xx and network errors:
  the whole batch stays queued and is sent again, so every upload route must be safe to call
  twice. 400/409 are logged without item text and dropped (Q49); the next sync undoes the local
  change. `patient_list_items` uploads after `patients` in a batch." In "Adding a New Synced
  Table", a new step: "Add an entry in `services/powersync/uploadRoutes.ts` (the guard test fails
  otherwise). Put a new table in a new bucket, not `reference_data`: changing a bucket makes every
  phone download everything again."
- **`apps/mobile/src/components/patient-chart/CLAUDE.md`** (Phase 5, P5-F). Data line: "ALL reads
  from PowerSync (offline-first). Most writes go through the API and sync back; clinical lists and
  care team writes are local PowerSync writes, uploaded by the connector." Add `PATIENT_LIST_ITEMS`
  to the tables used. Patient Info row: "Demographics and social history form, PATCH
  `/patient/{id}` on save (online); hosts the clinical lists." New row: `| Clinical lists |
  clinical-lists/ | History, Allergies & Medicines on the Info tab and a dashboard card; rows from
  local patient_list_items via usePatientListItems; writes are local PowerSync writes checked with
  the shared validators; remove = entered_in_error, never DELETE; codes shown read-only |`
- **`apps/web/components/patient-chart/CLAUDE.md`** (Phase 1, P1-B). Add a row to the Sections
  table: `| Clinical lists | clinical-lists/ | Problems, surgeries, family history, allergies,
  medicines; rows via /api/patient/{id}/list-items; ClinicalListsContext shared with notes and
  export |`, and add `/api/patient/{id}/list-items` (GET, POST) and
  `/api/patient/{id}/list-items/{itemId}` (PATCH, DELETE) to Key API Routes.

- `apps/web/components/patient-chart/CLAUDE.md` (P4-D, 2026-12-13): add to the Sections table
  `| Visits | visits/ | VisitsContext (one load per chart), list + open visit, vitals/labs forms
  (unit per field, BP one reading, BMI), latest-vitals card, note picker/tag, call link, PDF part |`
  and to Key API Routes: `GET/POST /api/patient/{id}/encounters`, `PATCH .../encounters/{encId}`,
  `GET/POST .../observations`, `PATCH/DELETE .../observations/{obsId}`.
