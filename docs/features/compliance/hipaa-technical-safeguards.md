# HIPAA Security Rule: technical safeguards mapping (draft)

Self-assessed against 45 CFR 164.312 (eCFR text as of 18 Dec 2026) on 23 Dec 2026 at commit
`bf9d19c3`. This is a mapping, not a statement that any rule is met. Meeting the rule is the job of
the organization that holds the records. Not legal advice.

Firstline EMR is self-hosted: each organization runs its own server. The project and its developer
do not host or receive patient records.

## How to read this

- **What Firstline does**: what the code does today, with a path in the repository.
- **What your organization must do**: what stays with you whatever the software does.
- **Where to look**: a docs page (under `https://docs.firstline.care`) or a setting.
- **Status** describes Firstline's part only:
  `pass` (the code does what the cell says, read at this commit), `not built`,
  `organization` (the software has no part, or only your host can do it), `not applicable`.
- A rule item is split into two or more rows when its parts have different statuses.
- **Required / addressable** is the rule's own marking. Addressable does not mean optional: under
  45 CFR 164.306(d)(3) you assess whether the item is reasonable and appropriate for you; then you
  either implement it, or write down why not and implement an equivalent measure where that is
  reasonable and appropriate. Keep that assessment in writing.
- Requirement text is not copied here. Each row gives the paragraph and a few words of ours; read
  the rule itself at the address under Sources.

## Table 1: 45 CFR 164.312, technical safeguards

