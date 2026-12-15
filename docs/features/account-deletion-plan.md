# Account deletion: plan

Status: revised after Kyle's answers (15 Dec 2026). Nothing built. The plan is on branch
`docs/account-deletion-plan`; no code branch yet.

## Goal

A staff member can delete their own account from inside the phone app and the web app, on their
organization's server. Sign-in stops at once. Seven days later their personal details are erased.
The patient records they wrote stay, under their name, because the organization keeps them. Until
the seven days are over, an admin can undo it.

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
| "Offer to delete the entire account record, along with associated personal data. You may include additional options, but only offering to temporarily deactivate or disable an account is insufficient." | The seven days always end in erasure (D1, D2). Nothing keeps an account switched off, and denying a user is not offered as a substitute |
| "Deleting an account removes the account from the developer's records, along with any data associated with the account that the developer isn't legally required to maintain." | Personal data goes. Clinical records and audit trails stay (D5) |
| "If you're legally required to retain some user information, let people know what information will and won't be retained." | The confirm screen says in plain words that their records stay under their name, with counts (D15) |
| "Keep people informed. If the deletion request will take additional time to complete, let them know." | The date is on the confirm screen and on the signed-out screen (D15) |
| "If your process for account deletion is manual or otherwise takes a reasonable amount of time to complete, this is acceptable. Inform the person how long it will take to delete the account and provide a confirmation when the deletion is complete." | Ours takes seven days. The person is told the date before and after confirming, and gets a confirmation when it's done: email where the server sends email, Telegram where linked, and a status card in the app that needs neither (D15, D21) |
| "Ensure the time it takes to delete accounts complies with local laws where your app is available." | Seven days. Each organization answers for its own law; the docs say so (Phase 2) |
| "Apps in highly regulated industries, as described in App Review Guideline 5.1.1(ix), may use additional customer service flows to confirm and facilitate the account deletion process." 5.1.1(ix) names healthcare. | We don't need one to delete. Undoing a request goes through an admin (D17), and the last admin needs another admin first (D8) |
| "You may add steps to verify the identity of the person making the request, and to confirm that they want to delete the account … However, apps that make it unnecessarily difficult for someone to delete their account will not pass review." | One password (or code) entry and one confirm button (D7) |
| "If people need to visit a website to finish deleting their account, include a link directly to the page …" | Not needed: the app finishes it |
| "Everyone should be able to delete their accounts, regardless of where they're located." | No country checks |
| "Follow applicable legal requirements for storing and retaining user account information … check with your legal counsel." | Each organization runs its own server and answers for its own law. The docs say so (Phase 2) |

One more line from the same page, about subscriptions, which we don't have: "you can offer to
schedule account deletion for a later date, aligned with the subscription's expiration, as long as
there's also an option to delete the account immediately." We read it as not applying here, but a
reviewer could ask why deletion isn't instant. The review notes explain the seven days and that
sign-in ends at once (Phase 3).

## Outcome we want

- Anyone who can sign in to the app can delete their account there: waiting for approval, denied,
  approved, or admin.
- After the confirm, the account can't sign in anywhere, on any device, by any method.
- Before confirming, the person is told plainly that the records they wrote stay under their name,
  and on which date the rest is erased.
- Seven days later the personal details are gone, without anybody having to do anything.
- Until then an admin can undo it, and the person signs in again as before.
- Notes, orders, prescriptions and messages the person wrote are unchanged and still show who wrote
  them.
- The phone holds no patient data and no sign-in afterwards.
- The same works in the web app.
- Admins see who is leaving, how many days are left and which patients need a new lead.
- Restoring a backup doesn't bring a deleted account back to life on that server.

## Non-goals

- **No patient deletion.** Patients are not app users: they have no account and no password, and
  reach staff through Telegram. Deleting a patient's record already exists for admins and stays as
  it is.
- **No instant erasure.** Every deletion waits the seven days, for every kind of account (D22).
- **No undo by the person alone.** They are signed out, so an admin does it (Q11 asks whether to
  change this).
- **No admin approval step.** Nobody has to agree before a deletion starts (Kyle, Q3).
- **No setting for the length of the wait.** Seven days on every server (D22).
- **No "download my data" export** before deleting. Later.
- **No rewriting of backups** already made (D10).
- **No retention settings per organization**, for example keeping licence documents of former
  staff for some years. The rule is the same on every server: clinical records and audit trails
  stay, the rest goes.
- **No central deletion.** Firstline can't delete an account on an organization's server. The
  person does it there, or asks that organization.
- **No starting or undoing a deletion for someone else from the phone.** Admins do that on the
  web. The phone's admin screen shows the list, read-only (D20).
- **No Android-specific work** beyond what the shared code gives.

---

## Findings that shape the plan

Counts were taken on 14 Dec 2026 and recounted on 15 Dec 2026.

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The schema has 72 tables. 46 of them hold 56 foreign keys to `users.id`: 25 cascade, 20 have no delete rule, 11 set null. | `apps/web/db/schema/*.ts` | A plain `DELETE` is refused as soon as the person wrote anything. 8 of the 20 are NOT NULL (messages, med orders, backups and others), so they can't be emptied either. |
| F2 | 15 more tables point at a user without a foreign key: `rx_orders`, `telegram_messages`, `telegram_threads`, `notifications`, and the 11 `oidc_*` tables (JSON payloads). | same | The database won't clean these up. Code has to (D4). |
| F3 | Clinical rows carry the author's name as text next to the id: `notes.author_name`, `note_edits.editor_name`, `med_orders.prescribing_dr`, `rx_orders.prescribing_dr`, `internal_messages.sender`. Orders also carry `dr_email`, and `patients.triaged_by` holds a name and an email. | same | Records stay readable without the account. The emails inside them are blanked (Kyle, Q7). |
| F4 | Three account states live in one column: `authorized` is null (waiting), false (denied), true (approved). Admins are a row in `admins`. | `db/schema/users.ts`, `admins.ts` | Deletion must work in all of them, and "leaving" must not reuse this column (D1). |
| F5 | A waiting or denied person can sign in on the phone (they land in the waiting room) but not on the web. 8 routes accept such a session (`allowPending`). | `app/api/auth/mobile-login/route.ts`, `lib/auth.ts`, `lib/dal.ts` | The delete routes opt in to `allowPending`. The web needs a small page that takes email and password (Phase 2). |
| F6 | Session tokens last 30 days (`JWT_CONFIG.AUTH_TOKEN_EXPIRY`); the sync token lasts 24 hours. `verifySessionFromRequest` re-reads the account on each request (`applyCurrentAccountState`); 196 of the 302 route files use it. | `lib/jwt-config.ts`, `lib/dal.ts` | One added condition there refuses a leaving or erased account at its next request. Ending tokens outright builds on `fix-mobile-auth` (F7). |
| F7 | Branch `fix-mobile-auth` (local and on origin, 12 commits ahead of `main`, not merged) adds `users.token_version` and `users.web_session_version`, "sign out of all phones", and migrations `0053` and `0054`. `main` is at `0052`. | `git log main..fix-mobile-auth` | Step 1 raises both versions. Phase 1 waits for that branch to merge (Kyle, Q8); Phase 0 doesn't. No migration numbers in this plan. |
| F8 | Sign-in methods on an account: password, authenticator (`totp_credentials`), passkeys (`passkey_credentials`), security questions, the staff Telegram bot link (`staff_bot_links`, `staff_bot_link_tokens`), push devices, and sign-ins handed to other tools through the built-in OIDC provider (`lib/oidc-provider.ts`). | schema, `app/api/oidc` | D6 lists each, and what happens to it at each step. |
| F9 | Sign-out on the phone removes tokens and disconnects sync, and keeps the local database. Only a change of organization or person deletes it (`clearLocalData`). | `apps/mobile/src/contexts/AuthContext.tsx`, `services/LocalDataGuard.ts` | Deleting an account must call the clearing path, not the sign-out path (D12). |
| F10 | The phone can hold unsent changes (`countPendingChanges`), with a ready "Send now / Discard" dialogue. | `LocalDataGuard.ts` | Reuse it before deleting. Unsent notes can't be uploaded once sign-in has ended. |
| F11 | Three sync buckets are chosen by a query on `users` (`user_data`, `reference_data`, `staff_directory`). Two more data queries send `users` rows to phones: every row to admins (`global`), approved staff to everyone (`staff_directory`). All `users` data queries name their columns. | `apps/powersync-server/config/sync-rules.yaml` | A new column on `users` reaches no phone unless a rule names it. Five queries need one more condition (D11). |
| F12 | A full backup holds `users`, `admins`, `user_settings` and more, and a restore writes them back, overwriting when told to. The encrypted auth bundle holds passkeys and authenticator secrets. `executeRestore` has 3 callers. | `packages/shared/src/admin/types.ts` (`FULL_MIGRATION_TABLES`), `apps/web/lib/backup/` | A restore brings a deleted account back, sign-in included, unless something remembers the deletion (D10). |
| F13 | A person's own files sit under three prefixes: `user_pictures/<id>_<last name>`, `medical_license/<id>/<specialty>` (older keys are found through `users.medical_licenses`), and `feedback/<id>`. `storageService.deleteByPrefix` exists. | `app/api/user/upload-photo`, `app/api/upload-license`, `app/api/feedback` | Deletable by prefix. Files inside staff messages and patient charts are part of those records and stay. |
| F14 | The web app has no scheduler. The one timed job is called from outside (`telegram-thread/CRON`, checked with `FIRSTLINE_SERVICE_KEY`). But the container's health check calls `/api/health` every 30 seconds. | `apps/web`, `docker-compose.web.yml`, `app/api/health/route.ts` | "After seven days" needs a timer. The health check gives one that needs no setup (D16). |
| F15 | An empty `users` table means "new server": sign-up makes the first account an admin, and the setup routes open. | `app/api/auth/signup/route.ts`, `app/api/setup/*` | The last row in `users` is never removed (D8). |
| F16 | Helpers exist for most of the erasing steps: `leaveThread`, `removeUserFromPatientTelegramThread`, `disconnectStaffBot`, `removeAdmin`. `leaveThread` refuses system groups. | `apps/web/lib/` | Reuse them. System groups need a direct removal. |
| F17 | 100 route files read or write `users`; 25 read it without an id or email filter (a rough grep). Of the 25, 18 are lists, pickers or senders, and 7 must keep seeing every row (first-account and setup checks, mission clean-up, an audit lookup). | `apps/web/app/api` | A leaving row still has `authorized = true`, so the 18 need a condition (D18). Recount in Phase 0. |
| F18 | The demo plan uses shared seeded accounts and blocks changes to the shared account's own profile. | `docs/features/demo-mode-plan.md` | See Coordinating with. Reviewers still need to see deletion work (Kyle, Q6). |
| F19 | Kyle says an earlier build was approved under another app name without account deletion. | Kyle, 15 Dec 2026 | The guideline still applies to a new submission. No change to the design. |
| F20 | `sendEmail` throws when `RESEND_API_KEY` isn't set (the Resend client refuses a missing key). Its 3 callers log the error and pass it on. Many self-hosted servers have no email set up. | `apps/web/utils/emails/resend-config.ts` | The confirmation Apple asks for can't depend on email (D21), and a failed email must never stop a deletion. |
| F21 | The admin bucket is chosen by a query on `admins`, not on `users`. `sendToAdmins` also reads `admins`. | `sync-rules.yaml` (`global`), `apps/web/lib/NotificationService.ts` | Step 1 takes the admin role away and remembers it, so one condition on `users` is enough everywhere (D8). |
| F22 | On the phone a staff thread looks its people up in the local `users` table by id; a sender with no row there is shown with initials taken from the name stored on the message. The web joins `users` for the same data. Both use one shared `Avatar` component (13 web files, 9 phone files). | `apps/mobile/src/screens/messages/threads/useThreadDetailViewModel.ts`, `apps/web/lib/internal-messages-helpers.ts` (`getThreadParticipantsWithUserData`), `components/ui/avatar.tsx`, `components/ui/Avatar.tsx` | "No local row for this id" is a usable sign of former staff on the phone, with no schema change (D19). |
| F23 | The web admin dashboard has no count badges on its sections. The phone's has a `badge` prop, used once. The staff bot's sender reads `users.authorized` before each message. | `apps/web/components/adminDashboard/AdminDashboardView.tsx`, `apps/mobile/src/components/admin/AdminAccordion.tsx`, `apps/notifications-server/outbox.go` (`resolveRecipient`) | The badge on the web is new, small work (D20). The bot's check gets the same condition (D6). |

