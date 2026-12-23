# "What exists today", re-checked (draft)

The table "What exists today" in `docs/features/compliance-plan.md` was written from the `openemr`
branch on 15 Dec 2026. Each row is re-checked here on `main` at commit `bf9d19c3` (23 Dec 2026) by
reading the code. Result per row: **unchanged**, **changed** (how), or **gone**.

Summary: 14 rows. 10 unchanged, 4 changed (rows 3, 6, 8, 10), 0 gone.

| # | Area | The plan's row | Result | What the code shows now | Where |
| --- | --- | --- | --- | --- | --- |
| 1 | Accounts | One account per person; an admin approves each sign-up and can deny it later | unchanged | Unique email per account. An unapproved or denied account gets no session on its next request. A denial also ends the account's phone sessions. | `email … unique()` and `authorized` in `apps/web/db/schema/users.ts`; `applyCurrentAccountState` in `apps/web/lib/dal.ts`; `nextTokenVersion` in `apps/web/lib/account/denyAccounts.ts` |
| 2 | Roles | Doctor and Triage accounts, plus a separate admin list | unchanged | The database still stores two account words, `Doctor` and `Triage`, and admins are a separate table. New since the plan, without changing the row: code reads the words only through `isClinician()` and `isTriage()` (a rename to "Clinician" is prepared), and an account of an unknown type opens no chart. | `account_type` enum in `apps/web/db/baseline/schema.sql`; `packages/shared/src/user/accountTypes.ts`; `admins` |
| 3 | Chart access | A chart opens for the patient's care team and matching specialties; others are asked to join | changed | Admins and triage accounts open every chart. A clinician opens charts of their care team and specialties; for any other chart they can join the care team or start a 24-hour look with a reason, which an admin can end early. Every open is recorded (row 10). A clinician's phone now holds only the charts that clinician may open; before, every chart went to every phone. | `evaluateChartAccess` in `packages/shared/src/care-team/chart-access.ts`; `packages/shared/src/care-team/chart-look.ts`; `apps/web/lib/patient/chartAccessDb.ts`; `apps/web/lib/patient/chartLooks.ts`; `apps/powersync-server/config/sync-rules.yaml` |
| 4 | Passwords | Stored hashed (bcrypt) | unchanged | Also: a new password needs at least 8 characters and a number. | `bcrypt.hash` in `apps/web/app/api/auth/signup/route.ts`, `apps/web/app/api/user/change-password/route.ts`, `apps/web/app/api/auth/forgot-password/reset-password/route.ts`; `newPasswordProblem` in `packages/shared/src/user/password.ts` |
| 5 | Two-step sign-in | Authenticator app and passkeys; authenticator secrets are encrypted (AES-256-GCM) | unchanged | The row leaves out one second step that exists: approval in the staff Telegram bot. Two-step sign-in for everyone is still off unless `REQUIRE_2FA_LOGIN` is set. Recovery codes and an admin reset are not on `main` (re-check after `feat/2fa-recovery-port`). | `apps/web/lib/totp.ts`; `apps/web/app/api/auth/webauthn/`; `apps/web/lib/confirmations/signIn.ts`; `apps/web/lib/featureFlags.ts` |
| 6 | Admin sign-in | Optional single sign-on (Zitadel) | changed (wording) | Zitadel is not how anyone signs in to Firstline itself. It puts single sign-on in front of the admin consoles (the database browser and the storage console); admins sign in there with their Firstline account, with the web app as the identity source. | `apps/auth/`; `docker-compose.auth.yml`; `apps/web/lib/oidc-provider.ts`; `apps/web/app/api/oidc/`; `apps/docs/content/docs/services/auth.mdx` |
| 7 | Phone storage | Encrypted database (SQLCipher). The key stays in the phone's secure storage, this device only, available only while unlocked | unchanged | Also: sign-in tokens are kept in the Keychain or Keystore, this device only. | `WHEN_UNLOCKED_THIS_DEVICE_ONLY` in `apps/mobile/src/services/EncryptionKeyManager.ts`; `apps/mobile/src/services/TokenStorage.ts` |
| 8 | Backups | Encrypted with a password (AES-256-GCM, PBKDF2 with 600,000 rounds) | changed (wording) | Encrypted only when the admin gives a passphrase (12 characters or more). Without one the backup is a plain `.json` file in the same file storage. The algorithm and rounds are as the row says. | `BACKUP_KDF`, `BACKUP_MIN_PASSPHRASE_LENGTH` in `packages/shared/src/backup/encryption.ts`; `shouldEncrypt` in `apps/web/app/api/admin/POST/backups/upload/route.ts`; `apps/docs/content/docs/self-hosting/backups.mdx` |
| 9 | In transit | HTTPS through the reverse proxy. Not end-to-end encrypted | unchanged | Services inside the server talk over the private Docker network without TLS. | `apps/docs/content/docs/self-hosting/domains.mdx`; `apps/docs/content/docs/leadership/data-and-privacy.mdx` ("Not end-to-end encrypted"); `sslmode=disable` in `docker-compose.yaml` |
| 10 | Records of actions | Profile changes, note edits, data exchange, FHIR API use | changed | A record of chart access now exists: chart opens on web and phone, exports, 24-hour looks with reasons, looks ended early and patient deletions; append-only; admins read it in **Chart Access Record** or as CSV. The plan's finding F5 ("opening a chart leaves no record") no longer holds. Still without a record: sign-ins, and changes to a patient's details (the table `chart_changes` exists; nothing writes to it yet). | `apps/web/db/schema/chartAccess.ts`; `recordChartAccess` in `apps/web/lib/patient/chartAccessRecord.ts`; `apps/web/db/migrations/chart_access_log_append_only.sql`; `apps/web/app/api/admin/GET/chart-access/route.ts`; `apps/web/db/schema/chartChanges.ts`; first commit `73300cfd` (21 Dec 2026) |
| 11 | Consent | Patient consents and staff agreements are stored with versions of the texts | unchanged | | `patient_consents`, `user_agreements`, `legal_document_versions` in `apps/web/db/schema/organization.ts`; written in `apps/web/lib/org/legal.ts` |
| 12 | Outside systems | The FHIR API is off until an admin registers a system, read-only, and rate-limited | unchanged | Every path answers 404 while no unrevoked client exists; each request checks its own token; patient data can only be read. | `apiIsOn` in `apps/web/lib/fhir/api/guard.ts`; `apps/web/app/api/fhir/[[...path]]/route.ts`; `apps/web/lib/fhir/api/router.ts`; `RATE_PER_MIN` in `apps/web/lib/fhir/api/constants.ts` |
| 13 | Updates | A deploy gate refuses migrations that drop or rewrite data | unchanged | | `RISKY_PATTERNS` in `apps/web/scripts/check-migrations.ts` |
| 14 | Secrets | Each install generates its own; the checklist covers rotation | unchanged | The compose file takes generated values from the installer's platform; the checklist lists each secret and what rotating it does. | `SERVICE_PASSWORD_*` in `docker-compose.yaml`; `apps/docs/content/docs/self-hosting/security-checklist.mdx` ("Secrets") |