| # | Rule item | Marked | What Firstline does | What your organization must do | Where to look | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | (a)(2)(i) A unique name or number per user | Required | One account per person: a unique email and an id (`apps/web/db/schema/users.ts`, `email … unique()`; `users_email_unique` in `apps/web/db/baseline/schema.sql`). An admin approves each sign-up and can deny an account later; a denied or unapproved account gets no session on its next request (`applyCurrentAccountState` in `apps/web/lib/dal.ts`). Records name the account that acted (see row 9). Command-line keys belong to one admin each (`apps/web/lib/cli/keys/store.ts`); each outside system on the FHIR API is its own registered client (`apps/web/lib/fhir/api/guard.ts`). | Give every person their own account. No shared sign-ins. Approve only people you know and deny accounts of people who leave. | `/admin/users/`, `/self-hosting/security-checklist/#accounts` | pass |
| 2 | (a)(2)(ii) Getting to records in an emergency: opening a chart | Required | Admins and triage accounts open every chart. A clinician outside a patient's care team and specialties can start a 24-hour look by giving a reason; the look and its reason are recorded and an admin can end it early (`packages/shared/src/care-team/chart-look.ts`; `apps/web/lib/patient/chartLooks.ts`, which calls `recordChartAccess` with action `look`; `evaluateChartAccess` in `packages/shared/src/care-team/chart-access.ts`). Staff phones keep an encrypted copy of the charts they may open, so those charts can be read with no connection (`apps/powersync-server/config/sync-rules.yaml`). | Write your emergency procedure: who may use a 24-hour look, who reviews the reasons, and what staff do when the server is down (paper, a phone's offline copy, restoring a backup). The rule asks for the procedure; the software only gives you tools for it. | `/clinicians/doctor/#open-a-chart`, `/leadership/roles/`, `/leadership/offline/` | pass |
| 3 | (a)(2)(ii) Getting to records in an emergency: a person who lost their second sign-in step | Required | Not built on `main`: no recovery codes and no admin reset of two-step sign-in. Re-check after `feat/2fa-recovery-port`. | Until then, plan for it: keep more than one admin, and have staff register more than one second step (a passkey and an authenticator app). | `/self-hosting/security-checklist/#sign-in-settings` | not built |
| 4 | (a)(2)(iii) Ending a session after a set time without activity | Addressable | Not built. Web sessions and phone tokens last 30 days (`WEB_SESSION_MAX_AGE` in `apps/web/lib/webSessionCookie.ts`; `AUTH_TOKEN_EXPIRY` in `apps/web/lib/jwt-config.ts`). Sessions do end early on a password change or reset, on denial of the account, and when an admin signs an account out of its phones (`apps/web/lib/webSessions.ts`, `apps/web/lib/sessionToken.ts`, `apps/web/app/api/admin/POST/sign-out-phones/route.ts`). One part does end when idle: the phone's admin area closes after 30 minutes without use, and after 24 hours at most (`ADMIN_INACTIVITY_MS`, `ADMIN_SESSION_LENGTH_MS` in `apps/mobile/src/utils/adminSession.ts`); the person stays signed in to the app. | Decide and document your alternative: screen locks with a short timeout on every computer and phone, device passcodes, and a rule to sign out on shared computers. | `/developers/auth-and-sessions/`, `/leadership/data-and-privacy/#on-staff-phones` | not built |
| 5 | (a)(2)(iv) Encrypting stored data: the copy on staff phones | Addressable | The phone database is encrypted (SQLCipher). Its key is made on the phone and kept in the Keychain or Keystore, readable only on that phone while it is unlocked (`apps/mobile/src/services/EncryptionKeyManager.ts`, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`). Sign-in tokens are kept in the Keychain or Keystore too (`apps/mobile/src/services/TokenStorage.ts`). | Require a passcode on every phone. Have staff report a lost phone at once, then deny the account or sign it out of its phones. | `/leadership/data-and-privacy/#on-staff-phones` | pass |
| 6 | (a)(2)(iv) Encrypting stored data: passwords and stored secrets on the server | Addressable | Passwords are stored hashed with bcrypt (`bcrypt.hash` in `apps/web/app/api/auth/signup/route.ts` and the reset and change routes). Authenticator-app secrets are encrypted with AES-256-GCM under `TOTP_ENCRYPTION_KEY` (`apps/web/lib/totp.ts`). The OpenEMR connection's key and sign-in are encrypted the same way under `FHIR_CONNECTION_KEY` (`apps/web/lib/fhir/secrets.ts`). The admin sign-in signing key is stored encrypted (`apps/web/lib/oidc-signing-key.ts`). FHIR API tokens are stored as hashes (`apps/web/lib/fhir/api/auth/token.ts`). | Generate each secret yourself, keep it in a password manager, and rotate after a suspected leak. | `/self-hosting/security-checklist/#secrets` | pass |
| 7 | (a)(2)(iv) Encrypting stored data: backups made in the admin dashboard | Addressable | A backup is encrypted only when the admin types a passphrase of at least 12 characters: AES-256-GCM with a key from PBKDF2, 600,000 rounds (`packages/shared/src/backup/encryption.ts`; `shouldEncrypt` in `apps/web/app/api/admin/POST/backups/upload/route.ts`). Without a passphrase the backup is a plain `.json` file in the same file storage. | Always set a passphrase. Keep the passphrase somewhere other than the backup. Keep a copy of each backup off the server. | `/self-hosting/backups/` | pass |
| 8 | (a)(2)(iv) Encrypting stored data: the server's database and file storage | Addressable | Firstline does not encrypt the PostgreSQL database or the stored files (photos, documents, voice notes, licences) itself. The compose files start PostgreSQL and the file storage on plain volumes (`postgres-data` in `docker-compose.yaml`; `rustfs_data` in `docker-compose.object-storage.yml`), and uploads set no storage-side encryption (`apps/web/lib/storage/storage-service.ts`). The docs do not yet tell hosts to encrypt disks. | Turn on disk or volume encryption on the server, or use a host and a storage provider that encrypt at rest, and say so in your risk assessment. If you decide against it, write down why and what you do instead. | `/self-hosting/provision-server/`, `/services/object-storage/` (neither covers this yet) | organization |
| 9 | (b) Recording activity: what leaves a record | Required | In the database: chart opens on web and phone, chart exports, 24-hour looks with reasons, looks ended early, and patient deletions (`chart_access_log`, written by `recordChartAccess` in `apps/web/lib/patient/chartAccessRecord.ts`; append-only by a trigger in `apps/web/db/migrations/chart_access_log_append_only.sql`; kept 6 years unless the organization picks another period). Account changes: approvals, denials, account type and specialty requests and decisions, two-step changes, password changes, phones signed out, mission membership (`user_profile_logs`, for example `apps/web/lib/account/denyAccounts.ts`). Note edits with editor and time (`note_edits` in `apps/web/db/schema/notes.ts`). Exports, imports, sends to OpenEMR, connection changes, API client and command-line key changes (`data_exchange_log`, for example `apps/web/lib/fhir/export/log.ts`). Requests by outside systems, as counts (`fhir_api_usage`). Tries at prescription links (`rx_order_access_attempts`). Who made and who restored each backup (`created_by`, `restored_by` in `apps/web/db/schema/backups.ts`). Anesthesia record entries with author and device, struck rather than edited (`apps/web/db/schema/anesthesia.ts`). Admins read the chart record in **Chart Access Record**, filtered or as CSV (`apps/web/app/api/admin/GET/chart-access/route.ts`). | Name who reviews these records and how often (45 CFR 164.308(a)(1)(ii)(D)). Choose the retention period. Keep server and proxy logs as well. | `/developers/audit-and-logging/`, `/admin/` (Chart Access Record) | pass |
| 10 | (b) Recording activity: what leaves no record | Required | Not built: a history of sign-ins, successful or failed (only the time of the last sign-in is kept, `last_login` in `apps/web/db/schema/users.ts`). A record of who changed a patient's details or list items (the table `chart_changes` exists in `apps/web/db/schema/chartChanges.ts`, but nothing writes to it yet). A record of reading outside the chart screen: patient lists, search, messages, and charts read on a phone beyond the chart-screen opens the phone reports. A screen for the data exchange log (SQL only). Alerts on unusual activity. | Cover these with your own measures where you need them: proxy and container logs for sign-ins, and a regular review of the records in row 9. | `/developers/audit-and-logging/` | not built |
| 11 | (c)(1) Protecting records from improper change or destruction, with (c)(2) a way to show they were not altered | (c)(2) Addressable | Finished notes keep an edit history (`note_edits`). Anesthesia entries are never edited: a wrong one is struck and a correction points at it (`apps/web/db/schema/anesthesia.ts`). The record of chart access refuses changes at the database (trigger above). Only admins delete a patient for good, or the care-team lead when an admin allows it; default off (`apps/web/lib/patient/patientDeletion.ts`). A deploy refuses migrations that drop or rename data (`RISKY_PATTERNS` in `apps/web/scripts/check-migrations.ts`). An encrypted backup carries an authentication tag, so a changed file fails to open (`BACKUP_AES` in `packages/shared/src/backup/encryption.ts`). A restore shows a preview per table first, and the destructive mode asks for a typed confirmation. | Limit who has admin rights and who can reach the database and the server. Keep backups off the server and test a restore. | `/self-hosting/backups/`, `/admin/danger-zone/`, `/self-hosting/updating/` | pass |
| 12 | (c)(2) A way to show records were not altered: chart records themselves | Addressable | Not built: no electronic signature or checksum over chart records. A change made outside the app (directly in the database) is not detected by Firstline. | Rely on database access controls, backups and your review of who holds server access; document that choice. | `/self-hosting/security-checklist/#network` | not built |
| 13 | (d) Checking that a person or system is who they claim | Required | People: a password, plus optional second steps: authenticator app, passkey, or approval in the staff Telegram bot (`authorize` in `apps/web/lib/auth.ts`; `apps/web/lib/signInSecondStep.ts`; `apps/web/app/api/auth/webauthn/`; `apps/web/lib/confirmations/signIn.ts`). An account with an authenticator app is always asked for its code. For everyone else a second step is asked only when `REQUIRE_2FA_LOGIN` is `true`; it is off unless set (`apps/web/lib/featureFlags.ts`). Wrong authenticator codes are limited to 5 in 15 minutes (`apps/web/lib/totpAttempts.ts`). Every request re-reads the account, so a denial or a removed admin right applies at once (`apps/web/lib/dal.ts`). Systems: FHIR API clients sign each token request with their own key and get a short-lived token (`apps/web/lib/fhir/api/auth/token.ts`); command-line keys are paired per machine and expire (`apps/web/lib/cli/keys/store.ts`); Firstline's own services share a service key compared in constant time (`apps/web/lib/constantTimeEqual.ts`). | Set `REQUIRE_2FA_LOGIN=true`. Set rules for passwords and for who may approve accounts. Revoke keys and clients you no longer use. Two-step sign-in is planned to be on by default for new installs once recovery exists: re-check after `feat/2fa-recovery-port`. | `/self-hosting/security-checklist/#sign-in-settings`, `/command-line/keys/`, `/openemr/api/` | pass |
| 14 | (e)(2)(i) Detecting changes to data while it is sent | Addressable | Firstline relies on HTTPS for this and does not end TLS itself: the web app, sync and storage sit behind your reverse proxy, which holds the certificates. Inside the server, services talk over the private Docker network without TLS (for example `sslmode=disable` and `http://notifications-server:8080` in `docker-compose.yaml`). Not end-to-end encrypted: the server, Telegram and Apple can read what passes through them. | Serve every address over HTTPS only, with valid certificates, and keep internal ports closed at the provider firewall. Check the result from outside. | `/self-hosting/domains/`, `/self-hosting/security-checklist/#network` | organization |
| 15 | (e)(2)(ii) Encrypting data while it is sent | Addressable | Same as row 14: HTTPS through your proxy. Seen on Firstline's own demo server on 23 Dec 2026 (it is not your install): `HEAD http://demo.firstline.care/` answered `308` to `https://`, and `https://demo.firstline.care/api/health` answered `200` over TLS 1.3. Messages to patients go through Telegram's servers, and bot chats are not end-to-end encrypted. Video and audio of calls pass through your own LiveKit server. | As row 14. Decide whether Telegram is acceptable for your patients and your law, and tell patients what it means. | `/leadership/data-and-privacy/`, `/leadership/how-patients-reach-you/` | organization |

## Table 2: parts of 45 CFR 164.308 and 164.310 that software can only support

These are administrative and physical safeguards. They are yours. The rows show where the software
helps and where it does not.

| # | Rule item | Marked | What Firstline does | What your organization must do | Where to look | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 16 | 164.308(a)(7)(ii)(A), (B) Backup copies and restoring lost data | Required | An admin can export database records to a backup file and restore from one, with a preview per table (`apps/web/lib/backup/backupGenerator.ts`, `apps/web/lib/backup/restoreService.ts`). | Write the backup and recovery plan. Keep copies off the server. Test a restore on a spare server. | `/self-hosting/backups/` | pass |
| 17 | 164.308(a)(7)(ii)(A), (B), (D) Backups: schedule, files, restore tests | Required; (D) addressable | Not built: backups on a schedule, media files inside a backup (photos, documents, voice notes stay in file storage), a second location, and a record of restore tests. | Schedule PostgreSQL dumps and a copy of the file storage bucket to somewhere off the server, as the backups page describes. | `/self-hosting/backups/#recommended-extra-backups` | not built |
| 18 | 164.308(a)(5)(ii)(C) Watching sign-in attempts | Addressable | Not built: no list of sign-in attempts and no report of failed ones (see row 10). | Watch sign-ins another way (proxy logs), or document why not and what you do instead. | `/self-hosting/security-checklist/#logs` | not built |
| 19 | 164.308(a)(5)(ii)(D) Creating, changing and protecting passwords | Addressable | New passwords need at least 8 characters and a number (`newPasswordProblem` in `packages/shared/src/user/password.ts`). Passwords are stored hashed (row 6). Changing or resetting a password ends the account's other sessions (`apps/web/app/api/user/change-password/route.ts`). Reset codes and wrong current passwords are limited (`apps/web/lib/verificationCodeLimit.ts`, `apps/web/lib/passwordChangeLimit.ts`). No expiry, no history and no check against known leaked passwords. | Set your own password rules and teach them. Prefer passkeys or an authenticator app on top (row 13). | `/self-hosting/security-checklist/#sign-in-settings` | pass |
| 20 | 164.308(a)(3)(ii)(C), (a)(4)(ii)(C) Giving, changing and ending a person's access | Addressable | Admins approve and deny accounts, add and remove admins, decide account type and specialty requests, and sign an account out of its phones; each is recorded with who and when (`apps/web/lib/account/approveAccounts.ts`, `apps/web/lib/account/denyAccounts.ts`, `apps/web/app/api/admin/POST/sign-out-phones/route.ts`). A denial applies on the account's next request and stops its command-line keys. | Have a joiner and leaver procedure, and review the account and admin lists regularly. | `/admin/users/`, `/self-hosting/security-checklist/#accounts` | pass |
| 21 | 164.308(a)(3)(ii)(C) Ending access: removing an account | Addressable | Not built: deleting a staff account. Denying an account stops it but keeps it and its details (`docs/features/account-deletion-plan.md`: planned, nothing built). | Deny accounts of people who leave. | `/admin/users/` | not built |
| 22 | 164.308(a)(1)(ii)(D) Reviewing records of system activity | Required | The **Chart Access Record** admin section lists chart opens, exports, looks and deletions, filtered by person, patient and date, or as CSV (`apps/web/lib/patient/chartAccessQuery.ts`). Each person sees their own profile log; admins see anyone's. | Do the review, on a schedule, and keep a note that you did. | `/admin/`, `/developers/audit-and-logging/` | pass |
| 23 | 164.310(d)(2)(i), (ii) Data on phones when a phone changes hands | Required | A different person or a different server starts from an empty phone database; signing out can remove the phone's patient data (`apps/mobile/src/services/LocalDataGuard.ts`). A clinician's phone holds only the charts that clinician may open, and a chart leaves the phone when that ends (`apps/powersync-server/config/sync-rules.yaml`). | Make staff sign out and remove data before a phone is sold, repaired or handed on. | `/leadership/data-and-privacy/#on-staff-phones`, `/clinicians/mobile-app/#signing-out` | pass |
| 24 | 164.310(d) Removing a lost phone's copy from the server side | Required and addressable parts | Not built: a remote wipe. Denying an account or signing it out of its phones ends its sessions; the encrypted copy stays on the phone until someone signs out with removal, another person signs in, or the app is deleted. | Use device management or the phone maker's remote erase for phones that hold patient data. | `/leadership/data-and-privacy/#on-staff-phones` | not built |
| 25 | 164.310(d)(1), (2) Server disks, backup media and hardware | Required and addressable parts | Nothing: this is hardware and hosting. | Disposal, re-use and tracking of disks and media, yours or your host's. Ask your host how it wipes disks. | "Choosing where to host" below | organization |
| 26 | The rest of 164.308 and 164.310 (risk analysis, security officer, training, sanctions, incident response, contingency planning, evaluation, agreements with business associates, facility and workstation rules) | Required and addressable parts | Nothing. This mapping and the docs pages are inputs you can cite. | All of it. | `/leadership/status-and-limits/`, `/leadership/data-and-privacy/` | organization |

## Choosing where to host

Firstline is software you run. The project and its developer do not host, receive or hold your
patient records, so hosting does not make Firstline your business associate or your processor. The
company that runs your server usually is one. The developer is open to helping an organization
think through the choice of a host; this page recommends no named host.

Ask a hosting company:

- **In the United States:** will you sign a business associate agreement that covers this server,
  its backups and its storage (45 CFR 164.308(b))? Get it signed before any patient data goes in.
- **In the European Union:** will you sign a data processing agreement (GDPR Article 28)? In which
  country is the server, and where are backups and support staff? If anything is outside the EU or
  EEA, on what basis is the transfer made (GDPR Chapter V)?
- **Everywhere:** are disks and backups encrypted at rest, and who holds the keys (row 8)? How are
  disks wiped when the server is given up (row 25)? Who at the host can reach the server? Does the
  host tell you about a breach, and how fast?

The same questions apply to an outside file storage provider, to your email provider if you set up
email, and to anyone who administers the server for you.

## The proposed update of the Security Rule

HHS published a notice of proposed rulemaking on 6 January 2025 (90 FR 898, RIN 0945-AA22); comments
closed on 7 March 2025. Status on 23 December 2026: not final. The Federal Register lists only the
proposed rule under that number, and the eCFR text of 164.312 (issue of 18 December 2026) is still
the text mapped above. The most recent regulatory agenda entry we could read on reginfo.gov files it
under long-term actions with "07/2027" as the date for final action; that is a planning date, not a
commitment, and later agenda entries were not found. If the proposal were finalized as written, it
would change the rows above as follows: the difference between required and addressable would go,
with nearly every item required (rows 4, 5 to 8, 11, 12, 14, 15); data would have to be encrypted
at rest and when sent, with few exceptions (row 8 would stop being a choice); multi-factor
authentication would be required (row 13: `REQUIRE_2FA_LOGIN` on, and row 3 becomes urgent);
automatic logoff and a lockout after a number of failed sign-ins would be required technical
controls (rows 4 and 18); activity records would have to cover creating, reading, changing and
deleting, in real time, with alerts (row 10); backups would have to be no more than 48 hours old
with a monthly restore test (row 17); and vulnerability scans every six months and a penetration
test every twelve months would be required (not built: no scan runs on each change, and no
independent test has been done).

## Not covered here

- Open items that could help someone get at data are not listed in this draft. They are counted in
  the assessment's totals and tracked privately until fixed.
- 45 CFR 164.314 (agreements) and 164.316 (policies and documentation) are the organization's.
- The phone app was read as source code; no built app was tested.

## Sources

Fetched on 23 Dec 2026.

- 45 CFR 164.312, 164.308, 164.310 and 164.306: eCFR, issue date 18 Dec 2026, read through the
  eCFR's own data service:
  `https://www.ecfr.gov/api/versioner/v1/full/2026-12-18/title-45.xml?part=164&section=164.312`
  (and `164.308`, `164.310`, `164.306`). Reading address:
  `https://www.ecfr.gov/current/title-45/section-164.312`.
- The proposed rule: Federal Register, document 2024-30983, 90 FR 898,
  `https://www.federalregister.gov/documents/2025/01/06/2024-30983/hipaa-security-rule-to-strengthen-the-cybersecurity-of-electronic-protected-health-information`
  (full text read from
  `https://www.federalregister.gov/documents/full_text/text/2025/01/06/2024-30983.txt`).
- Its status: Federal Register search by regulation number,
  `https://www.federalregister.gov/api/v1/documents.json?conditions%5Bregulation_id_number%5D=0945-AA22&order=newest&per_page=20`
  (one result, the proposed rule); and the regulatory agenda entry,
  `https://www.reginfo.gov/public/do/eAgendaViewRule?pubId=202510&RIN=0945-AA22`.
- HHS fact sheet on the proposal (page last reviewed 27 Dec 2024):
  `https://www.hhs.gov/hipaa/for-professionals/security/hipaa-security-rule-nprm/factsheet/index.html`.
- GDPR articles named in the hosting note: see `gdpr-mapping.md`, Sources.

Checked at commit bf9d19c3 on 23 Dec 2026