## Decisions from Kyle

Answered on the question page (board `account-deletion`).

| # | Question | Decision | Date | His note |
| --- | --- | --- | --- | --- |
| Q1 | Delete at once, or after a waiting period? | **Sign-in stops at once; details are erased after 7 days, and an admin can undo until then.** (Not the default.) | 15 Dec 2026 |  |
| Q2 | Does the person's name stay on the records they wrote? | Yes. Name and role stay; everything else personal goes. | 15 Dec 2026 | "Yes and when deleting the person should be made aware that their data is staying" |
| Q3 | Does an admin have to approve? | No. Admins are told afterwards. | 15 Dec 2026 | "Should have something in the admin dashboard to show who has deleted in an elegant UX" |
| Q4 | Staff-to-staff messages they sent? | Kept, under their name. | 15 Dec 2026 | "Could make some sort of special avatar icon for former members too if their pic leaves." |
| Q5 | The last admin? | Refused until another admin exists, with the reason. | 15 Dec 2026 |  |
| Q6 | How do App Store reviewers see it work? | The demo shows the flow and stops at the last step. The review notes carry a throwaway account. | 15 Dec 2026 | "Honestly the app was previously approved without this but this on a different app name but this is good thinking." |
| Q7 | Emails stored inside orders and prescriptions? | Blanked. The name stays. | 15 Dec 2026 |  |
| Q8 | Wait for `fix-mobile-auth`? | Yes, before Phase 1. | 15 Dec 2026 |  |
| Q9 | May an admin delete someone else's account? | Yes, for accounts that aren't admins. Logged; the person is emailed. | 15 Dec 2026 |  |
| Q10 | Backups made before a deletion? | Tell the person, mark those backups, delete again after a restore. | 15 Dec 2026 |  |

What the answers changed: D1 (two steps), D6, D8 to D12 and D15 were rewritten; D16 to D22 are
new; a former-staff avatar and an admin section moved from Later into Phases 2 and 3.

## Architecture decisions

Three words used below:

- **Live:** an ordinary account. `deletion_requested_at` is empty.
- **Leaving:** deletion was requested. Sign-in has ended; nothing personal is erased yet.
- **Erased:** the seven days are over. The row is gone, or reduced to a former-staff row (D3).

**D1. Two steps. Sign-in ends at once; the details are erased seven days later.**

- **Step 1, at the confirm.** The account is marked (`users.deletion_requested_at`). Sign-in ends
  everywhere (D6), the phone clears itself (D12), the account gets no sync data (D11). The profile,
  password, passkeys, files, care-team roles and messages are all left as they are.
- **Step 2, seven days later.** The server erases the account (D2 to D5, D13) without anyone
  acting (D16).
- **Until step 2, an admin can undo it** (D17).

Self-service: nobody approves a request.
*Rejected:* erasing in the same request (the first draft; Kyle chose the wait). Reusing
`authorized = false` for "leaving" (undo would have to remember the old value, and denied lists
would fill with leaving people).

**D2. Two outcomes at step 2, decided by the data.**

- **Removed:** nothing that must be kept points at the account (typical for someone waiting or
  denied). The `users` row is deleted.
- **Former staff:** something kept points at it. The row stays as a stub (D3) so records still
  say who wrote them.

The person doesn't choose. The confirm screen tells them which it will be.
*Rejected:* always removing the row (F1: the database refuses, and records lose their author);
always keeping a row (keeps a name with no reason to).

**D3. A former-staff row keeps seven things.**
`id`, `first_name`, `last_name`, `account_type`, `created_at`, `deletion_requested_at` and
`deleted_at`. Everything else on the row is erased: email (replaced by `<id>@deleted.invalid`,
since the column must be unique and not empty), password, specialties, languages, countries,
missions, gender, date of birth, photo, licences, every reset and verification code, and the
"created by an admin" fields. `authorized` becomes false with no denial date.
*Rejected:* one shared "Former staff" user for everybody (two authors could no longer be told
apart); wiping names inside the records (Kyle, Q2).

**D4. Every reference to a user is classified in code.**
`apps/web/lib/account-deletion/references.ts` lists each of the 56 foreign keys and each plain
column as *delete*, *keep* or *edit*, and for the deletes, at which step. A test reads the Drizzle
schema and fails when a foreign key to `users` isn't in the list. Erasing works from this list in
both outcomes; it doesn't lean on database cascades, so both outcomes delete the same things.

**D5. Clinical records and audit trails are never deleted or rewritten.**
Notes, edits, orders, prescriptions, care team history, messages to patients, staff messages, call
consent, and the logs of what admins did all stay, pointing at the same id. The one edit: email
addresses stored inside them are blanked at step 2 (Kyle, Q7).

**D6. Sign-in ends everywhere at step 1. The methods themselves are erased at step 2.**
Undo has to give the person their old password and methods back, so step 1 ends sessions and
refuses new sign-ins, and removes only what the next sign-in creates again.

