# Account deletion: plan

Status: draft, nothing built. No branch yet.

## Goal

A staff member can delete their own account from inside the phone app and the web app, on their
organization's server. Their sign-in and personal details go. The patient records they wrote stay,
under their name, because the organization has to keep them.

## Why this is needed

- The app has a sign-up screen (`apps/mobile/src/screens/signup`). Apple then requires deletion
  inside the app. Our own page says so and says it's missing
  (`apps/docs/content/docs/publishing/store-review.mdx`, "Account deletion").
- Nothing like it exists. A search of `apps/` on 14 Dec 2026 for delete-account, deleteAccount and
  "account deletion" found only that docs page. No route deletes a `users` row; the only
  `db.delete(users)` calls are in two test scripts.
- The built-in privacy text already promises it by email: "Users may request deletion of their data
  by contacting …" (`packages/shared/src/legal-content/privacy-policy.ts`), and the staff template
  says "ask us to delete your information, unless we must keep it for patient records or by law"
  (`packages/shared/src/legal-content/templates/staff.ts`).

### What exists today that is near it

| What | Where | What it does | Why it isn't deletion |
| --- | --- | --- | --- |
| Deny a user | `apps/web/app/api/admin/POST/deny-users`, `deny-existing-users` | Sets `authorized = false` and a denial date; disconnects the staff bot | The account and everything on it stay |
| Remove an admin | `admin/POST/admin-mgmt-remove`, `admin/management` (DELETE) | Deletes the `admins` row | The user row stays |
| Delete a patient | `admin/patients/delete`, `patient/[id]/delete` | Deletes a patient, their files and Telegram thread | About patients, not accounts |
| Remove a passkey, a push device, a profile photo, the Telegram link | `auth/webauthn/passkeys/[id]`, `user/device-token`, `user/delete-photo`, `staff-bot/link` | One item each | Pieces of an account |
| Profile screens | `apps/mobile/src/screens/user-profile`, `apps/web/app/my-profile` | Edit profile, sign out | No delete |

### What Apple asks (read 14 Dec 2026)

