# Questions for Kyle

All open questions live here, answerable in one sitting. Each has a default, and work goes on
with the default until it is answered. When one is answered, the lead moves it to the README's
"Decisions from Kyle" and rewrites what it touches.

Agents: add new questions at the bottom of "Open", numbered on from the last one, with the
phase that needs the answer and the default you used. Numbers are never reused.

## Open

| # | Question | Default being used | Needed by |
|---|---|---|---|
| Q19 | A medicine the patient reports, sent over FHIR, shows in OpenEMR under Prescriptions with a "Filled" date, as if prescribed there (V3). OpenEMR's own medication list shows it as a medicine. Send reported medicines through the medication list (OpenEMR's own API, like notes and surgeries)? | Yes: own medication list (`support.ts` and Phase 3 say so). Medicine-order lines still go over FHIR as orders. | Phase 3 |
| Q20 | "Prefer not to say" as gender: FHIR `other` or `unknown`? (OpenEMR needs a sex to create a patient either way.) | `other`, as `fhir-mapping.md` says; `unknown` is closer in meaning. | Phase 2 |
| Q21 | Birth dates with only a year (or year and month) in an imported file: keep them or leave the date empty? | Leave empty, with a warning that holds no patient text. | Phase 2 |
| Q24 | When a real allergy is added to a patient who has "no known allergies", should that row be marked inactive automatically? (The web chart instead disables "Add allergy" until it's removed; the server retires it when a form or old app adds an allergy.) | Server retires it automatically; the chart asks the clinician to remove it first. | Phase 1 |
| Q25 | Stopping a medicine on an old phone build (moving it from current to previous) is ignored until the app update (add-only rule, D5). OK? | Yes; stopping a medicine needs the web until Phase 5. | Phase 1 |
| Q26 | The five lists sit in one chart section, "History, Allergies & Medicines", open by default. Or five separate sections? | One section. | Phase 1 |
| Q27 | Should the record number be left out of anonymous exports? | Yes, left out. | Phase 1 |
| Q29 | Newer ICD-10-CM editions bundled in a later release add missing codes on deploy but don't change existing titles (that needs `db:load-codes icd10cm` by hand). Track the loaded edition so titles update too? | No, add-only on deploy. | Later |
| Q30 | ICD-10 search lists the shortest matching titles first ("diab" → "Diabetes insipidus" before E11.9). Keep? | Keep. | Later |
| Q31 | Imports of more than 1,000 new patients show a warning (each phone downloads about 1.2 MB more per 1,000 patients). Keep 1,000, and add a stronger line at 5,000 ("takes over a minute; keep this page open")? | 1,000, no second line yet. | Later |
| Q32 | An undone import keeps its job row, its log rows and its one summary notification, as history. OK? | Yes, kept. | Phase 2 |
| Q33 | The docs' "What moves" page has a column for what will be sent to OpenEMR, headed "planned", before sending is built. Keep it? | Keep, marked planned; it becomes real in Phase 3. | Phase 2 |
| Q34 | Docs home page: add one line under the Leadership card pointing to the OpenEMR pages? | Not added; the home page is short on purpose. | Phase 2 |
| Q35 | An OpenEMR on a private network (VPN) often has a self-signed certificate. Connecting refuses it today (only a local test server may skip the check). Add a "trust this certificate" option (pinning its fingerprint)? | No: a real certificate is needed (e.g. from the organization's own certificate authority, or a public name). Since P3-H (Q54) the connection can trust the organization's own CA, pasted in the admin dashboard; a self-signed server certificate that marks itself CA:TRUE works when that exact certificate is pasted. No separate fingerprint pinning. | Phase 3 |
| Q36 | Opening the OpenEMR connection screen writes a log row each time (every route logs, D19), about 30 rows in one browser session. Keep, or log only changes? | Keep. | Phase 3 |
| Q37 | Patients imported from an OpenEMR file and later pulled from the same server don't match automatically (the file doesn't say which server it came from), so they show as possible duplicates. Add a "this file came from our connected OpenEMR" option to file imports? | Not yet; merging the duplicates works. | Later |
| Q38 | A surgery sent to OpenEMR and later marked "entered in error" in Firstline: OpenEMR's surgery list stores no comments. Rename it there to "Removed in Firstline (entered in error): …" and never delete it? | Yes, rename; never delete. | Phase 3 |
| Q39 | Should each pull wait for an admin to confirm (like a file import), and should a second pull be refused while one waits? | Yes to both. No notification when a pull finishes (the admin is on the page). | Phase 3 |
| Q41 | Where do the lists go on the phone? | One "History, Allergies & Medicines" block on the Info tab, replacing "Past History" and "Prescription History"; one summary card in dashboard mode. Same as the web (Q26). The "Meds" tab (orders) keeps its name. | P5-B |
| Q42 | Code search on the phone? The code list is server-only (74,879 ICD-10-CM codes) and the phone has no search route caller. | None in Phase 5: text only; codes added on web are shown and kept. Online-only search could come later. | P5-B |
| Q43 | Should removed (`entered_in_error`) items sync to phones? | No: the sync rule leaves them out, so they disappear from phones and save space. | P5-0 |
| Q44 | Phone drafts: hold list rows, or keep text until publish? | Keep text in the phone's local-only draft table; the phone converts on publish with the shared helpers. The server's `patient_drafts` (web only) is not part of Phase 5 or 5b. | P5-C |
| Q46 | The phone CSV turns an empty allergies cell into an allergy called "Unknown", and its template puts "None" under medicines, which becomes a medicine called "None". | New build: empty cell or "None" makes no row; "No allergies" stays the "no known allergies" row. Old builds and the server bridge unchanged. | P5-C |
| Q48 | Delete the unused old patient screen (`screens/patient-detail/**`, `screens/PatientDetailScreen.tsx`) instead of updating it? | Delete. | P5-D |
| Q50 | Old builds will download list rows they can't show (stored, unused). OK? | Yes. | P5-0 |
| Q52 | Setting a removed list item (entered in error) back to active through the API is allowed today, and the row comes back on phones. Keep that? | Keep: it's the only way to undo a mistaken remove. | Later |
| Q56 | The connection status counts pulled medicines under "list items" while the pull preview calls them "Medicine orders". | Leave; the wording of the data exchange list is already Q34. | Later |
| Q57 | The sign-in hint for OpenEMR shows the token's first and last two characters; OpenEMR's tokens all start "def5", so only the last two tell sign-ins apart. | Fine as is. | Later |
| Q62 | With the Q51 fix, phones get patients and orders only for approved accounts. Admins' own bucket has no approval check (the sync rules can't join two tables there), so an admin whose approval is removed keeps it until their sign-in expires (24 hours at most). Should every admin always count as approved (approval set or removed together with admin rights)? | Leave as is; a person removing an admin also removes their admin row. | Before merging the Q51 fix |
| Q63 | The staff directory on phones (approved staff names and emails) still reaches an account that isn't approved, if it holds a sync token (normally it can't get one). Require approval there too? | Yes when convenient; low risk because tokens are only issued to approved accounts. | Later |
| Q64 | Q23 (sync on the test install) changed the starter install: its Postgres now always runs with logical replication on (no cost without a sync slot). Every self-hoster's Postgres container is recreated once on their next deploy. Fine, or switch it on only when sync is turned on? | Always on (simpler; one restart). | Before merging openemr |
| Q65 | Every self-hosted install now builds the sync service image (about 620 MB download) even while sync is off. Fine, or pin its version and build it only when sync is on? | Pin the upstream image version; build always (Coolify builds every service in the file). | Before merging openemr |

## Answered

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
  `user_care_team` and `medication_orders` get rows.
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