| Method | Step 1 (at the confirm) | Step 2 (seven days later) |
| --- | --- | --- |
| Phone and web sessions | Both session versions raised (F7). Every request is refused (D18) | Nothing left to do |
| Password | Kept. Sign-in is refused; after a correct password the answer is "this account is being deleted on <date>" | Erased with the row |
| Reset codes, admin reset links, email verification codes | Cleared. The reset routes refuse the account | Erased with the row |
| Authenticator, passkeys, security questions | Kept. Sign-in is refused, with the same answer after a correct proof | Rows deleted. Copies in the auth backup bundle: see D10 |
| Sign-in waiting for a second step | Open confirmations (`staff_confirmations`) deleted | Nothing left to do |
| Staff Telegram bot | One message with the date. The link stays, muted: the bot's sender drops ordinary notices (F23). Unused link tokens deleted | One last message ("your account at <org> was deleted"), then `disconnectStaffBot` |
| Push devices | Rows deleted; nothing more is sent. A new sign-in registers the phone again | Nothing left to do |
| Sync token (24 hours) | No new token is issued, and the account matches no bucket query on `users` (D11) | Same |
| Admin role | `admins` row deleted and remembered on the ledger (D8) | Stays deleted |
| OIDC sessions, grants and tokens | Rows naming the account deleted from the `oidc_*` tables | Nothing left to do |
| Zitadel (optional, `apps/auth`) | Confirm in Phase 1 whether it holds a copy of the person. If so, block it there at step 1 | Remove it there |

**D7. Confirm with the password, once.**
The request carries the password, or an authenticator code or passkey for people who have no
password. No typing "DELETE", no email round trip, no support request. Five wrong tries in 15
minutes pauses it (`checkRateLimit` in `lib/auth-db-helpers.ts`).

**D8. The last admin can't delete their account. A leaving admin isn't an admin. The last user
row is never removed.**

- A server with no admin can't approve anyone or be repaired from the app (F15). The screen says
  why and links to Admin management. One helper holds the rule; removing an admin uses it too.
- Step 1 deletes the `admins` row and notes on the ledger that the person was an admin and since
  when. Every admin check, the admin sync bucket and notices to admins read `admins` (F21), so
  they all stop at once with no other change. "Admins" in the rule above then means what it says.
- Undo puts the `admins` row back (D17).

*Rejected:* letting the last admin leave anyway (Kyle, Q5). Keeping the `admins` row during the
seven days (the admin sync bucket and every admin check would each need their own condition).

**D9. An admin can start a deletion for someone else, and an admin can undo one. Nobody can speed
one up or hold one back.**

- Starting: for people who can't sign in, and for requests sent by email as the privacy text
  promises. Same two steps, same seven days. Logged with the admin's id; the person is emailed.
  Not for admins' accounts: those are deleted only by their owner. Web only.
- Undoing: D17. An undo doesn't stop the person from asking again the same minute.
- There is no "erase now" and no "hold".

**D10. Requests and deletions are remembered, without a name or an email.**
Table `account_deletions` gets a row at step 1 and keeps it for good: the user id, the dates, the
state (`leaving`, `cancelled`, `erased`), the outcome and counts. It travels inside backups. A
restore only ever adds rows to it; it never changes or removes one this server already has.

After every restore the server brings `users` back in line with the table, before the restore
reports done:

| This server's ledger says | After a restore the server |
| --- | --- |
| `leaving` | Marks the row again with the original request date, ends its sessions again. The date keeps counting from the original request |
| `leaving`, and the date has passed | Erases it |
| `cancelled` | Clears the mark if the restored row carries one, and gives the admin role back if it had one |
| `erased` | Erases it again |

*Not solved:* backup files already made still hold the person's details until the organization
deletes them, and an older backup restored onto a *new* server brings the account back. The person
is told before confirming, the admin sees a note on such backups, and the docs explain it.
*Rejected:* rewriting old backups (encrypted, downloaded, out of reach).

**D11. Sync: one condition, `deletion_requested_at IS NULL`, in five queries.**

- The three bucket queries on `users` (`user_data`, `reference_data`, `staff_directory`) gain it,
  so a leaving or erased account matches none of them.
- The two data queries that send `users` rows to phones (`global` for admins, `staff_directory`
  for everyone) gain it, so leaving people and former-staff rows never reach a phone.
- The two routes that issue sync tokens refuse an account that isn't live.
- No column is added to the mobile schema.

A device that doesn't clear itself (an older app version) gets no new sync token; the one it holds
runs out within 24 hours (F6). Changing sync rules makes devices download again; deploy it in a
quiet hour.

**D12. The phone clears itself at step 1.**
After the server confirms: stop sync, delete the local database and its key, tokens, cached media,
cached server answers and the push registration. It keeps one small thing: the status receipt
(D21). Then it shows the signed-out screen with the date and returns to the first screen.
Separately, the app asks the server about its account on launch and on returning to the
foreground. On `account_leaving` or `account_deleted` it does the same clearing without asking.

**D13. Files go at step 2.**
The person's photo, licence documents and feedback attachments are deleted from object storage
(F13). Files that are part of a kept record stay with it. If storage is down, the database part
still completes; the prefixes left over are stored on the ledger row and retried by the next sweep
(D16).

**D14. The demo's shared accounts can't be deleted.**
The demo answers "Not available in the demo" at the last step. See Coordinating with.

**D15. Tell the person three times, and tell the admins once.**

- **Before the confirm.** The screen must say, in plain words and with counts, that the records
  they wrote stay under their name (Kyle, Q2). It also gives the date, what is erased then, that
  an admin can undo until then and that they can't undo it alone, and the note about backups.
- **At step 1.** A signed-out screen with the date. An email with the date where the server sends
  email. A Telegram message where the bot is linked.
- **At step 2.** A confirmation that it's done: email (sent to the address the account had, right
  after the erasure commits), Telegram, and the status card (D21).
- **Admins, at step 1.** An in-app notice naming the person, the date, and the patients who have
  them as lead or coordinator, so there is a week to reassign.

*Rejected:* sending the "it's done" email before erasing the address. If the erasure then failed,
the email would be wrong. The address is read into memory first and used after the commit.

**D16. The timer: one sweep, started three ways.**
`sweepDueDeletions()` erases every account whose date has passed (20 per run), retries files left
over (D13), and is safe to run twice at once (D17).

| Started by | How often | Needs setup? |
| --- | --- | --- |
| The health check: `GET` in `app/api/health/route.ts` calls `maybeSweep()` | At most once an hour per web process. The compose health check hits the route every 30 seconds (F14) | No |
| Signed-in traffic: `applyCurrentAccountState` in `lib/dal.ts` calls the same `maybeSweep()` | Same hourly limit. Covers installs with no health check | No |
| An outside scheduler: `POST /api/account/deletion/sweep` with the service key | Whenever it's called; no limit | Optional |

`maybeSweep()` only compares a timestamp kept in memory, starts the sweep without waiting for it,
and never changes the answer of the request that triggered it. The admin section's list also runs
the sweep first, so an admin never sees an overdue row.

Worst case, said plainly: while the web container runs with its health check, an account is
erased within about an hour of its date. A server with no health check and no signed-in requests
erases at the next request. A server that is switched off erases when it's started again. Sign-in
has been closed since step 1 in every case, so only the erasing is late.
*Rejected:* a timer started inside the web process (it needs a start-up hook the app doesn't
have today, and one more thing to keep alive). The Go notifications server's ticker (it only runs
where the staff bot or push is set up).

**D17. Undo: admins only, on the web, until step 2.**

- One conditional update clears the mark, and only if the row is still leaving. The sweep locks
  the same row before erasing. Whichever comes first wins; the other sees the new state and stops.
  A late undo answers "This account was already erased."
- Undo also gives the admin role back if the person had it, and sets the ledger row to
  `cancelled` with the admin's id and a reason picked from a short list (no free text).
- Nothing was erased, so the person signs in again with their old password and methods. Sessions
  stay ended: they sign in fresh. Their phone registers for push again at that sign-in.
- The person is told (email, Telegram, status card).
- The person can't undo alone, because they can't sign in. The confirm screen says so (Q11).

**D18. One condition says an account is live, and it's applied in one pass.**
`apps/web/lib/users/active.ts` exports `liveAccount` (`deletion_requested_at IS NULL`) and
`assertLive(userIds)`. Because step 2 keeps `deletion_requested_at` on a former-staff row (D3),
the same condition covers leaving and erased.