Sources: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), section
5.1.1(v), and
[Offering account deletion in your app](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
(now forwards to `developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion`).

| Apple says | What this plan does |
| --- | --- |
| "If your app supports account creation, you must also offer account deletion within the app." (5.1.1(v)) | **Delete account** on the profile screen and in the waiting room (Phase 3) |
| "Make the account deletion option easy to find in your app. Typically, it's included in the app's account settings." | Last row of the profile screen, no menu to dig through |
| "Offer to delete the entire account record, along with associated personal data. You may include additional options, but only offering to temporarily deactivate or disable an account is insufficient." | The account is erased, not switched off (D1, D2). Denying a user is not offered as a substitute |
| "Deleting an account removes the account from the developer's records, along with any data associated with the account that the developer isn't legally required to maintain." | Personal data goes. Clinical records and audit trails stay (D5) |
| "If you're legally required to retain some user information, let people know what information will and won't be retained." | The confirm screen lists both, with counts (D15) |
| "Apps in highly regulated industries, as described in App Review Guideline 5.1.1(ix), may use additional customer service flows to confirm and facilitate the account deletion process." 5.1.1(ix) names healthcare. | We don't need one for ordinary accounts. The last admin is the one case that needs another person (D8) |
| "You may add steps to verify the identity of the person making the request, and to confirm that they want to delete the account … However, apps that make it unnecessarily difficult for someone to delete their account will not pass review." | One password (or code) entry and one confirm button (D7) |
| "If your process for account deletion is manual or otherwise takes a reasonable amount of time to complete, this is acceptable. Inform the person how long it will take … and provide a confirmation when the deletion is complete." | Ours is immediate. We still send a confirmation (D15). A waiting period stays possible (Q1) |
| "If people need to visit a website to finish deleting their account, include a link directly to the page …" | Not needed: the app finishes it |
| "Everyone should be able to delete their accounts, regardless of where they're located." | No country checks |
| "Follow applicable legal requirements for storing and retaining user account information … check with your legal counsel." | Each organization runs its own server and answers for its own law. The docs say so (Phase 2) |

## Outcome we want

- Anyone who can sign in to the app can delete their account there: waiting for approval, denied,
  approved, or admin.
- After the confirm, the account can't sign in anywhere, on any device, by any method.
- Notes, orders, prescriptions and messages the person wrote are unchanged and still show who wrote
  them.
- The phone holds no patient data and no sign-in afterwards.
- The same works in the web app.
- Admins are told, and see which patients lost their lead.
- Restoring a backup doesn't bring a deleted account back to life on that server.

## Non-goals

- **No patient deletion.** Patients are not app users: they have no account and no password, and
  reach staff through Telegram. Deleting a patient's record already exists for admins and stays as
  it is.
- **No waiting period or undo** in this plan (Q1). It's listed under Later.
- **No admin approval step** (Q3).
- **No "download my data" export** before deleting. Later.
- **No rewriting of backups** already made (D10, Q10).
- **No retention settings per organization**, for example keeping licence documents of former
  staff for some years. The rule is the same on every server: clinical records and audit trails
  stay, the rest goes.
- **No central deletion.** Firstline can't delete an account on an organization's server. The
  person does it there, or asks that organization.
- **No deleting other people's accounts from the phone.** Admins do that on the web at first.
- **No Android-specific work** beyond what the shared code gives.

---

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The schema has 72 tables. 46 of them hold 56 foreign keys to `users.id`: 25 cascade, 20 have no delete rule, 11 set null. | `apps/web/db/schema/*.ts` | A plain `DELETE` is refused as soon as the person wrote anything. 8 of the 20 are NOT NULL (messages, med orders, backups and others), so they can't be emptied either. |
| F2 | 15 more tables point at a user without a foreign key: `rx_orders`, `telegram_messages`, `telegram_threads`, `notifications`, and the 11 `oidc_*` tables (JSON payloads). | same | The database won't clean these up. Code has to (D4). |
| F3 | Clinical rows carry the author's name as text next to the id: `notes.author_name`, `note_edits.editor_name`, `med_orders.prescribing_dr`, `rx_orders.prescribing_dr`, `internal_messages.sender`. Orders also carry `dr_email`, and `patients.triaged_by` holds a name and an email. | same | Records stay readable without the account. The emails inside them are the personal data to decide on (Q7). |
| F4 | Three account states live in one column: `authorized` is null (waiting), false (denied), true (approved). Admins are a row in `admins`. | `db/schema/users.ts`, `admins.ts` | Deletion must work in all of them. |
| F5 | A waiting or denied person can sign in on the phone (they land in the waiting room) but not on the web. 8 routes accept such a session (`allowPending`). | `app/api/auth/mobile-login/route.ts`, `lib/auth.ts`, `lib/dal.ts` | The delete routes opt in to `allowPending`. The web needs a small page that takes email and password (Phase 2). |
| F6 | Session tokens last 30 days (`JWT_CONFIG.AUTH_TOKEN_EXPIRY`); the sync token lasts 24 hours. `verifySessionFromRequest` re-reads the account on each request. | `lib/jwt-config.ts`, `lib/dal.ts` | A removed or former-staff row is refused at the next request. Ending tokens outright builds on `fix-mobile-auth` (F7). |
| F7 | Branch `fix-mobile-auth` (not merged) adds `users.token_version` and `users.web_session_version`, "sign out of all phones", and migrations `0053` and `0054`. `main` is at `0052`. | `~/ws/firstline-emr-fix-mobile-auth` | Phase 1 raises both versions. It should start after that branch merges (Q8). No migration numbers in this plan. |
| F8 | Sign-in methods on an account: password, authenticator (`totp_credentials`), passkeys (`passkey_credentials`), security questions, the staff Telegram bot link (`staff_bot_links`, `staff_bot_link_tokens`), push devices, and sign-ins handed to other tools through the built-in OIDC provider (`lib/oidc-provider.ts`). | schema, `app/api/oidc` | D6 lists each. All but OIDC already cascade. |
| F9 | Sign-out on the phone removes tokens and disconnects sync, and keeps the local database. Only a change of organization or person deletes it (`clearLocalData`). | `apps/mobile/src/contexts/AuthContext.tsx`, `services/LocalDataGuard.ts` | Deleting an account must call the clearing path, not the sign-out path (D12). |
| F10 | The phone can hold unsent changes (`countPendingChanges`), with a ready "Send now / Discard" dialogue. | `LocalDataGuard.ts` | Reuse it before deleting. Unsent notes can't be uploaded once the account is gone. |
| F11 | Three sync buckets are chosen by a query on `users` (`user_data`, `reference_data`, `staff_directory`). The admin bucket sends every `users` row to admins' phones. All three `users` data queries name their columns. | `apps/powersync-server/config/sync-rules.yaml` | A new column on `users` reaches no phone unless a rule names it. The rules need one more condition each (D11). |
| F12 | A full backup holds `users`, `admins`, `user_settings` and more, and a restore writes them back, overwriting when told to. The encrypted auth bundle holds passkeys and authenticator secrets. `executeRestore` has 3 callers. | `packages/shared/src/admin/types.ts` (`FULL_MIGRATION_TABLES`), `apps/web/lib/backup/` | A restore brings a deleted account back, sign-in included, unless something remembers the deletion (D10). |
| F13 | A person's own files sit under three prefixes: `user_pictures/<id>_<last name>`, `medical_license/<id>/<specialty>` (older keys are found through `users.medical_licenses`), and `feedback/<id>`. `storageService.deleteByPrefix` exists. | `app/api/user/upload-photo`, `app/api/upload-license`, `app/api/feedback` | Deletable by prefix. Files inside staff messages and patient charts are part of those records and stay. |
| F14 | The web app has no scheduler. The one timed job is called from outside (`telegram-thread/CRON`), and the Go server's ticker only runs where that server is deployed. | `apps/web`, `apps/notifications-server/staffbot.go` | Anything "after N days" needs new machinery. Immediate deletion needs none (D1). |
| F15 | An empty `users` table means "new server": sign-up makes the first account an admin, and the setup routes open. | `app/api/auth/signup/route.ts`, `app/api/setup/*` | The last row in `users` is never removed (D8). |
| F16 | Helpers exist for most of the leaving steps: `leaveThread`, `removeUserFromPatientTelegramThread`, `disconnectStaffBot`, `removeAdmin`. `leaveThread` refuses system groups. | `apps/web/lib/` | Reuse them. System groups need a direct removal. |
| F17 | 100 route files read or write `users`; 25 read it without an id or email filter (a rough grep). | `apps/web/app/api` | A kept row must be shaped so existing filters skip it (D3), with a test instead of 100 edits. Recount in Phase 0. |
| F18 | The demo plan uses shared seeded accounts and blocks changes to the shared account's own profile. | `docs/features/demo-mode-plan.md` | See Coordinating with. Reviewers still need to see deletion work (Q6). |

## Architecture decisions

**D1. Deletion is immediate and self-service.**
The person confirms, and the server finishes in that request. Nobody approves it.
*Rejected:* a waiting period, or an admin approving first. A waiting period needs a timer the web
app doesn't have (F14), and both add a half-deleted state to every screen. Apple allows either,
but says that only switching an account off isn't enough. Kept as Q1 and Q3.

**D2. Two outcomes, decided by the data.**

- **Removed:** nothing that must be kept points at the account (typical for someone waiting or
  denied). The `users` row is deleted.
- **Former staff:** something kept points at it. The row stays as a stub (D3) so records still
  say who wrote them.

The person doesn't choose. The confirm screen tells them which it will be.
*Rejected:* always removing the row (F1: the database refuses, and records lose their author);
always keeping a row (keeps a name with no reason to).

**D3. A former-staff row keeps six things.**
`id`, `first_name`, `last_name`, `account_type`, `created_at`, and the new `deleted_at`. Everything
else on the row is erased: email (replaced by `<id>@deleted.invalid`, since the column must be
unique and not empty), password, specialties, languages, countries, missions, gender, date of
birth, photo, licences, every reset and verification code, and the "created by an admin" fields.
`authorized` becomes false with no denial date, so existing lists of approved, denied and mission
staff already skip it.
*Rejected:* one shared "Former staff" user for everybody (two authors could no longer be told
apart); wiping names inside the records (Q2).

**D4. Every reference to a user is classified in code.**
`apps/web/lib/account-deletion/references.ts` lists each of the 56 foreign keys and each plain
column as *delete*, *keep* or *edit*. A test reads the Drizzle schema and fails when a foreign key
to `users` isn't in the list. Deletion works from this list in both outcomes; it doesn't lean on
database cascades, so both outcomes delete the same things.

**D5. Clinical records and audit trails are never deleted or rewritten.**
Notes, edits, orders, prescriptions, care team history, messages to patients, call consent, and
the logs of what admins did all stay, pointing at the same id. The one edit: email addresses stored
inside them are blanked (Q7).

**D6. Sign-in ends everywhere at once.**

| Method | Handling |
| --- | --- |
| Password, reset codes, admin reset links | Erased with the row |
| Authenticator, passkeys, security questions | Rows deleted. Passkeys in the auth backup bundle: see D10 |
| Staff Telegram bot | One last message ("your account at <org> was deleted"), then `disconnectStaffBot` |
| Push devices | Rows deleted; nothing more is sent |
| Phone and web sessions | Both session versions raised (F7); the row is gone or not approved, so every request is refused |
| Sync token (24 hours) | The account qualifies for no bucket (D11) |
| OIDC sessions, grants and tokens | Rows naming the account deleted from the `oidc_*` tables |
| Zitadel (optional, `apps/auth`) | Confirm in Phase 1 whether it holds a copy of the person. If so, remove it there too |

**D7. Confirm with the password, once.**
The delete request carries the password, or an authenticator code or passkey for people who have
no password. No typing "DELETE", no email round trip, no support request. Five wrong tries in 15
minutes pauses it.

**D8. The last admin can't delete their account, and the last user row is never removed.**
A server with no admin can't approve anyone or be repaired from the app (F15). The screen says why
and links to Admin management. One helper holds the rule; removing an admin uses it too.
*Rejected:* letting the last admin leave anyway (Q5).

**D9. An admin can delete someone else's account. Nobody can stop a deletion.**
For people who can't sign in, and for requests sent by email as the privacy text promises. Same
function, same result, logged with the admin's id, and the person gets the confirmation email.
Admins' accounts are deleted only by their owner. Web only at first.

**D10. Deletions are remembered, without a name or an email.**
Table `account_deletions` keeps the user id, the date, the outcome and counts. After every restore
the server runs the deletion again for each id in it, before the restore reports done. The table
travels inside backups and a restore only ever adds to it.
*Not solved:* backup files already made still hold the person's details until the organization
deletes them, and an older backup restored onto a *new* server brings the account back. The person
is told before confirming, the admin sees a note on such backups, and the docs explain it.
*Rejected:* rewriting old backups (encrypted, downloaded, out of reach).

**D11. Sync: no buckets for a deleted account, no stubs on phones.**

- The three bucket queries on `users` gain `AND deleted_at IS NULL` (F11). A removed row already
  matches nothing.
- The admin bucket's `users` query gains the same condition, so former-staff rows never reach a
  phone.
- No column is added to the mobile schema.

Changing sync rules makes every device download again, which every sync deploy already does.

**D12. The phone clears itself.**
After the server confirms: stop sync, delete the local database and its key, tokens, cached media,
cached server answers and the push registration, then show a short "deleted" screen and return to
the first screen. Separately, the app asks the server about its account on launch and on returning
to the foreground. On `account_deleted` it does the same clearing without asking.

**D13. Files.**
The person's photo, licence documents and feedback attachments are deleted from object storage
(F13). Files that are part of a kept record stay with it. If storage is down, the database part
still completes; the prefixes left over are stored on the ledger row and retried.

**D14. The demo's shared accounts can't be deleted.**
The demo answers "Not available in the demo" at the last step. See Coordinating with.

**D15. Tell the person before and after, and tell the admins.**
Before: what goes, what stays (with counts), the note about backups, "this can't be undone".
After: a screen, and an email to the address the account had. Admins get an in-app notice with the
patients who lost their lead or coordinator.

## Data model

### New: `account_deletions` (web only)

| Column | Notes |
| --- | --- |
| `id` uuid | |
| `user_id` uuid, unique | No foreign key: the row it names may be gone |
| `outcome` varchar(20) | `removed` or `former_staff` |
| `requested_by` varchar(10) | `self` or `admin` |
| `admin_user_id` uuid | Who did it, when an admin did. No foreign key |
| `platform` varchar(10) | `ios`, `web`, `admin` |
| `kept_counts` jsonb | For example `{ "notes": 212, "rx_orders": 40 }`. Numbers only |
| `handover` jsonb | Patient ids that lost a lead or coordinator |
| `files_pending` jsonb | Storage prefixes still to delete (id only, no name). Empty when done |
| `deleted_at`, `reapplied_at` | `reapplied_at` is set when a restore made the server delete again |

No name, no email, nothing typed by the person.

Side lists for this table:

- [ ] Drizzle schema, generated migration, listed in `_journal.json`
- [ ] Baseline regenerated and checked
- [ ] Not in the sync rules or the mobile schema
- [ ] **In** backups (`TABLE_COLUMN_MAPS`, `FULL_MIGRATION_TABLES`); a restore inserts missing rows
      and never truncates or overwrites it
- [ ] Not touched by "Clear Test Data"
- [ ] Classified for the demo reset (wiped), when that plan's table test exists

### Changed: `users`

- `deleted_at` timestamptz, null for every live account. Named by sync rules as a condition only
  (D11), so it reaches no phone.
- A check that a row with `deleted_at` can never be `authorized = true`. As a database constraint
  if the Drizzle version in use can express it; confirm in Phase 0.
- Added to the backup column map, so a newer backup carries the state.

### Every foreign key to `users` (56 columns, 46 tables)

**Delete the rows (24 columns).** Sign-in, devices, preferences, and things only the person owns.

| Group | Columns |
| --- | --- |
| Role and sign-in | `admins.user_id`, `passkey_credentials.user_id`, `totp_credentials.user_id`, `security_questions.user_id` |
| Devices and Telegram | `push_devices.user_id`, `staff_bot_links.user_id`, `staff_bot_link_tokens.user_id`, `staff_confirmations.user_id`, `notification_deliveries.user_id`, `patient_message_notices.user_id` |
| Settings and inbox | `user_settings.user_id`, `user_messages.user_id`, `user_notifications.user_id`, `notification_recipients.user_id`, `user_agreements.user_id` |
| About the person | `user_feedback.user_id`, `user_profile_logs.user_id`, `user_profile_update_requests.user_id`, `user_follow_up_emails.user_id`, `mission_requests.user_id` |
| Staff calls | `calls.initiator_id`, `call_participants.user_id` |
| Memberships and drafts | `telegram_thread_participants.user_id`, `patient_drafts.created_by_id` |

**Keep the rows (31 columns).** They keep pointing at the same id.

| Group | Columns |
| --- | --- |
| Clinical (11) | `notes.author_id`, `notes.attending_physician_id`, `note_edits.editor_id`, `med_orders.dr_id`, `patients.created_by_id`, `patient_care_team.user_id` (ended with `removed_at`), `patient_care_team.assigned_by`, `care_team_conflicts.resolved_by`, `video_call_sessions.started_by_id`, `video_call_sessions.photo_consent_by_id`, `telegram_link_codes.created_by_id` |
| Staff messages (3) | `internal_messages.sender_id`, `internal_message_threads.created_by`, `internal_message_thread_participants.user_id` (marked as left) |
| Missions (3) | `missions.created_by`, `mission_attachments.uploaded_by`, `mission_requests.reviewed_by` |
| What admins did (14) | `backups.created_by`, `backup_restores.restored_by`, `admin_notifications.sender_id`, `admin_setup_checklist.done_by`, `organization_profile.updated_by`, `legal_documents.translation_checked_by`, `legal_documents.updated_by`, `legal_document_versions.published_by`, `patient_intakes.updated_by`, `staff_bot_settings.updated_by`, `user_feedback.reviewed_by`, `user_profile_logs.changed_by`, `user_profile_update_requests.reviewed_by`, `user_follow_up_emails.sent_by_admin_id` |

**Clear the value (1 column).** `patients.coordinator_id`: a current assignment, not history. Set
to null and listed for the admins.

By table: 19 tables only lose rows, 22 only keep them, and 5 do both (`user_feedback`,
`user_profile_logs`, `user_profile_update_requests`, `user_follow_up_emails`, `mission_requests`:
the person's own rows go, rows where they acted on someone else's stay).

### References without a foreign key

| Table | Columns | Handling |
| --- | --- | --- |
| `users` (the row itself) | all | Removed, or reduced to a former-staff row (D3) |
| `rx_orders` | `dr_id`, `prescribing_dr`, `patient_link_sent_by`, `cancelled_by_user_id` | Keep |
| `rx_orders`, `med_orders` | `dr_email` | Edit: blanked (Q7) |
| `med_orders` | `prescribing_dr` | Keep |
| `notes`, `note_edits` | `author_name`, `attending_physician_name`, `last_editor_id`, `last_editor_name`, `editor_name` | Keep |
| `patients` | `triaged_by` (name, email) | Keep the name, drop the email |
| `patients` | `care_team` (current team) | Edit: member removed, through the care team helper |
| `telegram_messages` | `sender`, `sender_id` | Keep: messages to patients |
| `telegram_threads` | `participants` | Edit: id removed. The stored message copies stay |
| `internal_messages`, `internal_message_threads` | `sender`, `participants`, stored message copies | Keep the messages (Q4); id removed from `participants` |
| `care_team_conflicts` | `conflicting_user_ids` | Keep |
| `notifications` | `source_id` | Delete notices about the account itself (sign-up, profile requests). Others stay |
| Other people's `users` rows | `admin_created_by` (id, name, email) | Keep id and name, drop the email |
| `user_profile_update_requests`, `user_follow_up_emails` | reviewer and sender name and email | Keep the name, drop the email |
| 11 `oidc_*` tables | `payload.accountId` | Delete the rows |

The other 10 tables hold no reference to a user (`cpt_codes`, `icd10_codes`, `patient_consents`,
`patient_follow_ups`, `patient_media`, `pending_link_attempts`, `rx_order_access`,
`rx_order_access_attempts`, `telegram_intake_tokens`, `visits`).

## Flows

### Deleting your own account

```
Profile (or waiting room) → Delete account
  phone offline            → "Connect to the internet to delete your account."
  phone has unsent changes → Send now (must finish) | Discard (asked twice) | Cancel      (F10)
GET /api/account/deletion  → what goes, what stays (counts), and anything in the way
  last admin               → explain, link to Admin management; stop                      (D8)
  demo shared account      → "Not available in the demo"; stop                            (D14)
Screen: the two lists, the backups note, a password field  → [Delete my account]
POST /api/account/deletion { password | code | passkey, platform }
  wrong proof              → "That password isn't right." (5 tries per 15 minutes)
  ok                       → 200 { outcome, kept }
Phone: clear everything (D12) → "Your account was deleted" → first screen
Web:   sign out → /auth/account-deleted
```

### What the server does (`eraseAccount`)

```
before  note the email address and Telegram link, for the goodbye messages
1  lock the users row. Refuse: last admin, demo shared account. Already deleted → answer ok
2  count what is kept (D4)
3  leave: care teams (ended, current-team list and patient Telegram threads updated),
   coordinator cleared, staff threads marked as left, system groups
4  delete the "delete" rows, the OIDC rows and the account notices
5  blank the emails kept inside records
6  nothing kept → delete the users row      otherwise → make it a former-staff row (D3)
7  raise both session versions; write the account_deletions row
   ── commit ──
8  delete files; anything that fails stays in files_pending
9  last Telegram message, confirmation email, notice to admins
```

Steps 1 to 7 are one transaction: all of it happens or none of it.

### After a restore

```
executeRestore(...) finishes
  → add ledger rows from the backup that this server doesn't have
  → for each ledger id: run eraseAccount again (it changes nothing when already done)
  → the restore result says "2 deleted accounts were removed again"
```

### A device that still has the account

```
launch / foreground → GET /api/user/check-authorization
  410 { code: "account_deleted" } → clear everything (D12), "This account was deleted", first screen
  anything else                   → as today
```

## Admin and user experience

### Who can do what

| Account | Alone | Needs someone else |
| --- | --- | --- |
| Waiting for approval | Delete from the waiting room; the row is removed | Nothing |
| Denied | Same | Nothing |
| Created by an admin, not confirmed yet | Can't sign in, so can't | An admin deletes it |
| Approved | Delete from the profile; becomes former staff if they wrote anything | Nothing. Admins are told |
| Admin, not the last | Same; the admin role goes too | Nothing |
| The last admin | Can't | Make another admin first, then delete |
| Can't sign in (lost password, left) | Password reset, then delete; or write to the organization | An admin deletes it (D9) |

### Phone

- **Profile:** a **Delete account** row below **Logout**, in the warning colour.
- **Waiting room:** a **Delete my sign-up** link under **Sign Out**.
- **The screen** (same text on the web):
  - *Deleted:* your sign-in (password, authenticator, passkeys, Telegram link), your profile, photo
    and licence documents, your settings and notifications, your feedback.
  - *Kept by <organization>:* the notes, orders, prescriptions and messages you wrote, with your
    name. For example "212 notes, 40 prescriptions".
  - "Backups <organization> already made may still hold your details until they are deleted."
  - "This can't be undone. To use Firstline here again you would sign up again."
  - Password field, **Delete my account**, **Cancel**.
- **It can't:** pause or hide an account, delete on a schedule, or delete while offline.

### Web

- **My profile:** a **Delete account** card at the bottom, same screen as a dialogue.
- **Sign-in page:** when sign-in fails because the account isn't approved, a **Delete this
  sign-up** link leads to `/auth/delete-account` (email, password, the same lists). Answers the
  same way whether or not the email exists.
- **`/auth/account-deleted`:** what happened, and the organization's contact address.

### Admin (web)

- **New Signups, Existing users, Denied users:** a **Delete account…** action per row. The confirm
  names the person and shows the same lists. Not shown on admins' rows.
- **New section "Deleted accounts":** date, by whom, outcome, what was kept (counts), the name for
  former staff (removed accounts show only the date), file clean-up status with **Retry**, and
  the patients waiting for a new lead.
- **Database backups:** backups made before the latest deletion carry a note: "Made before N
  account deletions. Restoring here removes them again. On another server it brings them back."
- **It can't:** undo a deletion, hold one back, or show who a removed account was.

## Edge cases

### Account states

| Case | Handling | Phase |
| --- | --- | --- |
| Waiting or denied, wrote nothing | Row removed; the email can sign up again | 1 |
| Denied after working for a while | Former staff, like anyone who wrote records | 1 |
| The last admin | Refused with the reason (D8) | 1 |
| Two admins delete at the same moment | The admin rows are locked in the transaction; the second is refused | 1 |
| The only user of a server (also its admin) | Refused as the last admin. The docs say how to shut a server down | 1 |
| The last user row, with no admin left | Kept as former staff even if nothing points at it (F15) | 1 |
| Deleted person signs up again with the same email | A new account with a new id, approved again. Old records stay with the former-staff row; the two aren't linked | 1 |
| Delete pressed twice, or the reply is lost | The second call finds the ledger row and answers ok | 1 |
| An admin approves or re-approves a former-staff row by id | Refused by the check on `users` | 0 |
| An admin sends a reset link or an email to a former-staff row | Refused; `sendEmail` skips `.invalid` addresses | 1 |

### Sign-in methods and sessions

| Case | Handling | Phase |
| --- | --- | --- |
| No password on the account (passkey only) | Confirm with a passkey or authenticator code (D7) | 1 |
| A second phone or a browser is still signed in | Refused at its next request; cleared as in D12 | 1, 3 |
| A sign-in is half done (waiting for a code or a Telegram tap) | The row is gone or not approved, so it can't finish; confirmations are deleted | 1 |
| Passkey still saved in the phone's password manager | It no longer works. The "deleted" screen says it can be removed there | 3 |
| Authenticator app still shows the entry | Harmless. Same note | 3 |
| Old bot messages in the person's Telegram | We can't count on removing them (verify against the Bot API). They hold what the person's notice setting allowed | 1 |
| Another tool signed in through OIDC | Its grant and tokens are deleted; it has to sign in again and can't | 1 |
| Someone tries passwords against the delete routes | Same limit as D7, per account and per address | 1 |

### The phone

| Case | Handling | Phase |
| --- | --- | --- |
| Unsent changes on this phone | Sent first, or discarded after two confirms (F10) | 3 |
| Unsent changes on another device | Lost: they can't be uploaded as anyone. The screen warns "you're signed in on N devices" (from `push_devices`) | 3 |
| Offline | The row explains; nothing is queued | 3 |
| In a call | The row is disabled until the call ends | 3 |
| The app is closed right after the server confirms | The launch check sees `account_deleted` and clears then | 3 |
| Server confirmed, clearing fails halfway | Clearing can be run again; it also runs at the next launch | 3 |
| A phone with an older app version | Its tokens stop working. Synced tables empty if it connects while its sync token lasts; the encrypted file stays until the app is updated or removed. The web screen says to remove the app from other devices | 2 |
| Downloaded translation and voice models | Kept: not personal | 3 |
| Recent servers list | Kept: holds no account data | 3 |

### Records and who wrote them

| Case | Handling | Phase |
| --- | --- | --- |
| A screen looks the author up by id | Finds the former-staff row and shows the name | 1 |
| The person was a patient's lead or coordinator | Membership ended, coordinator cleared, patient listed for the admins | 1 |
| Prescriptions they wrote that are still valid | Stay valid. The count is in the admin notice | 1 |
| Scheduled follow-up messages to patients | Still go out: `patient_follow_ups` doesn't record who scheduled them. Known gap | 1 |
| Their notes waiting as unfinished patient drafts | Deleted with the account; the count is on the confirm screen | 1 |
| A one-to-one staff thread | The other person keeps the thread and its history | 1 |
| System groups (by role or specialty) | Removed directly; `leaveThread` refuses these (F16) | 1 |
| A new foreign key to `users` is added later | The Phase 0 test fails until it's classified | 0 |
| Admin phones holding the person in their local `users` table | The row leaves at the next sync (D11) | 1 |

### Backups and restore

| Case | Handling | Phase |
| --- | --- | --- |
| Restore of an older backup on the same server | Deleted again before the restore reports done (D10) | 2 |
| "Replace everything" restore | The ledger isn't truncated; same as above | 2 |
| Restore of the auth bundle (passkeys, authenticator secrets) | Same re-run removes them | 2 |
| Older backup restored onto a new server | The account comes back. Not solvable from here; the backup's note and the docs say so | 2 |
| Backup made after the deletion | Carries the ledger and the former-staff row | 2 |
| Backup files already stored or downloaded | Still hold the person's details. Disclosed before confirming (Q10) | 2 |
| First-run setup from a backup (`setup/restore`) | Goes through `executeRestore`, so the same re-run applies | 2 |

### Files

| Case | Handling | Phase |
| --- | --- | --- |
| Object storage is down | Database part completes; prefixes wait in `files_pending`; **Retry** in the admin section | 1, 2 |
| Licence files stored under the older key shape | Found through `users.medical_licenses` before the row is erased | 1 |
| Photos and voice notes they added to charts or messages | Part of those records; kept | 1 |
| Signed links to the photo that are still valid (up to 24 hours) | Stop working once the file is gone | 1 |

### Demo and review

| Case | Handling | Phase |
| --- | --- | --- |
| A demo visitor taps Delete account | The whole screen shows; the last step answers "Not available in the demo" | 1 |
| A reviewer wants to see a real deletion | The review notes carry a throwaway account that isn't shared (Q6) | 3 |
| A server with sign-up switched off | Deletion is still offered: accounts exist | 3 |

## Phases

### Phase 0: groundwork, no behaviour change

- [ ] `apps/web/lib/account-deletion/references.ts`: the lists from the Data model, and
      `countKept(userId)`
- [ ] Test: every foreign key to `users` in `apps/web/db/schema` is classified (56 today)
- [ ] `users.deleted_at`, the check, and `account_deletions` (`apps/web/db/schema/users.ts`, new
      `accountDeletions.ts`); migration generated with `pnpm --filter web db:generate`; baseline
      with `pnpm --filter web db:baseline`, checked with `pnpm --filter web db:baseline:check`
- [ ] `apps/web/lib/users/active.ts`: one `notDeleted` condition. Apply it where a list could show
      a former-staff row: `admin/GET/new-users`, `admin/GET/forgot-password/user-search`,
      `user/route.ts` (GET) and `notifications/admin` to start with; review the other route files
      that read `users` broadly (F17)
- [ ] Test: with one former-staff row seeded, none of those routes returns it
- [ ] `apps/web/lib/account-deletion/files.ts`: the storage prefixes for a user (F13), listing only
- [ ] Backups: `deleted_at` and `account_deletions` in `apps/web/lib/backup/columnMaps.ts` and
      `packages/shared/src/admin/types.ts`; a restore merges the ledger
- [ ] `pnpm --filter web test` and `pnpm --filter web check-types` pass

**Done when:** a server with no deleted accounts answers every request as before, a backup made
and restored locally round-trips the two additions, and adding an unclassified foreign key to
`users` in a scratch branch makes the test fail.

### Phase 1: the server can delete an account (no screens yet)

- [ ] `apps/web/lib/account-deletion/erase.ts`: `eraseAccount` as in Flows, reusing the helpers in
      F16
- [ ] `apps/web/lib/admins/lastAdmin.ts`, used by `eraseAccount`, `admin/POST/admin-mgmt-remove`
      and `admin/management` (D8)
- [ ] `GET` and `POST /api/account/deletion` (`app/api/account/deletion/route.ts`), with
      `allowPending`, the proof check (D7) and the rate limit
- [ ] `user/check-authorization` answers `410 account_deleted` for a deleted id
- [ ] Sign-in lookups treat a former-staff row as "no such account" (`lib/auth.ts`,
      `auth/mobile-login`, `mobile-auth/login`, `auth/webauthn/authenticate`, `oidc/interaction`)
- [ ] Session versions raised (F7); OIDC rows deleted; Zitadel checked (D6)
- [ ] `sendEmail` skips `.invalid` addresses; confirmation email in `apps/web/utils/emails/`
- [ ] Last Telegram message, admin notice (type `system_notification`, sent through
      `notificationService`)
- [ ] Sync rules: `deleted_at IS NULL` in the four places (D11); deploy the sync service
- [ ] Demo: when `isDemo()` exists, refuse for seeded accounts (D14)
- [ ] An end-to-end script on a scratch database: sign up, approve, write a note, an order and a
      message, delete, then check every row in both lists

**Done when:** against a local server,

- deleting a waiting account leaves no row with its id in any table except the ledger;
- deleting a doctor who wrote a note leaves the note with its author name, a former-staff row, and
  no sign-in, device or settings rows;
- the old phone token and web cookie are both refused;
- the last admin is refused;
- with storage stopped, deletion still completes and `files_pending` lists the prefixes.

### Phase 2: web (the feature goes live for web users)

- [ ] **Delete account** card and dialogue in `apps/web/components/user-profile/`
- [ ] `/auth/delete-account` and `/auth/account-deleted` under `apps/web/app/auth/`, added to the
      public routes in `apps/web/proxy.ts`; link from the "not approved" message on `auth/login`
- [ ] Admin: **Delete account…** in `new-signups`, `existing-users` and `denied-users`
      (`apps/web/components/adminDashboard/sections/`), `app/api/admin/POST/delete-account`
- [ ] Admin: section **Deleted accounts** in `sectionRegistry.ts`, with
      `app/api/admin/GET/deleted-accounts` and `app/api/admin/POST/deleted-accounts/retry-files`
- [ ] Restore: the re-run inside `executeRestore` (`apps/web/lib/backup/restoreService.ts`), its
      line in the restore result, and the note on older backups in `database-backups`
- [ ] Docs: `clinicians/getting-started.mdx` (deleting your account), `admin/users.mdx`,
      `leadership/data-and-privacy.mdx` (what is kept and why), `self-hosting/backups.mdx`. Then
      `node apps/docs/scripts/code-refs.mjs`
- [ ] Legal text: the retention lines in `packages/shared/src/legal-content/privacy-policy.ts` and
      `templates/staff.ts` say where the button is
- [ ] A browser pass over each new screen, signed in as a doctor, an admin and a waiting user

**Done when:** in a browser, a doctor deletes their account from My profile and can't sign in
again; an admin sees it under Deleted accounts with the kept counts; restoring a backup made
before the deletion leaves the account deleted and says so.

### Phase 3: phone app (needs an app release)

- [ ] **Delete account** row and screen in `apps/mobile/src/screens/user-profile/`; **Delete my
      sign-up** in `apps/mobile/src/screens/WaitingRoomScreen.tsx`
- [ ] `deleteAccount()` in `apps/mobile/src/services/AuthService.ts`; the unsent-changes step from
      `LocalDataGuard.ts`
- [ ] One clearing function (D12) built on `clearLocalData`, `TokenStorage.clearAll`,
      `EncryptionKeyManager`, `MediaService` and the push service; used after deleting and on
      `account_deleted`
- [ ] Account check on launch and foreground (`AuthContext.tsx`), handling `account_deleted`
- [ ] `pnpm --filter mobile check-types` and `pnpm --filter mobile test`; run on a simulator and a
      real iPhone
- [ ] Docs: `clinicians/mobile-app.mdx`; `publishing/store-review.mdx` (replace "doesn't offer
      this yet" with where the button is and a line for the review notes)

**Done when:** on a simulator, a signed-up account can be deleted from the waiting room and an
approved one from the profile; afterwards the app is on the first screen, airplane mode shows no
patients, and signing in with the old details fails. A second simulator signed in to the same
account clears itself when brought to the foreground.

### Later

- A waiting period with undo, if Q1 goes that way (needs a timer).
- Export "my data" before deleting.
- Deleting someone else's account from the admin screens on the phone.
- Marking former staff in the chart ("former staff" next to the name).
- A button to delete backups made before a deletion.
- Removing the saved passkey from the phone's password manager (not checked whether iOS allows it).

## Open questions

Kyle answers these on the question page (board `account-deletion`). Work goes on with the default
until he does.

| # | Question | Recommended default |
| --- | --- | --- |
| Q1 | Delete at once, or after a waiting period in which it can be undone? | At once, after the password. Simple, clearly what Apple asks, and needs no timer. |
| Q2 | Does the person's name stay on the clinical records they wrote? | Yes: name and role stay on notes, orders, prescriptions and messages to patients. Everything else personal goes. |
| Q3 | Does an admin have to approve a deletion? | No. Admins are told afterwards, with the patients to hand over. |
| Q4 | Staff-to-staff messages the person sent: keep or delete? | Keep, under their name. They belong to other people's conversations and often carry clinical hand-offs. |
| Q5 | What happens when the last admin wants to delete their account? | Refused until another admin exists. |
| Q6 | How do App Store reviewers see deletion work, when demo accounts are shared? | The demo shows the whole flow and stops at the last step. The review notes carry a throwaway account that can really be deleted. |
| Q7 | Email addresses stored inside records (`dr_email` on orders and prescriptions, triaged-by): keep or blank? | Blank them. The name stays. |
| Q8 | Wait for `fix-mobile-auth` to merge before Phase 1? | Yes. It brings the way to end sessions, and two migrations. |
| Q9 | May an admin delete someone else's account? | Yes, for accounts that aren't admins. It's logged and the person is emailed. |
| Q10 | Backups made before a deletion still hold the person's details. Do more than tell people? | No: tell the person, mark those backups for the admin, and delete again after any restore. |

## Rules for agents working on this

- pnpm only. Conventional Commits. One phase per branch. Rebase on `main` before each phase.
- Migrations are generated, listed in `_journal.json`, and the baseline is regenerated. Don't
  write migration numbers into this plan or into code comments.
- Nothing about deletion goes into the mobile schema. Sync rules change only as in D11.
- Account deletion never deletes or rewrites a clinical row. If a task seems to need it, stop and
  ask.
- Every new foreign key or plain column that points at a user is classified in `references.ts` in
  the same PR.
- All deletion goes through `eraseAccount`. No route deletes a `users` row itself.
- The ledger never stores a name, an email or free text.
- No real names, emails or tokens in tests; no long hex or base64 literals.
- User-facing docs ship in the phase that makes the feature live (2 for web, 3 for the phone).
  After moving or renaming files the docs quote, run `node apps/docs/scripts/code-refs.mjs`.
- Add new edge cases to the tables above in the same PR.

## Coordinating with

- **Demo** (`docs/features/demo-mode-plan.md`):
  - The demo uses shared seeded accounts, so deleting one would lock out every other visitor until
    the reset. Deletion is refused there (D14). That plan's policy file (`lib/demo/policy.ts`)
    gets the two `/api/account/deletion` methods and the admin route.
  - Both plans are needed for the same App Store submission. A reviewer who looks for account
    deletion in the demo must find the button and the screen (Q6).
  - Whichever lands second adds the other's pieces: `account_deletions` to the demo reset's table
    lists, `isDemo()` to `eraseAccount`.
  - The store-review docs page is edited by both in their phone phases.
- **`fix-mobile-auth`** (unmerged branch): owns ending sessions (F7). Phase 1 builds on it and
  doesn't add a second way.
- **Organization sign-in** (`docs/features/organization-sign-in-plan.md`): owns
  `LocalDataGuard` and the first screen. Phase 3 calls them and changes neither.
- **Staff bot** (`docs/features/staff-bot-plan.md`): the goodbye message uses its outbox; the link
  is removed with `disconnectStaffBot`.
- **Backups** (`docs/features/database-backup-and-restore`): Phase 0 and 2 add one table and one
  step after restore.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Groundwork | Not started |
| 1 Server | Not started |
| 2 Web | Not started |
| 3 Phone app | Not started |

Next task: answers to Q1, Q2 and Q3, then Phase 0.
