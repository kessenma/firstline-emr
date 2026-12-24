# GDPR mapping (draft)

Self-assessed against Regulation (EU) 2016/679 (Official Journal L 119, 4 May 2016) on 23 Dec 2026 at
commit `6cd0ee82`. Not an audit by a third party. This is a mapping, not a statement that the
Regulation is met. That is the job of the organization that decides why and how patient data is
used. Not legal advice.

First checked at `bf9d19c3` earlier the same day; every row was read again at `6cd0ee82`. What
changed is under "Changes since the first check" below.

## Who is the controller and who is the processor

In a self-hosted install the organization decides the purposes and means of processing patient and
staff data, so the organization is the controller (Article 4(7)); a company that runs its server,
storage or email on its behalf is a processor (Articles 4(8) and 28). Firstline's developer supplies
software and does not process the organization's data, so he is neither, unless an organization gives
him access to its server or data, for example for support.

## How to read this

- **What Firstline does**: what the code does today, with a path in the repository.
- **What your organization must do**: what stays with you whatever the software does.
- **Where to look**: a docs page (under `https://docs.firstline.care`) or a setting.
- **Status** describes Firstline's part only: `pass` (the code does what the cell says, read at this
  commit), `not built`, `organization`, `not applicable` (with the reason), `open` (could not be
  settled; the note says what is missing).
- An article is split into rows when its parts have different statuses.
- Row numbers stay fixed between checks; a row added later gets the next free number (G32).
- Article text is not copied here. Each row names the article and a few words of ours; read the
  Regulation at the address under Sources.
- Article 5(1)(f) (integrity and confidentiality) is covered by the Article 32 rows.

## Table A: articles where software has a part