| Where | How it treats an account that isn't live |
| --- | --- |
| The session check (`applyCurrentAccountState`) | No session, also for routes with `allowPending` |
| Sign-in: `lib/auth.ts`, `auth/mobile-login`, `auth/mobile-login/verify-2fa`, `mobile-auth/login`, `auth/webauthn/authenticate`, `lib/confirmations/loginToken.ts`, `oidc/interaction` | Refused. After a correct proof a leaving account is told the date and who to ask; before it, nothing differs from a wrong password |
| Password reset: the helpers in `lib/auth-db-helpers.ts` used by `auth/forgot-password/*`, and `admin/POST/forgot-password-link`, `send-password-reset-email`, `send-user-email` | Refused, with the answer an unknown email gets |
| Sync tokens: `auth/powersync-token`, `auth/refresh-powersync` | Refused |
| Staff pickers (6 routes): `users/directory`, `users/search`, `user` (GET), `doctors/available-specialties`, `user-settings/get-by-specialty`, `missions/[missionId]/members` | Not listed. These feed call contacts, new staff messages, "send patient to", specialty choices and mission members |
| Admin lists (10 routes): `admin/GET/existing-users`, `new-users`, `denied-users`, `search-users`, `confirmed-users`, `mission-members`, `missions`, `doctor-specialty-breakdown`, `statistics/doctor-specialty-spread`, `admin-signup/pending-users` | Not listed. Leaving people show in their own section instead (D20) |
| Senders (2 routes and the helpers): `notifications/admin`, `user/send-specialty-notification`; `lib/NotificationService.ts`, `utils/findTriageStaff.ts`, `utils/notifications/*`, `getUserIdsByAccountTypeAndSpecialty`, `lib/staff-bot/admin.ts`; `resolveRecipient` in the notifications server | Not picked; nothing is sent |
| Adding a person to something: `patient/care-team`, `calls`, new staff threads and members, `admin/POST/assign-mission-members`, `admin/management`, `admin/POST/admin-mgmt-add`, approve, re-approve and deny | Refused: "This account is being deleted." |
| Left alone (7 routes): `auth/signup`, `setup/check`, `setup/restore`, `setup/upload-and-preview`, `admin/POST/delete-mission`, `admin/POST/update-mission`, `powersync/account-switches` | They must count or find every row |

Patients keep a leaving person as lead until step 2; what a patient sees doesn't change during the
seven days.

**D19. A former-staff avatar.**
Wherever an avatar of a leaving or erased person would show, a neutral person icon shows instead,
with the accessible label "Former staff". The name next to it stays (Kyle, Q2 and Q4).

- One place each: a `formerStaff` prop on the shared `Avatar` (`apps/web/components/ui/avatar.tsx`,
  `apps/mobile/src/components/ui/Avatar.tsx`). No new component.
- **Web:** the server knows. Responses that carry a person add `formerStaff: true` through one
  helper next to `liveAccount`. Used in staff messages, messages to patients, the user drawer and
  call history. Notes, orders and care-team history show no avatar today; they get a small "Former
  staff" tag next to the name.
- **Phone:** former-staff rows never reach the device (D11). The sign is "this id has no row in
  the local `users` table" (F22), used only once that table holds other people, so a phone that
  hasn't finished its first sync doesn't mark everyone. Used in staff threads and patient
  messages, and as a tag on notes.
- Known side effect on the phone: a colleague who was denied also has no row on other people's
  phones, and gets the same icon. We accept that; they no longer work here either.

*Rejected:* a column in the mobile schema to tell the two apart (D11, and every such column drags
the sync rules along).

**D20. One admin section: "Leaving and deleted accounts".**
In **User Management**, after **Denied Doctors & Triage**. Details under Admin and user
experience. Built on the dashboard's section pattern (View + ViewModel, one entry in
`sectionRegistry.ts`) from parts that exist: `Table`, `badge`, `progress`, `alert-dialog`,
`pagination`, the shared `Avatar`, `useToast`, `SessionExpiredModal`. New: an optional count badge
on a section tile (F23). The phone's admin dashboard gets a read-only copy in Phase 3.

**D21. A receipt and a status page, so confirmation doesn't depend on email.**

- Step 1 returns a random receipt. The ledger stores only its hash.
- `GET /api/account/deletion/status` with the receipt answers the state, the date and the
  organization's name. No sign-in, nothing personal.
- The phone keeps the receipt (not the account) and shows a small card on the first screen:
  "Your account at <org> will be erased on <date>", later "was erased on <date>" or "was restored;
  you can sign in again". The web's signed-out page links to the same status.
- Emails about a deletion carry the same link.

So a person on a server with no email and no Telegram still learns when it's done (F20).
*Rejected:* a push notification at step 2 (the device registration is deleted at step 1, on
purpose).

**D22. Seven days, for everyone.**
The wait is a constant, not a setting. Each request stores its own end date, so changing the
constant later doesn't move dates already promised. Waiting, denied, approved and admin accounts
all take the same path.
*Rejected:* erasing never-approved accounts at once (a second path to build and test, for little
gain).

## Data model

### New: `account_deletions` (web only)

One row per request.

| Column | Notes |
| --- | --- |
| `id` uuid | |
| `user_id` uuid | No foreign key: the row it names may be gone. At most one row per user that is `leaving` or `erased` (partial unique index) |
| `status` varchar(12) | `leaving`, `cancelled` or `erased` |
| `requested_at`, `erase_after` | `erase_after` is `requested_at` plus seven days, stored (D22) |
| `requested_by` varchar(10) | `self` or `admin` |
| `requested_by_admin_id` uuid | When an admin started it. No foreign key |
| `platform` varchar(10) | `ios`, `web`, `admin` |
| `was_admin` boolean, `admin_since` timestamptz | So undo can give the role back (D8) |
| `receipt_hash` varchar(64) | Hash of the status receipt (D21) |
| `cancelled_at`, `cancelled_by` uuid, `cancel_reason` varchar(12) | Undo. Reason is `asked`, `mistake` or `other` |
| `erased_at`, `outcome` varchar(20) | `outcome` is `removed` or `former_staff`; empty until step 2 |
| `kept_counts` jsonb | For example `{ "notes": 212, "rx_orders": 40 }`. Numbers only |
| `handover` jsonb | Patient ids with this person as lead or coordinator; written at step 1, again at step 2 |
| `files_pending` jsonb | Storage prefixes still to delete (id only, no name). Empty when done |
| `reapplied_at` | Set when a restore made the server act again (D10) |

No name, no email, nothing typed by the person.

Side lists for this table:

- [ ] Drizzle schema, generated migration, listed in `_journal.json`
- [ ] Baseline regenerated and checked
- [ ] Not in the sync rules or the mobile schema
- [ ] **In** backups (`TABLE_COLUMN_MAPS`, `FULL_MIGRATION_TABLES`); a restore inserts missing rows
      and never truncates, changes or removes one
- [ ] Not touched by "Clear Test Data"
- [ ] Classified for the demo reset (wiped), when that plan's table test exists

### Changed: `users`

- `deletion_requested_at` timestamptz. Empty for a live account, set at step 1, cleared by undo,
  kept on a former-staff row.
- `deleted_at` timestamptz. Set at step 2 on a former-staff row.
- Neither is in the mobile schema. Sync rules name `deletion_requested_at` as a condition only
  (D11).
- A check: a row with `deleted_at` also has `deletion_requested_at`, and is never
  `authorized = true`. As a database constraint if the Drizzle version in use can express it;
  confirm in Phase 0.
- Both added to the backup column map, so a newer backup carries the state.

### Every foreign key to `users` (56 columns, 46 tables)

**Delete the rows (24 columns).** Sign-in, devices, preferences, and things only the person owns.
Four go at step 1: `admins.user_id`, `push_devices.user_id`, `staff_bot_link_tokens.user_id`,
`staff_confirmations.user_id`. The other 20 go at step 2.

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
| Clinical (11) | `notes.author_id`, `notes.attending_physician_id`, `note_edits.editor_id`, `med_orders.dr_id`, `patients.created_by_id`, `patient_care_team.user_id` (ended with `removed_at` at step 2), `patient_care_team.assigned_by`, `care_team_conflicts.resolved_by`, `video_call_sessions.started_by_id`, `video_call_sessions.photo_consent_by_id`, `telegram_link_codes.created_by_id` |
| Staff messages (3) | `internal_messages.sender_id`, `internal_message_threads.created_by`, `internal_message_thread_participants.user_id` (marked as left at step 2) |
| Missions (3) | `missions.created_by`, `mission_attachments.uploaded_by`, `mission_requests.reviewed_by` |
| What admins did (14) | `backups.created_by`, `backup_restores.restored_by`, `admin_notifications.sender_id`, `admin_setup_checklist.done_by`, `organization_profile.updated_by`, `legal_documents.translation_checked_by`, `legal_documents.updated_by`, `legal_document_versions.published_by`, `patient_intakes.updated_by`, `staff_bot_settings.updated_by`, `user_feedback.reviewed_by`, `user_profile_logs.changed_by`, `user_profile_update_requests.reviewed_by`, `user_follow_up_emails.sent_by_admin_id` |

**Clear the value (1 column).** `patients.coordinator_id`: a current assignment, not history. Set
to null at step 2 and listed for the admins from step 1.

By table: 19 tables only lose rows, 22 only keep them, and 5 do both (`user_feedback`,
`user_profile_logs`, `user_profile_update_requests`, `user_follow_up_emails`, `mission_requests`:
the person's own rows go, rows where they acted on someone else's stay).

### References without a foreign key

All of these are handled at step 2, except the OIDC rows (step 1).