Rows marked "changed (wording)" (6 and 8): the code may be as it was on 15 Dec; the plan's sentence
does not match what the code does. Rows 3 and 10 changed in the code since the plan.

## The plan's findings that the same reading touches

| Finding | Result | What the code shows now | Where |
| --- | --- | --- | --- |
| F5 Records of who did what; opening a chart leaves no record | changed | See row 10. | as row 10 |
| F6 Web sessions set no lifetime of their own; phone tokens last 30 days; no sign-out after inactivity | unchanged, confirmed | 30 days for both; no idle sign-out. New: a password change or reset ends the account's web sessions; the phone's admin area closes after 30 minutes without use. | `authOptions.session` in `apps/web/lib/auth.ts` (no `maxAge`); `WEB_SESSION_MAX_AGE` in `apps/web/lib/webSessionCookie.ts`; `AUTH_TOKEN_EXPIRY` in `apps/web/lib/jwt-config.ts`; `apps/web/lib/webSessions.ts`; `ADMIN_INACTIVITY_MS` in `apps/mobile/src/utils/adminSession.ts` |
| F7 Two-step sign-in is optional until `REQUIRE_2FA_LOGIN` is set | unchanged | | `apps/web/lib/featureFlags.ts` |
| F8 Every patient syncs to every staff phone | changed | A clinician's phone holds only the charts that clinician may open. Triage and admin phones hold every chart. Every phone holds the patient list (names, status, priority, specialties). | `apps/powersync-server/config/sync-rules.yaml`; `apps/docs/content/docs/leadership/data-and-privacy.mdx` ("On staff phones") |
| F14 Encrypting the server's database and file storage on disk looks left to the host | confirmed | Firstline does not encrypt either itself; the docs do not mention disk encryption. | `postgres-data` in `docker-compose.yaml`; `rustfs_data` in `docker-compose.object-storage.yml`; `apps/web/lib/storage/storage-service.ts` |
| F1 The site claims HIPAA compliance | changed (already tracked as done in the plan) | No "HIPAA" text left in `apps/site` (only a component's file name). `GET https://firstline.care/about` on 23 Dec 2026 holds no "hipaa"; `GET https://firstline.care/.well-known/security.txt` answers 200 as text. | `apps/site/components/aboutPage/` |
| F12 The proposed HIPAA rule is not final | unchanged, confirmed from official sources | Details and sources in `hipaa-technical-safeguards.md`. | |

## Sources

- The plan: `docs/features/compliance-plan.md` on branch `docs/compliance-plan` (worktree read on
  23 Dec 2026).
- The code: `main` at the commit below, read-only.
- Two requests to `https://firstline.care` (row F1), 23 Dec 2026.

Checked at commit bf9d19c3 on 23 Dec 2026
