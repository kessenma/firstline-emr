# Questions for Kyle

All open questions live here, answerable in one sitting. Each has a default, and work goes on
with the default until it is answered. When one is answered, the lead moves it to the README's
"Decisions from Kyle" and rewrites what it touches.

Agents: add new questions at the bottom of "Open", numbered on from the last one, with the
phase that needs the answer and the default you used. Numbers are never reused.

## Open

| # | Question | Default being used | Needed by |
|---|---|---|---|

## Answered

Kyle's answers on 2026-12-15 (fifteenth round):

From the survey page.

- `RESTORE-STREAMING`: Kyle, 2026-12-15: Yes, do it next.
- `WEB-ADMIN-DB`: Kyle, 2026-12-15: Yes, check the database.
- `MERGE-ONE-OR-MANY`: Kyle, 2026-12-15: One by one, in the order I give.

What changed because of them (lead):
- Restore and preview stream the backup (new branch after fix-backup-upload-parts).
- Web sessions read admin rights from the database (new branch after fix-mobile-auth).
- Fix branches reach main one by one, in the agreed order; each next one is
  brought up to date after the previous merge.

Kyle's answers on 2026-12-15 (twelfth round):

From the survey page.

- `MA-RESET-FIX-BRANCH` (The extra password-reset fix): Kyle, 2026-12-15: Keep it on fix-mobile-auth.
- `OIDC-KEY-WHICH-BACKUP` (Which backup carries the sign-in key): Kyle, 2026-12-15: Auth backup only.
- `MA-PW-CHANGE-SCREEN` (A signed-in 'change password' screen): Kyle, 2026-12-15: Yes, add one.
- `PH-COLOURED-LABELS` (Text on the coloured phone buttons): Kyle, 2026-12-15: Dark labels, darker red.
- `P7-PAST-RUNS-FLOOD` (API exports in Past runs' newest 20): Kyle, 2026-12-15: Give API exports their own list now.
- `P8-EXPIRY-HOOK` (When expiry notices are sent): Kyle, 2026-12-15: Daily is enough.
- `P8-HANDOVER-WHO` (Who can hand a run over to admins): Kyle, 2026-12-15: Web admins too.
- `P8-WEB-ONLY` (What stays web only): Kyle, 2026-12-15: Open some of them up.
- `P8-PULL-UNDO-SCOPE` (Undoing a pull from the command line): Kyle, 2026-12-15: Either.
- `P8-APPLY-NO` (Answering 'no' at 'Apply these changes?'): Kyle, 2026-12-15: Yes.
- `P8-LOGOUT-OFFLINE` (Logging out while the server can't be reached): Kyle, 2026-12-15: Yes.
- `P8-CANCELLED-EXIT` (Exit code when a watched job was cancelled): Kyle, 2026-12-15: Yes, 1.

Kyle's answers on 2026-12-15 (thirteenth round):

From the survey page.

- `P8-WAITING-RUNNING` (A run waiting for a decision vs. the next scheduled run): Kyle, 2026-12-15: Yes.
- `P8-SCRIPT-MODE` (The OpenEMR setup script file): Kyle, 2026-12-15: Yes.
- `P8-STATUS-AUTOSEND` (Automatic sending in `firstline openemr status`): Kyle, 2026-12-15: Yes.
- `P8-DOCTOR-LOG` (`firstline doctor` and the exchange log): Kyle, 2026-12-15: Keep the row.
- `PROXY-DOT-PATHS` (Sign-in redirect for addresses with a dot): Kyle, 2026-12-15: Yes, small fix off main.
- `WEB-DANGER-RED` (Red 'danger' confirm button in the web admin): Kyle, 2026-12-15: Use the darker red.
- `MA-RESET-PW-RULE` (Password rule on reset): Kyle, 2026-12-15: Yes, same rule on the server.

Kyle's answers on 2026-12-15 (fourteenth round):

From the survey page.

- `P8-DOC-LENGTH` (Length of the command-line docs page): Kyle, 2026-12-15: Can beak it up. I looked at it and it seems like we could make one page for it under open emr and then another standalone? I do Imagine the cli will expand.
- `DEPLOY-SIGTERM` (Web app stopping cleanly on deploy): Kyle, 2026-12-15: Leave it for now.
- `MA-RESET-ANSWERS` (What the password-reset routes say back): Kyle, 2026-12-15: Yes, generic answers.
- `WEB-HOVER-RED` (Red buttons on hover): Kyle, 2026-12-15: Darker red on hover.
- `UPLOAD-CAPS` (Size limits on backup and setup uploads): Kyle, 2026-12-15: Add limits. Note: Can we maybe breakup the data so it can get past this? Limiting a backup to only 2gb sounds dangerous.
- `PHONE-ADMIN-CLAIM` (Admin rights on phone requests): Kyle, 2026-12-15: Check the database.
- `DEMO-MODE-PROXY` (Demo mode and uploads): Kyle, 2026-12-15: Yes.

What changed because of them (lead):
- Round 12: Change password screen (fix-mobile-auth 1f264049); dark labels and darker red on the
  phone (fix-phone-small 6f39f63a); API exports in their own list, a daily expiry check, "Leave for
  another admin" in the web, and automatic sending, API clients (new `api-clients` scope),
  disconnect, document category and the read-only lookups opened to command-line keys
  (openemr-p8-followups-1). Q147 is now: Kyle, 2026-12-15: opened (all four groups).
- Round 13: real static files only skip sign-in (fix-proxy-static-files, which also puts the proxy
  in main's image); darker red on the web's red buttons (fix-chart-display 1183e2d4); the reset
  routes check the password rule on the server (fix-mobile-auth 8cf616ba).
- Round 14, P8-DOC-LENGTH note: the command-line docs split into a short OpenEMR page and a
  standalone Command line section that can grow with the CLI.
- Round 14, UPLOAD-CAPS note: no fixed 2 GB cap on backups. Backups upload in parts instead, so
  size isn't limited by one request or by memory; the setup upload gets a cap.
- Round 14: generic answers from the reset routes and the admin rights check against the
  database (fix-mobile-auth); darker red on hover (fix-chart-display).

Kyle's answers on 2026-12-14 (eleventh round):

From the survey page.

- **Q139** (Phase 7: how long deletion records are kept): Kyle, 2026-12-14: 365 days; older 'changes since' exports get a note to run a full export.
- **Q140** (Phase 7: records that disappear without being deleted): Kyle, 2026-12-14: Not listed; the docs advise an occasional full export.
- **Q141** (Phase 7: patients moving between missions): Kyle, 2026-12-14: Not listed as deleted when they leave; documented.
- **Q142** (Phase 8: how admins get the 'firstline' command): Kyle, 2026-12-14: One file served by each Firstline server, also inside the web image.
- **Q143** (Phase 8: how a machine gets command-line access): Kyle, 2026-12-14: A one-time code from Data exchange; the key stays on that machine.
- **Q144** (Phase 8: how long a command-line key lasts): Kyle, 2026-12-14: 90 days by default; 30, 90 or 365; no 'never'. Note: When a key is about to die some sort of week and then 3 day and then 24 hour notice and then when it dies would be good.
- **Q145** (Phase 8: what a new key may do): Kyle, 2026-12-14: Export ticked; Import and OpenEMR unticked until chosen.
- **Q146** (Phase 8: unattended import or pull finds possible duplicates): Kyle, 2026-12-14: Stop and leave the job for an admin; never merge. Note: Could also setup some sort of notification logic right?
- **Q147** (Phase 8: disconnect, automatic sending, API clients from the command line): Kyle, 2026-12-14: No, web only.
- **Q148** (Phase 8: OpenEMR's side): Kyle, 2026-12-14: I think both options would be good.
- **Q149** (Phase 8: show the address a key was last used from): Kyle, 2026-12-14: Yes, show it.
- **Q150** (Phase 8: patient data to a terminal screen): Kyle, 2026-12-14: Refused unless --force. Note: I also want to make sure there is a --help tag with all the options.
- **Q151** (Phase 7: staff names inside records over the API): Kyle, 2026-12-14: Keep them, as in the file export.

What changed because of them (lead):
- Q144 note: a command-line key warns before it expires: 7 days, 3 days and 24 hours before, and
  when it expires. The CLI prints the warning on every command in that window, and admins see it
  in Data exchange through the notice mechanism Phase 6 already has.
- Q146 note: an unattended import or pull that stops for possible duplicates (exit 10) also raises
  an admin notice in Data exchange, through the same mechanism.
- Q148 "both": `firstline openemr recipe` prints the steps as planned, and `--script` writes a
  shell script for the OpenEMR host (Docker or SQL) that turns on the four API settings after a
  dry run and a confirm. Enabling the two API clients and the prescription permission stays in
  OpenEMR's screen, because that writes OpenEMR's own audit entry.
- Q149: each key shows the address it was last used from (not the default).
- Q150 note: `firstline --help` and `firstline <command> --help` list every option.
- Q139-Q143, Q145, Q147, Q151 confirm the defaults already built or planned.

Kyle's answers on 2026-12-14 (tenth round):

From the survey page.

- **Q129** (Phase 7: the API's own sign-in route): Kyle, 2026-12-14: Its own route, nothing shared with admin sign-in.
- **Q130** (Phase 7: how a system gives its key): Kyle, 2026-12-14: Pasted or as a key set URL (the standard requires both).
- **Q131** (Phase 7: which patients a new API client reads): Kyle, 2026-12-14: Starts at chosen missions; 'All patients' asks to confirm.
- **Q132** (Phase 7: staff names and care teams over the API): Kyle, 2026-12-14: Offered per client, unticked by default.
- **Q133** (Phase 7: record which patients each client read?): Kyle, 2026-12-14: No, counts only, no patient ids.
- **Q134** (Phase 7: records deleted outright in 'changes since' exports): Kyle, 2026-12-14: Yes, list them.
- **Q135** (Phase 7: how long bulk export files stay): Kyle, 2026-12-14: 24 hours, or until the client deletes them.
- **Q136** (Phase 7: export one mission as a FHIR Group): Kyle, 2026-12-14: Yes, in Phase 7.
- **Q137** (Phase 7: rate limits): Kyle, 2026-12-14: 300 requests/min per client, 30 sign-ins/min, 1 export per client, 2 per server.
- **Q138** (Phase 7: 'What leaves your server' page): Kyle, 2026-12-14: Add a row in the Phase 7 docs, Kyle reviews after.

What changed because of them (lead): Q134 "changes since" exports list records deleted outright, so
Phase 7 keeps a record of deletions (resource type, id, patient, time; no content) for the API to
report. Q136 a mission can be exported on its own as a FHIR Group (`Group/<mission>/$export`) in
Phase 7. The others confirm the plan's defaults.

Kyle's answers on 2026-12-14 (ninth round):

From the survey page.

- **Q126** (Which patients the 'send existing patients now' run includes): Kyle, 2026-12-14: Never sent to this server, ready, not imported from a file.
- **Q127** (Who moves the 'send existing' run forward with no admin page open): Kyle, 2026-12-14: The automatic sender steps it too, after waiting changes.
- **Q128** (Resuming automatic sending after a backup restore): Kyle, 2026-12-14: Ask the 'send existing patients?' question again.

What changed because of them (lead): nothing; the defaults Phase 6 is being built on are confirmed.

Kyle's answers on 2026-12-14 (eighth round):

From the survey page.

- **Q108** (Undo for a single removed reading): Kyle, 2026-12-14: Yes, the same 20-minute Undo as visits.
- **Q109** (Prescription details on OpenEMR's card): Kyle, 2026-12-14: Yes, use OpenEMR's prescription API (connections sign in again).
- **Q110** (A visit picker on the phone's prescription and note forms): Kyle, 2026-12-14: Now, before the TestFlight build.
- **Q111** (Never-sent patients under automatic sending): Kyle, 2026-12-14: Create them in OpenEMR when they change and are ready; never file-imported ones.
- **Q112** (Patients never sent when automatic sending is turned on): Kyle, 2026-12-14: A prompt right after turning it on: send all existing patients now, or only changes from now on.
- **Q113** (Wait before sending a changed patient): Kyle, 2026-12-14: 15 minutes without changes, at most 1 hour.
- **Q114** (A record changed in OpenEMR, then in Firstline): Kyle, 2026-12-14: Never overwrite automatically; show under Needs attention; an admin sends by hand.
- **Q115** (What keeps automatic sending going): Kyle, 2026-12-14: The notifications server every 15 seconds; an open admin page takes over if it stops.
- **Q116** (Log rows for automatic sends): Kyle, 2026-12-14: One row per patient sent, like manual sends.
- **Q117** (Backup restored while automatic sending is on): Kyle, 2026-12-14: Pause until an admin resumes it.
- **Q118** (Telling admins automatic sending is stuck): Kyle, 2026-12-14: One in-app notice after 24 hours paused or unreachable.
- **Q119** (A sent note later deleted in Firstline): Kyle, 2026-12-14: Nothing in OpenEMR, as with manual sends.
- **Q120** ("What leaves your server" wording for automatic sending): Kyle, 2026-12-14: Add "or automatically after each change"; publish with the Phase 6 docs, Kyle reviews after.
- **Q121** (Call transcripts sent automatically before anyone reads them): Kyle, 2026-12-14: Yes, labelled as unreviewed, as for manual sends.
- **Q122** (Phone list sheets full screen again): Kyle, 2026-12-14: No, keep 90%.
- **Q123** (HEIC decoder and HEVC patents): Kyle, 2026-12-14: Yes, ship it.
- **Q124** (Where closing the reminder is remembered): Kyle, 2026-12-14: Per account, on every device.
- **Q125** (Prescriptions in the visit summary and PDF): Kyle, 2026-12-14: Yes, both.

What changed because of them (lead): Q108 single readings get the 20-minute Undo. Q109 prescriptions go
through OpenEMR's prescription API, so connections need the new scope and sign in again. Q110 the phone's
prescription and note forms get the visit picker now. Q112 turning automatic sending on asks whether to
send all existing patients now or only changes from now on. Q113 a changed patient is sent after 15
quiet minutes, at most 1 hour after the first change. Q124 the reminder's dismissal is stored per account.
Q125 prescriptions appear in the visit summary and the PDF. Q111, Q114 to Q123: defaults confirmed.

Kyle's answers on 2026-12-14 (seventh round):

From the survey page.

- **Q103** (Height and weight from the intake form): Kyle, 2026-12-14: Keep them on the patient record.
- **Q104** (iPhone photos from OpenEMR): Kyle, 2026-12-14: iPhones usually convert to JPEG when uploading; if a HEIC file still comes in, convert it to JPEG with a library.
- **Q105** (Phone Undo after restarting the app): Kyle, 2026-12-14: No, the web chart is enough.
- **Q106** (Code list notices in patient documents): Kyle, 2026-12-14: Not sure what it would look like; lead's call. Showing code notices to patients seems odd.
- **Q107** (Organizations with their own staff terms): Kyle, 2026-12-14: Show admins a one-time reminder in the app.

What changed because of them (lead): Q104 an import converts HEIC photos to JPEG instead of listing
them as another type (files uploaded from a computer can still be HEIC). Q106 decided: staff terms
only; the question was only about the licence notice text, not codes, and patient documents don't
name code lists. Q107 admins whose organization has its own staff terms see a one-time reminder to
add the code list notices. Q105 was a survey-only question (P4-UNDO-RESTART), Q106 was
P4H-PATIENT-NOTICES, Q107 was P4H-ORG-TERMS.

Kyle's answers on 2026-12-13 (sixth round):

From the survey page and chat.

- **Q101** (Note text in the anonymous PDF): Kyle, 2026-12-14: Keep note text, leave out authors.
- **Q102** (Chief complaint and diagnosis in the anonymous PDF): Kyle, 2026-12-14: Keep them.
- **Q90** (Gender on the web create-patient form): Kyle, 2026-12-14: Add it and make it required.
- **Q91** (A trusted certificate that has expired): Kyle, 2026-12-14: Refuse until trusted again.
- **Q92** (Dark mode follows the app theme everywhere): Kyle, 2026-12-14: Yes, follow the Firstline theme.
- **Q93** (How many codes the phone carries offline): Kyle, 2026-12-14: Keep the 3,922 by default, and add an admin dashboard toggle to put the larger list (about 6,000) on phones.
- **Q94** (Vitals from another system without a visit): Kyle, 2026-12-14: Keep them without a visit, counted in the report.
- **Q95** (Bringing back a removed visit): Kyle, 2026-12-14: Add an undo with a short timer (about 20 minutes) to catch mistakes.
- **Q96** (The day's visit made for vitals): Kyle, 2026-12-14: No, it stays open.
- **Q97** (Licence notices for the code lists): Kyle, 2026-12-14: Yes, add both notices as written.
- **Q98** (Where lab results land in OpenEMR): Kyle, 2026-12-14: Medical Record, with the other Firstline documents.
- **Q99** (A prescription's diagnosis in OpenEMR): Kyle, 2026-12-14: No, leave the dosage text as written.
- **Q100** (Who can edit visits and readings): Kyle, 2026-12-14: No, same as the history lists.

What changed because of them (lead): Q90 the web create form gets a required gender field. Q93 an
admin setting puts the larger offline code list (about 6,000) on phones. Q95 removing a visit
offers an undo for about 20 minutes. Q97 both notices go in the root README and the app's
licence/terms page as written (wording approved; the other languages need translating).

Kyle's answers on 2026-12-13 (fifth round):

From the survey page.

- **Q70** (Where visits are stored): Kyle, 2026-12-14: New tables.
- **Q71** (Prescription lines on phones): Kyle, 2026-12-14: My instinct is to say sync it on the phone as well, but if that’s not needed that’s fine as long as the schema for the powersync phone db is the same as the one for the web app.
- **Q72** (When a call becomes a visit): Kyle, 2026-12-14: When the call starts; only finished visits are sent.
- **Q73** (Vitals saved without picking a visit): Kyle, 2026-12-14: Today's open visit, else a new in-person visit.
- **Q74** (Units on the vitals form): Kyle, 2026-12-14: Oh I didn’t think of this. But I think it should be a toggle on all the sections that require a height or weight.  Then … also a built in “converter” to the app would make sense. We can also make a new user setting table to set their default metrics then we can let them pick what they see and how they enter but then others that don’t use their prefs could see their own personal prefs. If that all makes sense. If you need more clarification I can give it. For patients it could just be a toggle on the sheet in their intake form.
- **Q75** (The typed BMI field): Kyle, 2026-12-14: Keep it; show the worked-out BMI beside it.
- **Q76** (Lab results to OpenEMR): Kyle, 2026-12-14: One document per visit, tied to it.
- **Q77** (SOAP notes as OpenEMR forms): Kyle, 2026-12-14: Eh as long as the soap notes show up in open emr idc how you get them over.
- **Q78** (Prescriptions coming from OpenEMR): Kyle, 2026-12-14: Medicine list rows, as today.
- **Q79** (Which OpenEMR documents become notes): Kyle, 2026-12-14: Also import PDFs and images as patient files (note: It would be ideal to get pdf’s and images over to firstline. I have the rust fs object storage we can use.).
- **Q80** (Visits on the phone): Kyle, 2026-12-14: Show all; add vitals offline; no lab entry.
- **Q81** (Notes already sent before visits existed): Kyle, 2026-12-14: I’m not sure at this question since I haven’t used open emr. But as long as notes can make their way from open emr to firstline it’s ok.
- **Q82** (A removed vital that was already sent): Kyle, 2026-12-14: Report "can't be removed in OpenEMR".
- **Q83** (Backups and call links): Kyle, 2026-12-14: Add calls to backups in Phase 4.
- **Q84** (Lab report scans on the old visits table): Kyle, 2026-12-14: No.
- **Q85** ("What leaves your server" for visits): Kyle, 2026-12-14: Draft it and publish; I'll review after.
- **Q86** (Who a visit belongs to in OpenEMR): Kyle, 2026-12-14: Yes, name as text.
- **Q87** (Drop the old visits table): Kyle, 2026-12-14: Yes.
- **Q88** (Which sync bucket for visits): Kyle, 2026-12-14: Do you think a new one makes sense? I’m ok with either honestly.
- **Q89** (Two phone admin sections with no server): Kyle, 2026-12-14: Point them at the web's routes.

What changed because of them (lead): Q71 prescription rows also sync to phones (read-only; same
schema on phone and web). Q74 a per-user units setting (metric or US units), each viewer sees
values in their own units, a units toggle on every height/weight field, and one on the patient
intake form; values stay stored as entered. Q77/Q81 notes travel as documents tied to the visit,
which meets "they show up in OpenEMR"; OpenEMR notes come back as Firstline notes. Q79 PDFs and
images from OpenEMR come over as patient files in the object storage. Q83 video calls go into
backups. Q85 the "What leaves your server" row is drafted and published; Kyle reviews after.
Q88 the existing lists bucket stays (already built; a new bucket only changes what phones download).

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

**Approved by Kyle 2026-12-14 (Q97): code list notices.** LOINC's licence (section 10) requires its notice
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

Applied 2026-12-14 (P4-H, English only): root `README.md` and the staff terms of service (the
built-in `terms-of-service.ts` and the `staff.ts` template, `LEGAL_TEMPLATE_VERSION` 2026-12c), as
a last section after Contact. Staff documents exist only in English; the patient documents (8
languages) don't carry the notices. An organization that already published its own staff terms
keeps them until an admin adds the section (the Organization docs page says so).

**Q85, "What leaves your server" row for Phase 4: applied, Kyle reviews after** (Kyle: "Draft it
and publish; I'll review after"). `apps/docs/content/docs/leadership/data-and-privacy.mdx`, the
**Your own OpenEMR server** row, middle cell. Besides visits, vitals, lab results and
prescriptions it now also names what the Firstline summary carries (chief complaint, family
history, smoking, drinking, other drugs; sent since Phase 3 but missing from the row) and the
staff names that travel with visits and prescriptions.

Before:

```md
| **Your own OpenEMR server** | Patients an admin chooses to send: their details, problems, allergies, medicines, medicine orders, surgeries and finished notes, including call transcripts and the names of the staff who wrote the notes | Only when an admin sends patients, if you [connect an OpenEMR server](/openemr/connect/) |
```

After:

```md
| **Your own OpenEMR server** | Patients an admin chooses to send: their details, problems, allergies, medicines, medicine orders, prescriptions, surgeries, visits with their vitals and lab results, the chief complaint, family history, smoking, drinking and other drugs (in one summary document), and finished notes, including call transcripts. With them go the names of the staff who wrote the notes, recorded the visits, or wrote the prescriptions and medicine orders | Only when an admin sends patients, if you [connect an OpenEMR server](/openemr/connect/) |
```

**Q120, "What leaves your server" for automatic sending (Phase 6): applied, Kyle reviews after**
(Kyle: "Add 'or automatically after each change'; publish with the Phase 6 docs, Kyle reviews
after"). Applied on `openemr-p6-docs` (P6-E). `apps/docs/content/docs/leadership/data-and-privacy.mdx`,
the **Your own OpenEMR server** row, last cell ("When") only; the other cells are unchanged.

Before:

```md
| Only when an admin sends patients, if you [connect an OpenEMR server](/openemr/connect/) |
```

After:

```md
| Only when an admin sends patients, or automatically after each change, if you [connect an OpenEMR server](/openemr/connect/) |
```

Possible follow-up for Kyle (not applied): the middle cell still opens "Patients an admin chooses
to send"; with automatic sending the admin chooses who is sent (all patients or chosen missions),
so it still holds. The details of when (15 quiet minutes, at most an hour) live on
`openemr/send/#automatic-sending`, not in the row.

**Q138, "What leaves your server" row for the FHIR API (Phase 7): applied, Kyle reviews after**
(Kyle: "Add a row in the Phase 7 docs, Kyle reviews after"). Applied on `openemr-p7-docs` (P7-F).
`apps/docs/content/docs/leadership/data-and-privacy.mdx`, a new last row of the table (same
columns: Goes to | What | When); no other row changed.

Before: no row (the table ended with **Your own OpenEMR server**).

After:

```md
| **Other systems you register for the FHIR API** | For all patients or chosen missions, the record types an admin ticks for that system: patient details, problems, diagnosis and chief complaint, allergies, medicines, medicine orders, prescriptions, surgeries, family history, smoking, drinking and other drugs, visits with their vitals and lab results, finished notes including call transcripts, and the organization and missions. Records carry the names of the staff who recorded or wrote them; staff and care-team lists only if ticked. For records deleted outright, their type and id, without content | Only when a system an admin [registered](/openemr/api/) asks; it can read, not change anything |
```

"Records carry the names of the staff…" follows the mappers (author, recorder and prescriber as
text) and depends on Q151. Not applied, draft only: the **patient privacy notice**
(`packages/shared/src/legal-content/templates/patient.ts`, English `privacy`, "Who can see it",
after the OpenEMR sentence): "{{org.name}} may also let other health systems it works with, such
as a district health office, read your information." Applying it means bumping
`LEGAL_TEMPLATE_VERSION` and translating it into the other 7 languages. Default: no change until
Kyle approves the wording.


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

- P4-E (2026-12-14): `apps/mobile/src/services/powersync/CLAUDE.md`: `patient_encounters` and
  `patient_observations` are `special` uploads through `visitUpload.ts`, sent visit first;
  `rx_order_items` syncs read-only in `global`. `apps/mobile/src/components/patient-chart/CLAUDE.md`:
  add a Visits row (`visits/`, local reads, vitals sheet as a sibling sheet).

- P6-B (2026-12-14, proposed in P6-B's report; README side is in fbe31e4):
  `apps/notifications-server/CLAUDE.md`.
  - Key Files, new line: "`autosend.go` — automatic-sending ticker (Phase 6): POSTs
    `$API_BASE_URL/api/data-exchange/internal/auto-send/tick` with the service key every 15 s or
    after the answer's `nextInMs` (1 s–5 min); 404 → 5 min, logged once; errors → 15 s doubling
    to 5 min; runs with no bot tokens; never logs bodies or the key."
  - Endpoints, the `/health` sentence: "`/health` components: `database`, `patient_bot`,
    `staff_bot`, `apns`, `openemr_auto_send`. `openemr_auto_send` (`ok` = 2xx within 5 min,
    `not_configured` = off or no route, `down`) never makes the server unhealthy
    (`advisoryComponents` in `main.go`)."
  - Environment Variables: "`FIRSTLINE_SERVICE_KEY`, `API_BASE_URL` — required; the ticker uses
    both."
  - Also stale there today (P6-E): the Architecture block shows only the push path, and the
    `/health` list misses `staff_bot` (added with the staff bot). The lines above fix the second.