| Table | Columns | Handling |
| --- | --- | --- |
| `users` (the row itself) | all | Removed, or reduced to a former-staff row (D3) |
| `rx_orders` | `dr_id`, `prescribing_dr`, `patient_link_sent_by`, `cancelled_by_user_id` | Keep |
| `rx_orders`, `med_orders` | `dr_email` | Edit: blanked (Kyle, Q7) |
| `med_orders` | `prescribing_dr` | Keep |
| `notes`, `note_edits` | `author_name`, `attending_physician_name`, `last_editor_id`, `last_editor_name`, `editor_name` | Keep |
| `patients` | `triaged_by` (name, email) | Keep the name, drop the email |
| `patients` | `care_team` (current team) | Edit: member removed, through the care team helper |
| `telegram_messages` | `sender`, `sender_id` | Keep: messages to patients |
| `telegram_threads` | `participants` | Edit: id removed. The stored message copies stay |
| `internal_messages`, `internal_message_threads` | `sender`, `participants`, stored message copies | Keep the messages (Kyle, Q4); id removed from `participants` |
| `care_team_conflicts` | `conflicting_user_ids` | Keep |
| `notifications` | `source_id` | Delete notices about the account itself (sign-up, profile requests). Others stay |
| Other people's `users` rows | `admin_created_by` (id, name, email) | Keep id and name, drop the email |
| `user_profile_update_requests`, `user_follow_up_emails` | reviewer and sender name and email | Keep the name, drop the email |
| 11 `oidc_*` tables | `payload.accountId` | Delete the rows (step 1) |

The other 10 tables hold no reference to a user (`cpt_codes`, `icd10_codes`, `patient_consents`,
`patient_follow_ups`, `patient_media`, `pending_link_attempts`, `rx_order_access`,
`rx_order_access_attempts`, `telegram_intake_tokens`, `visits`).

## Flows

### Asking to delete your own account

```
Profile (or waiting room) → Delete account
  phone offline            → "Connect to the internet to delete your account."
  phone has unsent changes → Send now (must finish) | Discard (asked twice) | Cancel      (F10)
GET /api/account/deletion  → the date, what goes, what stays (counts), how you'll be told,
                             and anything in the way
  last admin               → explain, link to Admin management; stop                      (D8)
  demo shared account      → "Not available in the demo"; stop                            (D14)
Screen: "these stay under your name" with counts, the date, who can undo,
        the backups note, a password field  → [Delete my account]                         (D15)
POST /api/account/deletion { password | code | passkey, platform }
  wrong proof              → "That password isn't right." (5 tries per 15 minutes)
  ok                       → 200 { eraseAfter, receipt }
Phone: clear everything (D12) → "You're signed out. Erased on <date>." → first screen
Web:   sign out → /auth/account-deleted (the date, the status link)
```

### Step 1 on the server (`requestDeletion`)

```
1  lock the users row. Refuse: last admin, demo shared account.
   Already leaving → answer ok with the same date (it doesn't move)
2  set deletion_requested_at; raise both session versions; clear reset and verification codes
3  delete: the admins row (noted on the ledger), push devices, unused Telegram link tokens,
   open sign-in confirmations, OIDC rows
4  count what will be kept (D4); list the patients to hand over
5  write the account_deletions row: leaving, erase_after = now + 7 days, the receipt's hash
   ── commit ──
6  Telegram message and email with the date (where each exists); notice to admins
```

Steps 1 to 5 are one transaction: all of it happens or none of it.

### Step 2 on the server (`eraseAccount`)

Called by the sweep (D16) and after a restore (D10).

```
before  read the email address and the Telegram chat into memory, for the last messages
1  lock the users row. Stop unless it is still leaving and its date has passed.
   Already erased → answer ok
2  count what is kept (D4)
3  leave: care teams (ended, current-team list and patient Telegram threads updated),
   coordinator cleared, staff threads marked as left, system groups
4  delete the remaining "delete" rows and the account notices
5  blank the emails kept inside records
6  nothing kept → delete the users row      otherwise → make it a former-staff row (D3)
7  ledger row: erased, outcome, counts, patients handed over
   ── commit ──
8  delete files; anything that fails stays in files_pending
9  last Telegram message, "it's done" email, notice to admins
```

Steps 1 to 7 are one transaction.

### Undo (`cancelDeletion`, admin on the web)

```
POST /api/admin/POST/account-deletions/undo { id, reason }
1  UPDATE users SET deletion_requested_at = NULL
     WHERE id = … AND deletion_requested_at IS NOT NULL AND deleted_at IS NULL
   0 rows → 409 "This account was already erased."
2  put the admins row back if was_admin
3  ledger row: cancelled, by whom, reason
   ── commit ──
4  tell the person (email, Telegram); the status page now says "restored"
```

### The sweep

```
maybeSweep()   called from GET /api/health and from the session check
  less than an hour since this process last ran it → return
  otherwise → remember the time, start sweepDueDeletions(), don't wait for it

POST /api/account/deletion/sweep (service key)
  → sweepDueDeletions() now → { erased, filesRetried }

sweepDueDeletions()
  up to 20 ledger rows with status leaving and erase_after in the past → eraseAccount each
  up to 20 ledger rows with files_pending → try the files again
  one failure is logged and doesn't stop the rest
```

### After a restore

```
executeRestore(...) finishes
  → add ledger rows from the backup that this server doesn't have
  → for each user in the ledger: bring the users row in line (table in D10)
  → the restore result says, for example,
    "2 deleted accounts were removed again; 1 account is still leaving"
```

### A device that still has the account

```
launch / foreground → GET /api/user/check-authorization
  410 { code: "account_leaving", eraseAfter } → clear everything (D12),
                                                "This account is being deleted on <date>"
  410 { code: "account_deleted" }             → clear everything, "This account was deleted"
  anything else                               → as today
```

## Admin and user experience

### Who can do what

| Account | Alone | Needs someone else |
| --- | --- | --- |
| Waiting for approval | Delete from the waiting room. Signed out now; the row is removed after seven days | Undo: an admin |
| Denied | Same | Same |
| Created by an admin, not confirmed yet | Can't sign in, so can't | An admin starts it |
| Approved | Delete from the profile. Signed out now; after seven days becomes former staff if they wrote anything | Undo: an admin. Admins are told at once |
| Admin, not the last | Same; the admin role stops at once | Undo: another admin; the role comes back |
| The last admin | Can't | Make another admin first, then delete |
| Can't sign in (lost password, left) | Password reset, then delete; or write to the organization | An admin starts it (D9) |
| Leaving, changed their mind | Can't sign in, so can't undo | An admin undoes it (D17) |

### The confirm screen (phone and web, same text)

Required content, in this order:

1. **"These stay, under your name."** "The notes, orders, prescriptions and messages you wrote
   stay in <organization>'s records, with your name and role." Then the counts, for example "212
   notes, 40 prescriptions, 3 orders, 96 messages". When there are none: "You haven't written any
   records here, so nothing is kept." (Wording: Q12.)
2. **"What happens now."** "You're signed out on every device. Nobody can sign in to this
   account."
3. **"Erased on <date> (in 7 days)."** Your sign-in (password, authenticator, passkeys, Telegram
   link), your profile, photo and licence documents, your settings and notifications, your
   feedback.
4. **"Changed your mind?"** "Until <date>, an admin at <organization> can undo this. You can't
   undo it yourself, because you'll be signed out." With the organization's contact address when
   it has one.
5. "Backups <organization> already made may still hold your details until they are deleted."
6. How you'll be told when it's done: "by email", "in Telegram", "on this phone", whichever apply
   on this server.
7. Password field, **Delete my account**, **Cancel**.

### Phone

- **Profile:** a **Delete account** row below **Logout**, in the warning colour.
- **Waiting room:** a **Delete my sign-up** link under **Sign Out**.
- **After the confirm:** "You're signed out. Your account at <organization> will be erased on
  <date>. An admin there can undo this until then."
- **First screen, afterwards:** the status card (D21), with **Dismiss** once it shows an end
  state.
- **Former-staff icon** in staff threads and patient messages; a "Former staff" tag on notes (D19).
- **Admins:** a read-only "Leaving and deleted accounts" section with a count badge. No **Undo**
  and no **Delete account…** on the phone.
- **It can't:** pause or hide an account, erase at once, undo, or delete while offline.

### Web

- **My profile:** a **Delete account** card at the bottom; the confirm screen opens as a dialogue.
- **Sign-in page:**
  - When sign-in fails because the account isn't approved, a **Delete this sign-up** link leads
    to `/auth/delete-account` (email, password, the same confirm screen). It answers the same way
    whether or not the email exists.
  - A leaving account that signs in with the right password sees "This account is being deleted
    on <date>. To keep it, ask an admin at <organization>."
- **`/auth/account-deleted`:** the date, who can undo, and a link to the status page to keep.
- **Former-staff icon and tag** as in D19.

### Admin (web): "Leaving and deleted accounts"