| # | Article | What Firstline does | What your organization must do | Where to look | Status |
| --- | --- | --- | --- | --- | --- |
| G1 | 5(1)(a) Transparency | Ships a privacy policy, terms of service and patient consent wording, kept in versions, which admins can replace per language (`apps/web/lib/org/legal.ts`; `legal_documents`, `legal_document_versions` in `apps/web/db/schema/organization.ts`; `packages/shared/src/legal-content/`). The organization's name and legal texts are shown before sign-in and on patient pages (`apps/web/app/patient-privacy/page.tsx`). | The shipped texts were not written for you. Have them reviewed and replace them. Tell patients who you are, why you hold their data and where it goes (Table B). | `/admin/organization/#legal-documents`, `/leadership/status-and-limits/#legal-and-consent-texts` | pass |
| G2 | 5(1)(c) Data minimisation | A clinician's phone holds only the charts that clinician may open (`apps/powersync-server/config/sync-rules.yaml`). Push notices about a patient carry no name and no message text unless an admin chooses more (`DEFAULT_PUSH_DETAIL_LEVEL = "minimal"` in `packages/shared/src/org/privacySettings.ts`). An outside system on the FHIR API reads only the record types and missions an admin ticked (`resource_types`, `patient_scope` in `apps/web/db/schema/dataExchange.ts`). A chart can be exported without names and contact details (`mode=anon` in `apps/web/app/api/patient/[id]/export/route.ts`); the docs warn that this export can still identify the patient. | Decide which fields you really collect, which staff need accounts, and which outside systems get which record types. | `/leadership/data-and-privacy/`, `/clinicians/exporting/`, `/openemr/api/` | pass |
| G3 | 5(1)(d) Accuracy | Staff can correct a patient's details and lists. Finished notes keep an edit history (`note_edits` in `apps/web/db/schema/notes.ts`). Anesthesia entries are struck and corrected, never overwritten (`apps/web/db/schema/anesthesia.ts`). Machine translations keep the original next to them. | Correct records when told they are wrong. Translation has not been checked for clinical accuracy. | `/clinicians/notes/`, `/leadership/status-and-limits/#clinical-limits` | pass |
| G4 | 5(1)(e) Storage limitation: what has a time limit | The record of chart access is kept for a period the organization picks, 6 years if it picks none (`chartAccessRetentionDays` in `apps/web/lib/patient/chartAccessRecord.ts`). Uploaded import files and export files are deleted after a set number of days (`UPLOAD_RETENTION_DAYS` in `apps/web/lib/fhir/jobs/files.ts`; the docs say 7). Backup audio of a call is deleted once its transcript is saved (`apps/web/app/api/video-call/[sessionId]/audio/route.ts`). | Set the retention period for the access record. | `/developers/audit-and-logging/`, `/self-hosting/backups/` | pass |
| G5 | 5(1)(e) Storage limitation: patient records and accounts | Not built: retention periods or automatic deletion for patient records, messages, files, backups or unused accounts. They stay until someone deletes them. | Set your retention rules and carry them out by hand (G22). Delete old backups yourself. | `/admin/danger-zone/` | not built |
| G6 | 5(2) Accountability | Records you can show: the record of chart access as CSV, the profile log of account changes, the data exchange log, who made and restored each backup, consents with the version of the text agreed to (paths in G18, G27 and G31). This mapping gives the commit it was checked at. | Keep your own documentation: policies, the record under Article 30, the assessment under Article 35, agreements with processors. | `/developers/audit-and-logging/` | pass |
| G7 | 25(1) Data protection by design | Accounts need an admin's approval (`applyCurrentAccountState` in `apps/web/lib/dal.ts`). Charts open by rule: admins and triage open every chart, a clinician opens charts of their care team and specialties, and any other chart only through a 24-hour look with a recorded reason (`evaluateChartAccess` in `packages/shared/src/care-team/chart-access.ts`; `packages/shared/src/care-team/chart-look.ts`). Rights are read from the database on every request, not from the session (`apps/web/lib/dal.ts`). The phone's copy is encrypted (G10). | Fit the roles to your teams. Triage and admin accounts see every chart: give them to few people. | `/leadership/roles/`, `/developers/access-control/` | pass |
| G8 | 25(2) By default: settings that start on the protective side | New sign-ups can do nothing until approved. Push notices start at the least detail. Phones block screenshots of chart, message and media screens by default on Android. Only admins delete a patient unless an admin allows care-team leads (`DEFAULT_PUSH_DETAIL_LEVEL`, `DEFAULT_BLOCK_SCREENSHOTS`, `DEFAULT_LEADS_DELETE_PATIENTS` in `packages/shared/src/org/privacySettings.ts`). The FHIR API answers nothing until an admin registers a system (`apps/web/lib/fhir/api/guard.ts`). | Keep these defaults unless you have a reason, and write the reason down. | `/admin/` (Privacy Settings), `/self-hosting/security-checklist/` | pass |
| G9 | 25(2) By default: settings that start open | Two-step sign-in is asked of everyone only when `REQUIRE_2FA_LOGIN` is `true`, and it is off unless set (`apps/web/lib/featureFlags.ts`). Backup codes and an admin's reset now exist for a person who loses their second step (`apps/web/lib/recoveryCodes.ts`), so turning it on for everyone has no software obstacle left. Every phone holds the patient list (names, status, priority, specialties) so search works offline, and triage and admin phones hold every chart (`apps/powersync-server/config/sync-rules.yaml`). | Set `REQUIRE_2FA_LOGIN=true`. Decide whether the patient list on every phone fits your setting. | `/self-hosting/security-checklist/#sign-in-settings`, `/leadership/data-and-privacy/#on-staff-phones` | organization |
| G10 | 32(1)(a) Encryption: what Firstline encrypts itself | The phone database (SQLCipher, key in the phone's Keychain or Keystore: `apps/mobile/src/services/EncryptionKeyManager.ts`). Authenticator secrets and the OpenEMR connection's key and sign-in (AES-256-GCM: `apps/web/lib/totp.ts`, `apps/web/lib/fhir/secrets.ts`). Backups, only when a passphrase is given (`packages/shared/src/backup/encryption.ts`). Passwords are stored hashed (bcrypt). There is no pseudonymised storage; the anonymous PDF export is the only reduced form. | Always set a backup passphrase. Require phone passcodes. | `/self-hosting/backups/`, `/self-hosting/security-checklist/#secrets` | pass |
| G11 | 32(1)(a) Encryption: the server's disks and the connection | Firstline does not encrypt the PostgreSQL database or stored files itself (`postgres-data` in `docker-compose.yaml`, `rustfs_data` in `docker-compose.object-storage.yml`), and it relies on your reverse proxy for HTTPS. Not end-to-end encrypted. | Encrypt the server's disks or choose a host that does. Serve everything over HTTPS only. | `/self-hosting/domains/`, `/leadership/data-and-privacy/#what-firstline-is-not` | organization |
| G12 | 32(1)(b) Ongoing confidentiality and integrity | The chart rule in G7, the records in G27, append-only records of chart access (trigger in `apps/web/db/migrations/chart_access_log_append_only.sql`), and a deploy gate that refuses migrations that drop or rename data (`RISKY_PATTERNS` in `apps/web/scripts/check-migrations.ts`). Browser protection headers, including HSTS, and a check that changes from a browser come from the app's own pages (`apps/web/lib/browserProtection/`). Uploads are limited in size and checked by their content, and stored files are sent with a type read from their content (`apps/web/lib/storage/fileRules.ts`, `apps/web/lib/storage/fileResponse.ts`). Release builds of the phone app connect over `https://` only (`apps/mobile/src/utils/encryptedTransport.ts`) and write no progress lines to the device log; the app's log lines follow a rule that leaves out what was said or typed (`apps/mobile/src/utils/quietConsole.ts`, `apps/mobile/src/utils/logSafe.ts`). | Keep the admin list short and review who has server access. | `/self-hosting/security-checklist/#accounts`, `/self-hosting/updating/` | pass |
| G13 | 32(1)(b) Availability and resilience | One server; nothing for failover or a second site is built. Staff phones keep working offline with the charts they hold. `/api/health` answers for uptime monitors. | Monitoring, capacity, a spare server if you need one. | `/self-hosting/running-your-server/`, `/leadership/offline/` | organization |
| G14 | 32(1)(c) Restoring after an incident: the tool | Admins export database records to a backup file and restore from one, with a preview per table (`apps/web/lib/backup/backupGenerator.ts`, `apps/web/lib/backup/restoreService.ts`). | Keep copies off the server and test a restore. | `/self-hosting/backups/` | pass |
| G15 | 32(1)(c) Restoring after an incident: schedule and files | Not built: scheduled backups, media files inside a backup, a second location. | Schedule database dumps and a copy of the file storage to somewhere else. | `/self-hosting/backups/#recommended-extra-backups` | not built |
| G16 | 32(1)(d) Regular testing of the measures: in the software | Unit tests, database tests, a type check, `go vet` and a code scan (Semgrep) run on every change to the repository (`.github/workflows/tests.yml`, `.github/workflows/checks.yml`). Some tests hold rules in place, for example that routes applying the chart rule write the record of chart access (`apps/web/lib/patient/chartAccessRecording.guard.test.ts`). A self-assessment against published standards was done; this mapping is part of it. | Do your own review before real patient data goes in, and after each update that changes sign-in, access or storage. | `/leadership/status-and-limits/#not-certified-not-audited`, `SECURITY.md` | pass |
| G32 | 32(1)(d) Regular testing of the measures: by someone independent | Not built: no independent security test or audit has been done, and no scan of a running server. | Arrange your own test of your install if your risk assessment calls for it. | `/leadership/status-and-limits/#not-certified-not-audited` | not built |
| G17 | 32(2) Risk of access through an unattended session | Not built: sign-out after a time without activity. Web sessions and phone tokens last 30 days (`WEB_SESSION_MAX_AGE` in `apps/web/lib/webSessionCookie.ts`, `AUTH_TOKEN_EXPIRY` in `apps/web/lib/jwt-config.ts`). They end early on a password change, a reset of the second step, a denial, or when an admin signs an account out of its phones. | Screen locks with a short timeout on every device; sign out on shared computers. | `/developers/auth-and-sessions/` | not built |
| G18 | 32(4) Staff act only on the controller's instructions | Admins approve, deny and change accounts and reset second sign-in steps; each decision is recorded with who and when (`user_profile_logs`, for example `apps/web/lib/account/approveAccounts.ts`, `apps/web/lib/account/denyAccounts.ts`). The record of chart access shows who opened or changed which chart, a part of it included (`apps/web/lib/patient/chartAccessRecord.ts`). | Give instructions and training, and review the records. | `/admin/users/`, `/admin/` (Chart Access Record) | pass |
| G19 | 15 Access: giving a patient a copy | Staff export one patient's chart as a printable PDF or a FHIR file, from the web app; each export is written to the record of chart access (`apps/web/app/api/patient/[id]/export/route.ts`, `apps/web/app/api/patient/[id]/export/fhir/route.ts`). Table B lists the recipients to name in the answer. | Receive the request, check who is asking, add what the export leaves out (for example who the data was shared with), and answer in time. | `/clinicians/exporting/` | pass |
| G20 | 15 Access: by the patient directly | Not built: a way for patients to read their own record. A patient portal is planned (`docs/features/patient-portal/README.md`: its tables are in the schema, no pages yet). | Answer requests through staff (G19). | `/leadership/how-patients-reach-you/` | not built |
| G21 | 16 Rectification | Staff edit patient details and list items; notes keep their edit history; anesthesia entries are struck and corrected (G3). There is no field for a patient's own added statement. The record of chart access says who changed which chart and when, but a change to a patient's details is not kept field by field (`chart_changes` exists in `apps/web/db/schema/chartChanges.ts`, but nothing writes to it yet). | Make the correction, and put a supplementary statement in a note where the patient asks for one. | `/clinicians/patient-chart/`, `/clinicians/notes/` | pass |
| G22 | 17 Erasure: a patient | An admin, or the care-team lead when an admin allows it, deletes a patient for good: the record and everything attached to it, the files in storage and the Telegram conversation as stored in Firstline; the deletion is written to the record of chart access (`DELETE` in `apps/web/app/api/patient/[id]/route.ts`; `apps/web/lib/patient/patientDeletion.ts`). What stays: the patient's own Telegram chat, older backups, copies already sent to OpenEMR or read by API clients (which are told the type and id of deleted records, `fhir_deleted_resources` in `apps/web/db/schema/dataExchange.ts`), and the access record's rows, which keep ids. | Decide whether erasure applies (medical record laws often require keeping records). Delete old backups, and ask the systems you sent data to. Telegram's copy is outside your control: say so to patients beforehand. | `/admin/danger-zone/` | pass |
| G23 | 17 Erasure: a staff account | Not built. Denying an account stops it but keeps the account and its personal details. A design exists and nothing of it is built (`docs/features/account-deletion-plan.md`, "Status: … Nothing built"; no route deletes a `users` row). The plan keeps the clinical records a person wrote, under their name. | Handle a staff member's request by hand, with your IT person, until this exists. | `/admin/users/` | not built |
| G24 | 18 Restriction of processing | Not built: a way to mark a patient's record as restricted so that it is stored but not otherwise used. Discharging or archiving a patient does not do this. | Handle restriction by procedure. | none | not built |
| G25 | 19 Telling recipients about a correction, erasure or restriction | What helps: the data exchange log shows what was sent to OpenEMR and when (`apps/web/lib/fhir/send/log.ts`), the list of registered API clients shows who could read, and API clients are told which records were deleted (G22). Nothing is sent to recipients automatically after a correction, except that automatic sending to OpenEMR sends changes when it is on. | Tell the recipients yourself. | `/admin/data-exchange/`, `/openemr/send/` | pass |
| G26 | 20 Portability | One chart as a FHIR file (`apps/web/app/api/patient/[id]/export/fhir/route.ts`); all charts as FHIR files from Data Exchange or the command line (`apps/web/lib/fhir/export/exportAll.ts`). | Decide when the right applies (it depends on your legal basis) and hand the file over safely. | `/clinicians/exporting/`, `/openemr/export/` | pass |
| G27 | 33, 34 Noticing and assessing a breach: records that help | Who opened, changed, exported or deleted which chart, a read of any part of a chart counting as an open, and 24-hour looks with reasons (`chart_access_log`). Account changes, including approvals, role changes, two-step changes and resets (`user_profile_logs`). Exports, sends, API clients and command-line keys made or revoked (`data_exchange_log`), and for each key when and from which address it was last used (`apps/web/lib/cli/keys/store.ts`). Requests by outside systems, as counts (`fhir_api_usage`). A lost phone's copy is encrypted (G10), which matters for Article 34(3)(a). | Have an incident procedure and a named contact. The 72 hours of Article 33 run for you, not for the software. Keep proxy and container logs, with limited access. | `/developers/audit-and-logging/`, `/self-hosting/security-checklist/#logs` | pass |
| G28 | 33, 34 Noticing a breach: what is missing | Not built: a history of sign-ins, alerts on unusual activity, a report of what one account read over a period beyond the chart access record, and a record of reading outside the chart (lists, search, messages, a patient's Telegram conversation, and charts a phone already holds beyond the chart-screen opens it reports). | Use proxy logs and regular reviews in their place. | `/developers/audit-and-logging/` | not built |
| G29 | 30 Records of processing | The software keeps no such record. Inputs it can supply: the categories of data (the backup table lists on the backups page), the recipients (Table B), a description of security measures (this mapping and the security checklist), and the retention settings (G4). | Write and keep the record. With health data the small-organization exemption of Article 30(5) does not apply. | `/self-hosting/backups/`, `/leadership/data-and-privacy/` | organization |
| G30 | 35 Data protection impact assessment | Nothing is built for it and Firstline has not written one. An assessment can cite: this mapping and the HIPAA mapping, the data and privacy page (data flows), the status and limits page (known limits), the security checklist, and `SECURITY.md`. | Carry out the assessment before use; health data on a large scale is named in Article 35(3)(b). | `/leadership/data-and-privacy/`, `/leadership/status-and-limits/` | organization |
| G31 | 9 Health data | Patient consents and staff agreements are stored with the version of the text agreed to (`patient_consents`, `user_agreements` written in `apps/web/lib/org/legal.ts`). During video calls patients are asked separately before photos and before transcription, and the answers are saved with the call (`apps/web/app/api/video-call/photo-consent/route.ts`, `apps/web/app/api/video-call/transcription-consent/route.ts`). | Choose and document your legal basis under Article 9(2); consent stored by the software is not automatically that basis. Review the consent wording. | `/leadership/data-and-privacy/#consent-during-video-calls`, `/admin/organization/#legal-documents` | pass |

## Table B: Chapter V, every place data leaves the server

Checked against the table on `/leadership/data-and-privacy/` ("What leaves your server").
`pass` here means: the docs page lists it and the code agrees. Whether a destination is a transfer
to a third country, and on what basis, is for the organization to settle (Articles 44 to 46); the
organization's own choices (host, storage, email) decide much of it.

| # | Goes to | What, and when | Where in the code | What your organization must do | Status |
| --- | --- | --- | --- | --- | --- |
| T1 | Telegram (patient bot) | Everything exchanged with patients, when you use the bot. Default address `api.telegram.org`; `TELEGRAM_BOT_API_URL` can point at a Bot API server of your own. | `apps/web/lib/telegram-send.ts`, `apps/notifications-server/config.go` | Decide whether Telegram is acceptable; it keeps chats on its servers and bot chats are not end-to-end encrypted. Settle the transfer basis and tell patients. | pass |
| T2 | Apple push notifications | Staff notices; about a patient only the kind of notice unless an admin chooses more. | `apps/notifications-server/gorush-config.yml`, `apps/notifications-server/voip.go`, `packages/shared/src/org/privacySettings.ts` | Leave the detail level at its default unless needed. | pass |
| T3 | Google push notifications | Nothing today: switched off (`GORUSH_ANDROID_ENABLED: "false"`), and the Android app is not distributed. | `docker-compose.notifications.yml`, `apps/notifications-server/gorush-config.yml` | Re-check if you build and enable Android push. | not applicable (switched off) |
| T4 | Telegram (staff bot) | Short notices to staff who connect Telegram; no names by default. Only if you turn the staff bot on. | `apps/notifications-server/staffbot.go` | Choose the detail level. | pass |
| T5 | Apple speech recognition | Dictated notes, on iPhones that cannot recognise speech on the phone itself; the app asks for on-device recognition where the phone supports it. The speech permission text and the dictation screen say that Apple's service may be used. | `apps/mobile/ios/FajrEMR/NativeSpeechRecognitionModule.swift` (`requiresOnDeviceRecognition`), `apps/mobile/src/components/patient-chart/notes/voice-dictation/dictationPrivacy.ts` | Tell staff; forbid dictation on older phones if you need to. | pass |
| T6 | Email provider (Resend) | Staff account emails such as sign-up and password reset, only if IT sets up email. | `apps/web/utils/emails/resend-config.ts` | A processing agreement with the provider. | pass |
| T7 | Your own OpenEMR server | Patients an admin sends, or changes sent automatically when that is on. | `apps/web/lib/fhir/send/` | It is your system: check where it runs. | pass |
| T8 | Systems you register for the FHIR API | The record types and missions an admin ticked, read-only, when that system asks. | `apps/web/lib/fhir/api/guard.ts` | An agreement with each system's owner; revoke unused clients. | pass |
| T9 | Video calls | Stay on your server: video and audio pass through your own LiveKit service. | `docker-compose.livekit.yml` | Host LiveKit where your other data is. | pass |
| T10 | Translation | Stays on your server. The models are downloaded once from a public model library; no patient data is sent. | `apps/translation-service/`, `TRANSLATION_SERVICE_URL` in `docker-compose.web.yml` | Nothing beyond hosting it. | pass |
| T11 | File storage | Your own server (RustFS in the compose files) or an S3-compatible provider you choose. | `docker-compose.object-storage.yml`, `apps/web/lib/storage/storage-service.ts` | If you choose an outside provider: an agreement, the location, encryption at rest. | pass |
| T12 | Error reporting, analytics, advertising | None found: no such package in `apps/web/package.json` or `apps/mobile/package.json` (searched for the common ones by name). The admin **Analytics Dashboard** is a link to a database browser meant for IT, an optional service you run yourself. | `docker-compose.analytics.yml` | Nothing. | pass |
| T13 | GitHub (update check) | At most once a day the server asks GitHub whether a newer version exists. It sends the commit id and branch it runs, no patient or staff data. `FIRSTLINE_UPDATE_CHECK=off` stops it. Listed on the docs page. | `getVersionInfo` in `apps/web/lib/server-config/version.ts` | Turn it off if your server must make no outside calls. | not applicable (no personal data) |
| T14 | firstline.care (app invite link) | The invite link passes your server's address through firstline.care, which reads your organization's name from your server. No patient data, no sign-in. | `packages/shared/src/org/appLinks.ts`, `apps/site/app/connect/page.tsx` | Use your own `/app` page instead if you prefer. | not applicable (no personal data) |
| T15 | Which server the iPhone app talks to | The organization's own server: staff type its address or open an invite link, and the app talks only to that server. The data and privacy page, the status and limits page and the self-hosting page now agree. Release builds take `https://` addresses only. Not verified on a built app. | `apps/mobile/src/screens/ServerChoiceScreen.tsx`, `apps/mobile/src/utils/encryptedTransport.ts`, `apps/docs/content/docs/leadership/data-and-privacy.mdx`, `apps/docs/content/docs/self-hosting/mobile-app.mdx` | Check that each phone shows your organization's name before sign-in. | pass |

## Totals

47 rows: 31 pass, 8 not built, 5 organization, 3 not applicable. No row of this mapping is open at
this commit. Open items from the security self-assessment (`docs/security/README.md`) bear on
Article 32 too; they are counted there, and in the HIPAA draft's totals.

## Changes since the first check

Rows read again at `6cd0ee82` after the work merged on 23 Dec 2026:

- G9: still organization. Two-step sign-in is still off unless set; backup codes and an admin's
  reset now exist, so the note about waiting for them is gone.
- G12: still pass, with the browser protection headers, the same-site check for changes, upload
  checks, https only in release builds of the phone app and its log rule added.
- G16: not built -> pass. Tests and a code scan run on every change. The independent test that is
  still missing moved to a new row, G32 (not built).
- G17, G18, G27: one sentence each for the reset and the wider record of chart access.
- G21, G28: still as they were, narrower. Changes to a chart now leave a who-and-when entry.
- T5: the app's own words now say that Apple's speech service may be used.
- T13: the update check is now on the data and privacy page.
- T15: open -> pass. The docs pages now agree that the iPhone app talks to the organization's own
  server.
- One item left out of Table B at the first check is closed: the code behind it was deleted.

## Erasure: what is built and what is only planned

Read from `docs/features/account-deletion-plan.md` on the audit tree and from the code.

| | Built today | Only planned |
| --- | --- | --- |
| A patient | Delete for good by an admin (or a care-team lead if allowed): record, attached data, files, stored Telegram conversation; recorded in the access record (G22) | Nothing further |
| A staff account | Deny (stops the account, keeps everything); remove single items: a passkey, a push device, a profile photo, the Telegram link | Delete account from the phone and web app; the account stops at once; personal details erased after seven days; the person or an admin can undo it within those days; clinical records they wrote stay under their name; a restored backup does not bring the account back. Tracking in the plan: every phase "Not started" or "Blocked" |
| Backups | An admin deletes a backup by hand | No rewriting of backups already made (the plan's non-goals) |
| Outside copies | API clients are told which records were deleted | Telegram's own copy cannot be removed by Firstline |

## Not covered here

- Lawfulness of processing, information notices, the data protection officer, the lead authority,
  children's data and the rights in Articles 21 and 22 are the organization's and have no software
  part today.
- Open items that could help someone get at data are not listed here. None is open in this
  mapping at this commit; see Totals for where the others are counted.

## Sources

Fetched on 23 Dec 2026.

- Regulation (EU) 2016/679, official text (OJ L 119, 4.5.2016, p. 1), the PDF at
  `https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32016R0679`, read through the web
  extract tool (all 99 articles present in the text read). On the same day EUR-Lex answered direct
  requests with a "temporarily not fully available" page and the Publications Office address
  (`https://publications.europa.eu/resource/celex/32016R0679`) answered with errors, so the text
  could not be compared against a second official copy. Later amendments or corrigenda were not
  checked.
- Articles read for this mapping: 4(7), 4(8), 5, 9, 15 to 20, 25, 28, 30, 32 to 35, 44 to 46.
- The docs page checked in Table B: `apps/docs/content/docs/leadership/data-and-privacy.mdx` at the
  commit below.
- The Regulation's text was not fetched again for the second check on the same day.

Checked at commit 6cd0ee82 on 23 Dec 2026