One section, two groups, a count badge on its tile showing how many are leaving.

**Leaving** (soonest first):

| Shown | Detail |
| --- | --- |
| Photo, name, role | Their real photo and name: an admin has to recognise them |
| Asked | "15 Dec, by themself" or "15 Dec, by <admin>" |
| Time left | "5 days left" with a thin bar that fills; "Due now" when the date has passed and the sweep hasn't run |
| Patients to hand over | "3 patients", opens the list, each linking to the chart. "None" when clear |
| **Undo** | Asks "Restore <name>'s account? They can sign in again with their old password." and for a reason: *they asked*, *started by mistake*, *other* |

**Deleted** (newest first, paged):

| Shown | Detail |
| --- | --- |
| Who | Former-staff icon with the name and role when a former-staff row exists; "Removed, nothing kept" when not |
| When, by whom | "22 Dec, asked 15 Dec by themself" |
| Kept | Small chips: "212 notes", "40 prescriptions" |
| Files | Nothing when clean. "Files still to remove" with **Retry** when storage failed |

Also:

- **New Signups, Existing users, Denied users:** a **Delete account…** action per row. The confirm
  names the person, shows what stays and the date, and says they'll be emailed. Not shown on
  admins' rows.
- **The admin notice at step 1** carries one line: "<name> is leaving on <date>. 3 patients need a
  new lead." It opens the section.
- **Database backups:** backups made before the latest request or deletion carry a note: "Made
  before N account deletions. Restoring here removes them again. On another server it brings them
  back."
- **It can't:** hold a deletion back, erase sooner, undo after the erasure, show who a removed
  account was, show erased details, or delete another admin's account.

## Edge cases

### Account states

| Case | Handling | Phase |
| --- | --- | --- |
| Waiting or denied, wrote nothing | Signed out at once; row removed after seven days; the email can sign up again then | 1 |
| Denied after working for a while | Former staff, like anyone who wrote records | 1 |
| The last admin | Refused with the reason (D8) | 1 |
| Two admins ask at the same moment | The admin rows are locked in the transaction; the second is refused as the last admin | 1 |
| One admin is leaving, the other asks too | Refused: the leaving one doesn't count (D8) | 1 |
| The only user of a server (also its admin) | Refused as the last admin. The docs say how to shut a server down | 1 |
| The last user row, with no admin left | Kept as former staff even if nothing points at it (F15) | 1 |
| Delete pressed twice, or the reply is lost | The old session no longer works. The phone's next check sees `account_leaving`, clears itself and shows the date, without a status card. A repeat on the web's email-and-password page answers ok with the same date | 1, 3 |
| Asked, undone, asked again | A new ledger row and a new seven days | 1 |
| Leaving person signs up again with the same email | "That email already has an account", as for any taken email, until step 2. Then a new account with a new id; old records stay with the former-staff row and the two aren't linked | 1 |
| An admin approves, re-approves or denies a leaving account | Refused: "This account is being deleted. Undo that first." (D18) | 1 |
| An admin approves or re-approves a former-staff row by id | Refused by the check on `users` | 0 |
| An admin sends a reset link or an email to a leaving or former-staff account | Refused; `sendEmail` also skips `.invalid` addresses | 1 |
| An admin starts a deletion, the person disagrees | They get the email with the date and the contact address; any admin can undo | 2 |
| An admin undoes a deletion the person wanted | The person is told, and can ask again at once. See Q13 | 2 |

### Sign-in methods and sessions

| Case | Handling | Phase |
| --- | --- | --- |
| No password on the account (passkey only) | Confirm with a passkey or authenticator code (D7) | 1 |
| A second phone or a browser is still signed in | Refused at its next request; the phone clears itself (D12) | 1, 3 |
| Leaving person tries the password | After a correct password: "being deleted on <date>, ask an admin". No session | 1 |
| Leaving person tries a passkey | Same answer after the passkey verifies. No session | 1 |
| A password reset link or code issued before the request | Cleared at step 1; the reset routes also refuse the account (D18) | 1 |
| A reset asked for during the seven days | Answered like an unknown email; nothing is sent | 1 |
| A sign-in is half done (waiting for a code or a Telegram tap) | Open confirmations are deleted at step 1; the second step refuses the account | 1 |
| Staff Telegram bot, during the seven days | Got the step 1 message. Ordinary notices are dropped. `/stop` still disconnects | 1 |
| Staff Telegram bot, at step 2 | The last message goes to the chat noted before the erasure, then the link is removed | 1 |
| Staff Telegram bot, after an undo | "Your account was restored." Notices flow again; the link was never removed | 1 |
| Push devices | Deleted at step 1. After an undo the phone registers again at sign-in | 1 |
| Another tool signed in through OIDC | Its grant and tokens are deleted at step 1; a new sign-in there is refused | 1 |
| Passkey still saved in the phone's password manager | Works again after an undo; useless after step 2. The signed-out screen says it can be removed after the date | 3 |
| Authenticator app still shows the entry | Same | 3 |
| Old bot messages in the person's Telegram | We can't count on removing them (verify against the Bot API). They hold what the person's notice setting allowed | 1 |
| Someone tries passwords against the delete routes | Same limit as D7, per account and per address | 1 |
| Someone guesses receipts on the status route | Long random value, rate limit per address; the answer holds a state and a date only | 1 |

### The timer and undo

| Case | Handling | Phase |
| --- | --- | --- |
| Undo in the same moment the sweep erases | One conditional update against one row lock; one wins (D17). A losing undo says "already erased" | 1 |
| Two web processes sweep at once | Each account is locked before erasing; the second finds it done | 1 |
| The web process restarts | The hourly limit is in memory, so the sweep runs at the first health check | 1 |
| No health check, no traffic for a week | Erased at the next request (D16). The docs give the scheduler call for such installs | 1, 2 |
| The server was off on the date | Erased when it starts. The admin section shows "Due now" until then | 1, 2 |
| One account fails to erase | Logged; the rest go on; the next sweep tries again | 1 |
| Many due at once | 20 per run; the rest in the next run | 1 |
| The server clock or time zone | Dates are stored in UTC and shown in the viewer's time zone | 1 |
| Seven days must be tested | Each row stores its own `erase_after`; tests set it in the past. No waiting in tests | 1 |

### The phone

| Case | Handling | Phase |
| --- | --- | --- |
| Unsent changes on this phone | Sent first, or discarded after two confirms (F10) | 3 |
| Unsent changes on another device | Lost: that device is refused and clears itself. The screen warns "you're signed in on N devices" (from `push_devices`). An undo doesn't bring them back | 3 |
| Offline | The row explains; nothing is queued | 3 |
| In a call | The row is disabled until the call ends | 3 |
| The app is closed right after the server confirms | The launch check sees `account_leaving` and clears then | 3 |
| Server confirmed, clearing fails halfway | Clearing can be run again; it also runs at the next launch | 3 |
| A phone with an older app version | Its tokens stop working and it gets no new sync token (D11). The encrypted file stays until the app is updated or removed. The web screen says to remove the app from other devices | 2 |
| The status card, server unreachable | Shows the date it already knows; asks again next launch | 3 |
| The app is deleted and reinstalled | The receipt is gone. Email or Telegram still tell; the organization can be asked | 3 |
| Downloaded translation and voice models | Kept: not personal | 3 |
| Recent servers list | Kept: holds no account data | 3 |
| Phone hasn't finished its first sync | No former-staff icons until the local `users` table holds other people (D19) | 3 |

### Records, lists and who wrote them

| Case | Handling | Phase |
| --- | --- | --- |
| A screen looks the author up by id | Finds the row (leaving, or former staff) and shows the name with the former-staff icon | 2, 3 |
| The person is a patient's lead or coordinator | Stays so during the seven days; listed for admins at step 1. At step 2: membership ended, coordinator cleared | 1 |
| A patient writes during the seven days | The rest of the care team is notified as today. The leaving person gets nothing | 1 |
| A patient whose only care-team member is leaving | First in the admin's hand-over list. See Later for a reminder | 2 |
| Colleagues looking for the person | Not in call contacts, new-message search, "send patient to", specialty choices or mission members (D18) | 0, 1 |
| A colleague writes in a thread the person is in | Delivered to the thread. The person reads it only if undone | 1 |
| A call to the person | Not offered; the calls route refuses a callee who isn't live | 1 |
| Prescriptions they wrote that are still valid | Stay valid. The count is in the admin notice | 1 |
| Scheduled follow-up messages to patients | Still go out: `patient_follow_ups` doesn't record who scheduled them. Known gap | 1 |
| Their unfinished patient drafts | Kept during the seven days, deleted at step 2; the count is on the confirm screen | 1 |
| A one-to-one staff thread | The other person keeps the thread and its history | 1 |
| System groups (by role or specialty) | Removed directly at step 2; `leaveThread` refuses these (F16) | 1 |
| A new foreign key to `users` is added later | The Phase 0 test fails until it's classified | 0 |
| Admin phones holding the person in their local `users` table | The row leaves at the next sync after step 1 (D11) | 1 |
| A denied colleague on a non-admin phone | Also shown with the former-staff icon (D19) | 3 |

### Backups and restore

| Case | Handling | Phase |
| --- | --- | --- |
| Backup made during the seven days, restored on the same server | The mark and the ledger row travel with it; the date keeps counting from the original request | 2 |
| Backup made during the seven days, restored after the date | Erased before the restore reports done | 2 |
| Backup made during the seven days, restored after an undo | This server's ledger says `cancelled` and wins: the mark is cleared | 2 |
| Backup made before the request, restored during the seven days | The ledger still says `leaving`: marked again, sessions ended again | 2 |
| Older backup restored after a deletion completed | Erased again before the restore reports done (D10) | 2 |
| "Replace everything" restore | The ledger isn't truncated; same as above | 2 |
| Restore of the auth bundle (passkeys, authenticator secrets) | Same pass removes them for erased accounts | 2 |
| Any backup restored onto a new server | It brings its own ledger: leaving accounts keep their date there, and overdue ones are erased by the first sweep. An account erased *after* that backup was made comes back. Not solvable from here; the backup's note and the docs say so | 2 |
| Backup made after the deletion | Carries the ledger and the former-staff row | 2 |
| Backup files already stored or downloaded | Still hold the person's details. Disclosed before confirming (Kyle, Q10) | 2 |
| First-run setup from a backup (`setup/restore`) | Goes through `executeRestore`, so the same pass applies | 2 |

### Telling the person

| Case | Handling | Phase |
| --- | --- | --- |
| The server sends no email | No emails. The confirm screen doesn't promise one. Telegram if linked; the status card and status link always (D21) | 1, 3 |
| Email is set up but a send fails | Logged, not retried. The status page is still right | 1 |
| The "it's done" email | Sent right after the erasure commits, to the address read beforehand (D15) | 1 |
| No email, no Telegram, deleted from the web | The signed-out page gives the status link to keep | 2 |
| An admin started it | The person has no receipt on a device; the email carries the status link. With no email they learn it at their next sign-in try | 2 |

### Files

| Case | Handling | Phase |
| --- | --- | --- |
| Object storage is down at step 2 | Database part completes; prefixes wait in `files_pending`; the next sweep and **Retry** try again | 1, 2 |
| Licence files stored under the older key shape | Found through `users.medical_licenses` before the row is erased | 1 |
| Photos and voice notes they added to charts or messages | Part of those records; kept | 1 |
| Their photo during the seven days | Still stored; shown only to admins in the Leaving group. Everyone else sees the former-staff icon | 2 |

### Demo and review

| Case | Handling | Phase |
| --- | --- | --- |
| A demo visitor taps Delete account | The whole screen shows; the last step answers "Not available in the demo" | 1 |
| A reviewer wants to see a real deletion | The review notes carry an account that isn't shared with visitors. They see the confirm, the sign-out and the date. See Coordinating with for where that account lives | 3 |
| A reviewer asks why it isn't instant | The review notes explain: sign-in ends at once, erasure follows in seven days, as the screen says | 3 |
| A server with sign-up switched off | Deletion is still offered: accounts exist | 3 |

## Phases

Phase 0 can start now. Phase 1 waits for `fix-mobile-auth` to merge (Kyle, Q8).

### Phase 0: groundwork, no behaviour change

- [ ] `apps/web/lib/account-deletion/references.ts`: the lists from the Data model with the step
      for each delete, and `countKept(userId)`
- [ ] Test: every foreign key to `users` in `apps/web/db/schema` is classified (56 today)
- [ ] `users.deletion_requested_at`, `users.deleted_at`, the check, and `account_deletions`
      (`apps/web/db/schema/users.ts`, new `accountDeletions.ts`); migration generated with
      `pnpm --filter web db:generate`; baseline with `pnpm --filter web db:baseline`, checked with
      `pnpm --filter web db:baseline:check`
- [ ] `apps/web/lib/users/active.ts`: `liveAccount`, `assertLive`, `formerStaffIds` (D18, D19)
- [ ] Apply `liveAccount` to the 18 list, picker and sender routes and the sender helpers named in
      D18. Leave the 7 "left alone" routes as they are. Recount first (F17)
- [ ] Test: with one leaving row and one former-staff row seeded, none of the 18 routes returns
      either, and the 7 still count them
- [ ] `apps/web/lib/account-deletion/files.ts`: the storage prefixes for a user (F13), listing only
- [ ] Backups: the two `users` columns and `account_deletions` in
      `apps/web/lib/backup/columnMaps.ts` and `packages/shared/src/admin/types.ts`; a restore
      merges the ledger without changing rows it has
- [ ] `pnpm --filter web test` and `pnpm --filter web check-types` pass

**Done when:** a server with no leaving or deleted accounts answers every request as before, a
backup made and restored locally round-trips the additions, and adding an unclassified foreign key
to `users` in a scratch branch makes the test fail.

### Phase 1: the server can do both steps (no screens yet)

Blocked until `fix-mobile-auth` is on `main`.

- [ ] `apps/web/lib/account-deletion/request.ts` (`requestDeletion`), `erase.ts` (`eraseAccount`,
      reusing the helpers in F16), `cancel.ts` (`cancelDeletion`), as in Flows
- [ ] `apps/web/lib/account-deletion/sweep.ts`: `sweepDueDeletions` and `maybeSweep`; called from
      `GET` in `app/api/health/route.ts` and from `applyCurrentAccountState` in `lib/dal.ts` (D16)
- [ ] `POST /api/account/deletion/sweep` (`app/api/account/deletion/sweep/route.ts`), checked with
      `validateApiKey` like the Telegram cron route
- [ ] `apps/web/lib/admins/lastAdmin.ts`, used by `requestDeletion`,
      `admin/POST/admin-mgmt-remove` and `admin/management` (D8)
- [ ] `GET` and `POST /api/account/deletion` (`app/api/account/deletion/route.ts`), with
      `allowPending`, the proof check (D7) and the rate limit. The `GET` answer holds everything
      the confirm screen needs: counts, date, which notices this server can send
- [ ] `GET /api/account/deletion/status` (`app/api/account/deletion/status/route.ts`), public, by
      receipt (D21). The three `account/deletion` paths added to the public routes in
      `apps/web/proxy.ts`; each does its own check
- [ ] `user/check-authorization` answers `410 account_leaving` (with the date) and
      `410 account_deleted`
- [ ] The session check, sign-in, reset and sync-token rows of D18, and the "adding a person"
      routes with `assertLive`
- [ ] Session versions raised with the helpers `fix-mobile-auth` brings (F7); OIDC rows deleted;
      Zitadel checked (D6)
- [ ] `resolveRecipient` in `apps/notifications-server/outbox.go` drops ordinary notices for an
      account that isn't live; the deletion messages go as link events to the noted chat
- [ ] Emails in `apps/web/utils/emails/`: started, done, restored. `sendEmail` skips `.invalid`
      addresses; one helper says whether this server sends email (F20)
- [ ] Admin notice at step 1 and step 2 (type `system_notification`, through `sendToAdmins`)
- [ ] Sync rules: the condition in the five queries (D11); deploy the sync service
- [ ] Demo: when `isDemo()` exists, refuse for shared seeded accounts (D14)
- [ ] An end-to-end script on a scratch database: sign up, approve, write a note, an order and a
      message; ask to delete; check sign-in is refused and nothing is erased; undo and sign in;
      ask again; set `erase_after` in the past; call the sweep route; check every row in both
      lists

**Done when:** against a local server,

- after a request, the old phone token and web cookie are refused, the right password gets "being
  deleted on <date>", and the profile, passkeys and notes are all still there;
- the `GET` answer names the kept records with their counts;
- an undo lets the same password sign in again, and an admin gets the admin role back;
- with `erase_after` moved into the past, one call to the health route erases the account within
  the same minute: a waiting account leaves no row with its id in any table except the ledger; a
  doctor who wrote a note leaves the note with its author name, a former-staff row, and no sign-in,
  device or settings rows;
- an undo sent right after that answers "already erased";
- the last admin is refused;
- with storage stopped, the erasure still completes and `files_pending` lists the prefixes;
- with no email key set, both steps complete and the status route answers by receipt.

### Phase 2: web (the feature goes live for web users)

- [ ] **Delete account** card and the confirm screen as a dialogue in
      `apps/web/components/user-profile/`, with the seven required parts (the "stay under your
      name" part first, with counts)
- [ ] `/auth/delete-account` and `/auth/account-deleted` under `apps/web/app/auth/`; link from the
      "not approved" message on `auth/login`; the "being deleted on <date>" message there
- [ ] Former-staff avatar: `formerStaff` on `apps/web/components/ui/avatar.tsx`; `formerStaff` in
      the responses that carry a person; the tag on notes, orders and care-team history (D19)
- [ ] Admin: **Delete account…** in `new-signups`, `existing-users` and `denied-users`
      (`apps/web/components/adminDashboard/sections/`), `app/api/admin/POST/delete-account`
- [ ] Admin: section `account-deletions` (**Leaving and deleted accounts**):
      `sections/account-deletions/` View and ViewModel, an entry in `sectionRegistry.ts`, the id in
      `packages/shared/src/admin/constants.ts`, the optional tile badge; routes
      `app/api/admin/GET/account-deletions`, `app/api/admin/POST/account-deletions/undo`,
      `app/api/admin/POST/account-deletions/retry-files`
- [ ] Restore: the pass after `executeRestore` (`apps/web/lib/backup/restoreService.ts`, D10), its
      line in the restore result, and the note on older backups in `database-backups`
- [ ] Docs: `clinicians/getting-started.mdx` (deleting your account, the seven days),
      `admin/users.mdx` (the section, undo), `leadership/data-and-privacy.mdx` (what is kept and
      why), `self-hosting/backups.mdx`, `self-hosting/running-your-server.mdx` (the timer and the
      optional scheduler call). Then `node apps/docs/scripts/code-refs.mjs`
- [ ] Legal text: the retention lines in `packages/shared/src/legal-content/privacy-policy.ts` and
      `templates/staff.ts` say where the button is and name the seven days
- [ ] A browser pass over each new screen, signed in as a doctor, an admin and a waiting user

**Done when:** in a browser,

- a doctor opens Delete account and reads, before anything else, that their notes and
  prescriptions stay under their name, with the right counts and the date;
- after confirming they can't sign in, and the sign-in page tells them the date;
- an admin sees them under Leaving with the days left and their patients, the tile shows "1", and
  **Undo** lets the doctor sign in again;
- after the date has passed, the admin sees them under Deleted with the kept counts, and their
  messages show the former-staff icon next to their name;
- restoring a backup made before the request leaves the account leaving or deleted, and says so.

### Phase 3: phone app (needs an app release)

- [ ] **Delete account** row and the confirm screen in `apps/mobile/src/screens/user-profile/`,
      with the seven required parts; **Delete my sign-up** in
      `apps/mobile/src/screens/WaitingRoomScreen.tsx`
- [ ] `deleteAccount()` in `apps/mobile/src/services/AuthService.ts`; the unsent-changes step from
      `LocalDataGuard.ts`
- [ ] One clearing function (D12) built on `clearLocalData`, `TokenStorage.clearAll`,
      `EncryptionKeyManager`, `MediaService` and the push service; used after the confirm and on
      `account_leaving` or `account_deleted`
- [ ] Account check on launch and foreground (`AuthContext.tsx`), handling both codes
- [ ] The status card on the first screen, fed by the kept receipt (D21). Confirm in this phase
      whether that is `ServerChoiceScreen.tsx` or `LoginScreen.tsx` for a phone that has a server
- [ ] Former-staff avatar: `formerStaff` on `apps/mobile/src/components/ui/Avatar.tsx`, set by the
      "no local row" rule in staff threads and patient messages; the tag on notes (D19)
- [ ] Admin: a read-only "Leaving and deleted accounts" section (`ADMIN_SECTIONS` in
      `apps/mobile/src/components/admin/AdminDashboardView.tsx`, methods in
      `utils/admin/adminApi.ts`), with the accordion's badge
- [ ] `pnpm --filter mobile check-types` and `pnpm --filter mobile test`; run on a simulator and a
      real iPhone
- [ ] Docs: `clinicians/mobile-app.mdx`; `publishing/store-review.mdx` (replace "doesn't offer
      this yet" with where the button is, the seven days, and a line for the review notes)

**Done when:** on a simulator,

- the confirm screen says, first, that the person's records stay under their name, with counts,
  and gives the date;
- a signed-up account can ask from the waiting room and an approved one from the profile;
  afterwards the app is on the first screen with the status card, airplane mode shows no patients,
  and signing in with the old details gives the "being deleted" message;
- a second simulator signed in to the same account clears itself when brought to the foreground;
- after an admin's undo the card says "restored" and the old password works;
- after the date, the card says "erased", and a colleague's phone shows the former-staff icon on
  that person's messages.

### Later

- Undoing your own request, if Q11 goes that way.
- A reminder to admins two days before the date when patients still wait for a new lead.
- Export "my data" before deleting.
- Starting or undoing a deletion from the admin screens on the phone.
- "Erase now" for admins, and a setting for the length of the wait.
- A button to delete backups made before a deletion.
- Removing the saved passkey from the phone's password manager (not checked whether iOS allows it).

## Open questions

New since Kyle's answers. They are on the question page (board `account-deletion-round2`). Work
goes on with the default until he answers.

| # | Question | Recommended default |
| --- | --- | --- |
| Q11 | May a person cancel their own deletion during the seven days, or only an admin? | Only an admin, as answered for Q1. Sign-in really is closed, and there is one way back. The cost: someone who tapped by mistake has to reach an admin within a week. |
| Q12 | How does the confirm screen explain why records stay: "<organization> keeps these as part of its patient records", or "must keep these by law"? | "keeps these". We haven't checked any country's law, and each organization answers for its own. An organization can say more in its own privacy text. |
| Q13 | An admin can undo a deletion the person still wants. Limit that? | No limit. Every undo is logged with a reason, the person is told each time, and they can ask again at once. |

## Rules for agents working on this

- pnpm only. Conventional Commits. One phase per branch. Rebase on `main` before each phase.
- Phase 1 doesn't start until `fix-mobile-auth` is on `main`.
- Migrations are generated, listed in `_journal.json`, and the baseline is regenerated. Don't
  write migration numbers into this plan or into code comments.
- Nothing about deletion goes into the mobile schema. Sync rules change only as in D11.
- Account deletion never deletes or rewrites a clinical row. If a task seems to need it, stop and
  ask.
- Step 1 removes only what the next sign-in creates again, plus the admin role it remembers. If a
  task wants step 1 to erase more, stop and ask: undo depends on it.
- Every new foreign key or plain column that points at a user is classified in `references.ts` in
  the same PR.
- All three actions go through `requestDeletion`, `eraseAccount` and `cancelDeletion`. No route
  sets the mark or deletes a `users` row itself.
- "Is this account live" is asked through `liveAccount` or `assertLive`, never spelled out in a
  route.
- The ledger never stores a name, an email or free text.
- Don't wait in tests. Move `erase_after` instead.
- No real names, emails or tokens in tests; no long hex or base64 literals.
- Don't change D or F numbers; add new ones at the end.
- User-facing docs ship in the phase that makes the feature live (2 for web, 3 for the phone).
  After moving or renaming files the docs quote, run `node apps/docs/scripts/code-refs.mjs`.
- Add new edge cases to the tables above in the same PR.

## Coordinating with

- **Demo** (`docs/features/demo-mode-plan.md`):
  - The demo uses shared seeded accounts, so deleting one would lock out every other visitor until
    the reset. Deletion is refused there at the last step (D14). That plan's policy file
    (`lib/demo/policy.ts`) gets the `/api/account/deletion` routes and the admin routes.
  - Both plans are needed for the same App Store submission. A reviewer who looks for account
    deletion in the demo must find the button and the screen (Kyle, Q6).
  - The reviewer's throwaway account has to survive the demo's nightly reset. Proposal: the demo
    seeder adds one account that isn't offered to visitors and isn't blocked from deleting; its
    password goes only in the review notes; the reset brings it back. Agree this with the demo
    work before Phase 3.
  - Two outside calls with the same service key: the demo's `POST /api/demo/reset` and this
    plan's `POST /api/account/deletion/sweep`. Document them side by side; ours is optional (D16).
  - Whichever lands second adds the other's pieces: `account_deletions` to the demo reset's table
    lists, `isDemo()` to `requestDeletion`.
  - The store-review docs page is edited by both in their phone phases.
- **`fix-mobile-auth`** (unmerged branch): owns ending sessions (F7), and rewrites `lib/dal.ts`
  around `applyCurrentAccountState`. Phase 1 builds on it and doesn't add a second way.
- **Organization sign-in** (`docs/features/organization-sign-in-plan.md`): owns
  `LocalDataGuard` and the first screen. Phase 3 calls them, and adds the status card to that
  screen.
- **Staff bot** (`docs/features/staff-bot-plan.md`): the deletion messages use its outbox; the
  link is removed with `disconnectStaffBot` at step 2.
- **Backups** (`docs/features/database-backup-and-restore`): Phase 0 and 2 add one table, two
  columns and one pass after restore.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Groundwork | Not started. Can start now |
| 1 Server | Blocked: waits for `fix-mobile-auth` to merge |
| 2 Web | Not started |
| 3 Phone app | Not started |

Next task: Phase 0. In parallel, get `fix-mobile-auth` merged so Phase 1 can follow, and Kyle's
answers to Q11 to Q13.
