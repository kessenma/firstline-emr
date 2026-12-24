# Two-factor recovery: backup codes and admin reset

Branch `feat/2fa-recovery` (built on `main-next`; web, server and phone).
Testing checklist: [two-factor-recovery-testing.md](./two-factor-recovery-testing.md).

## Goal

Someone who replaced or lost their phone without moving their authenticator app can get back in,
without weakening sign-in for everyone else.

## Why this is needed

- Before this branch, an account whose authenticator was on a lost phone had no way back in: no
  backup codes, and the admin dashboard could reset passwords but not the second step.
- Second steps today: authenticator app (`totp_credentials`), passkeys (`passkey_credentials`),
  approval in the staff Telegram bot. An account with an authenticator is always asked for one
  (`lib/signInSecondStep.ts`).

## Options looked at

| Option | Covers | Verdict |
| --- | --- | --- |
| A small vision model checks a photo of an ID | Reads text on a card | No: it can't match a face to the ID, check liveness or spot a fake. A photo of someone else's ID would pass |
| Paid identity check (Stripe Identity, Persona) | Self-serve with face match | Later, if organizations ask; costs per check and sends ID photos to a third party |
| **Backup codes** | People who planned ahead | Built |
| **Admin reset with a temporary code** | Everyone else; an admin knows their staff | Built. This is what Okta's "temporary access code" does; the identity check is a person, not a model |

## Outcome

- **Backup codes**: ten one-time codes the person makes in **Profile → Manage 2FA → Backup codes**
  (password asked again). Any one of them works in place of an authenticator code, once.
- **Admin reset**: in **Admin → Password & 2FA Reset**, after finding the person, an admin resets
  their two-factor sign-in and gets one temporary code (24 hours, works once) to give them in person
  or on a call. The person signs in with password + code and sets up their authenticator again.

## Non-goals

- No automated identity check (no ID photos, no model).
- No self-service reset by email or SMS: the email account may be the one that was taken over.
- No reset of one's own account; another admin does it.

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| D1 | Codes are 10 characters from 32 (no 0/1/I/O), shown `ABCDE-FGHJK`; bcrypt hashes only | Easy to read out over a call; ~50 bits per code, and a password is still needed |
| D2 | Wrong recovery codes count with wrong authenticator codes (5 per 15 min, `lib/totpAttempts.ts`) | One limit per account for all guessable second steps |
| D3 | A reset removes the authenticator, passkeys and unused backup codes **when the admin resets**, not when the code is used, and ends every phone and web session | The old phone may be stolen and still signed in |
| D4 | While a temporary code waits, sign-in always asks for a second step (only `recovery` is offered unless Telegram approval is on) | Otherwise the password alone would sign in, since the account has no second step left |
| D5 | After the temporary code is used, the account is `setup_pending` with the setup period already over | Under `REQUIRE_2FA_LOGIN`, the next password-only sign-in goes to setup; the web profile opens its two-factor part with a notice right away |
| D6 | Telegram sign-in approval is left connected by a reset | It lives in the person's Telegram account, not on the phone; see Q1 |
| D7 | The table is server-only: not synced, not in backups | People make a new set after a move; temporary codes expire within a day |
| D8 | Adding an authenticator to an account that already has another second step needs that account's session | Keeps "password alone" from adding a second step of one's own. First-time setup on an account with none works as before |
| D9 | The admin ticks "I confirmed who this person is" before the reset | Makes the check a deliberate step; the reset is logged in `user_profile_logs` with the admin's id |

## Data model

`two_factor_recovery_codes` (migration `0062_two_factor_recovery_codes`):
`id`, `user_id` (cascade), `kind` (`backup` | `admin_reset`), `code_hash`, `created_by` (admin,
set null), `expires_at` (temporary codes), `used_at`, `created_at`.
Listed in the demo reset's `WIPE_TABLES`. Not in backup lists (D7).

D12 (migration `0063_two_factor_reset_policy`):

- `organization_profile.two_factor_reset_policy`: `any_admin` (default) | `two_admins` | `off`.
  Backed up with the rest of the profile; read fresh for every reset step.
- `two_factor_reset_requests`: `id`, `user_id` (cascade), `requested_by`, `approved_by`,
  `declined_by` (all set null), `status` (`pending` | `approved` | `declined` | `expired` | `used`),
  `created_at`, `decided_at`, `expires_at` (pending: when it lapses, 24 h after asking; approved:
  when the code must be made by, 24 h after approval). Server-only like the codes: in `WIPE_TABLES`,
  not backed up.

## API

| Route | Who | What |
| --- | --- | --- |
| `POST /api/auth/2fa/recovery` `{email, loginToken, code}` | after the password | Second-step token (`authMethod: "recovery"`), plus `kind`, `remaining`, `setUpAgain`, `setUpBy` |
| `POST /api/auth/mobile-login/verify-2fa` `{loginToken, recoveryCode}` | phone, after the password | Session body plus `recovery: {kind, remaining, setUpAgain, setUpBy}` |
| `GET /api/user/recovery-codes` | signed in | `{remaining, createdAt, setUpAgain: {setUpBy, overdue} \| null}`; in the last 24 hours of a window, also sends the reminder once (D10) |
| `POST /api/user/recovery-codes` `{password}` | signed in | `{codes, createdAt}`, shown once; replaces the old set |
| `GET /api/admin/GET/two-factor?userId=` | admin | What the account has set up, and a waiting code |
| `POST /api/admin/POST/reset-two-factor` `{userId}` | admin, not self; setting `any_admin` | `{code, expiresAt, removed}`; 403 under `two_admins` or `off` |
| `GET /api/admin/GET/two-factor-reset-requests` | admin | `{policy, requests}`: open requests, each with `canDecide` / `canMakeCode` |
| `POST /api/admin/POST/two-factor-reset-requests` `{userId, identityConfirmed: true}` | admin, not the person; `two_admins` | `{request, notified}`; tells the other active admins (app, push, staff bot) |
| `POST .../two-factor-reset-requests/decide` `{requestId, decision}` | another admin, not the asker or the person | `{request}`; on approve the reset happens (a code nobody knows waits) |
| `POST .../two-factor-reset-requests/code` `{requestId}` | the asker or the approver, once, within 24 h of approval | `{code, expiresAt}`; replaces the waiting code |

`GET /api/admin/GET/two-factor` also answers `policy` and the person's latest `request`. The
setting is saved through `POST /api/admin/POST/org-profile` `{twoFactorResetPolicy}`; a change is
logged on the admin's record and the other admins are told. Under `off` every reset step answers
403 "Two-factor resets are turned off for this organization." The server operator's
`pnpm 2fa:reset <email>` (`apps/web/scripts/reset-two-factor.ts`, run in `apps/web` with
`DATABASE_URL`) works under any setting and closes open requests.

Q1: after an admin resets someone's two-factor sign-in (either way), sends a password reset code or
makes a reset link, the person gets a staff bot message when linked
(`lib/staff-bot/accountNotices.ts`, texts in `staffBotText`); never fails the reset.

Shared types and helpers: `packages/shared/src/2fa/recovery.ts` and `resetPolicy.ts`. Server
logic: `apps/web/lib/recoveryCodes.ts` and `lib/twoFactorResetPolicy.ts`. Every step is logged in
`user_profile_logs`. Demo: the profile and admin writes, and the request routes, are blocked
(`lib/demo/policy.ts`); the setting can't be changed there.

## Decisions from Kyle (2026-12-16)

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Should a reset also disconnect Telegram sign-in approval? | Keep it connected (D6). **Also:** when an admin resets someone's password or two-factor sign-in, message the person on Telegram (staff bot, if linked): what happened, and to tell an administrator straight away if they didn't ask for it |
| Q2 | How long should a temporary code work? | 24 hours (`ADMIN_RESET_CODE_HOURS`) |
| Q3 | Should signing in with a backup code ask the person to set up their authenticator again? | **Yes**, with 3 days to do it (D10) |
| Q4 | Should accounts with an authenticator be asked to make backup codes? | Only in the profile. **Also:** make the codes easy to keep: save as a file (iPhone Files, Android, web download), copy, and a hint to screenshot them and add the photo to Favorites (D11) |
| Q5 | Should an organization be able to turn admin resets off, or require two admins? | **Yes**: an org setting, see D12. Kyle asked how password resets work when it's off: the setting covers two-factor resets only; password resets don't change |

Read from Kyle's notes; the follow-ups (Q6, Q7) are on the board with these defaults:

- **D10. Set up again after a backup code.** Signing in with a backup code starts a 3-day window
  (`SET_UP_AGAIN_DAYS`). Until it ends, each sign-in shows a banner (web) or notice (phone) with a
  "Set up now" button, and a reminder goes out 24 hours before the end (in the app, push, and the
  staff bot if linked). Signing in with the authenticator or a passkey after that clears it (they
  still have the phone), as does setting up a new authenticator. When the window is over, the next
  sign-in goes to authenticator setup before the app (Q6). Worked out from the codes table and the
  credentials' `last_used_at` / `created_at`, so no new column.
  - **Built** (branch `feat/2fa-set-up-again`). Rule: `@firstline/shared/2fa` `setUpAgain.ts`;
    server: `apps/web/lib/setUpAgain.ts`. The window starts at the *first* backup code used since
    the last sign of life (an authenticator or passkey sign-in or creation, a used temporary code),
    so more backup codes don't extend it.
  - Sign-in with a backup code now answers `setUpAgain: true` plus `setUpBy` (ISO). Once the window
    is over, it answers `setUpBy: null` and the account gets the D5 treatment (`setup_pending`,
    setup period over), so both clients route to setup as after a temporary code.
  - Web: `components/auth/SetUpAgainBanner.tsx` across the top of signed-in pages ("Set up your
    authenticator again by <date>." + "Set up now" → `/my-profile?twoFactor=again`). When the window
    is over, every page goes to the profile's two-factor part first. The profile's authenticator
    part has **Set up on a new phone** (replaces the authenticator; needs the session, D8).
  - Phone: the sign-in toast names the date; the home screen shows a notice with "Set up now",
    which opens the authenticator sheet (also with **Set up on a new phone**). When the window is
    over, the sheet opens by itself once per visit of the home screen (a soft gate: it can be
    closed).
  - **Reminder**: the web app has no job runner (the notifications server's follow-up cron isn't
    scheduled either), so the reminder is sent on the first `GET /api/user/recovery-codes` inside
    the last 24 hours. Both clients read it after sign-in and when the app opens (web: each page
    change; phone: home screen and return to the front). One `notifications` row
    (`system_notification`, `source_id` = the window's first backup code) dedupes it; it goes out
    through `NotificationService` (in the app, push, staff bot if linked). Someone who doesn't open
    Firstline in the last day gets no reminder; the next sign-in after the window goes to setup.
- **D11. Keeping backup codes.** The phone shares the codes as a `.txt` file (so "Save to Files"
  shows), keeps Copy, and says: "Save the file, or take a screenshot and add it to Favorites in
  Photos." The web keeps Download and adds the same line.
  - **Built**: phone **Save file** writes `backup-codes.txt` to the temporary folder and opens the
    share sheet with it on iPhone; on Android it copies the file into Downloads
    (`react-native-blob-util` MediaStore). Either falls back to sharing the text; the file is
    removed afterwards. No new native dependency. Web: "Save the file, or take a screenshot."
    under the codes. File text: `@firstline/shared/2fa` `backupCodesFile.ts`.
- **D12. Who may reset two-factor sign-in** (Admin → Organization, `two_factor_reset_policy`):
  - **Any admin** (default): as built, not their own account.
  - **Two admins**: the first admin confirms the person's identity and asks; every other admin
    gets an in-app notification and a staff bot message with a link to the request. A second
    admin approves (or declines); the reset happens then. The asking admin then makes the
    temporary code from the same card, within 24 hours. Neither admin can be the person.
  - **Off**: the admin section shows that resets are off. Backup codes still work; someone without
    any needs the server operator, who runs `pnpm 2fa:reset <email>` on the server (Q7).
  - Password resets are not affected by any of these.

## Open questions (defaults are built)

| # | Question | Default built |
| --- | --- | --- |
| Q6 | When the 3 days after a backup code are up, what happens? | The next sign-in goes to authenticator setup before the app |
| Q7 | With two-factor resets off, how does someone with no backup codes get back in? | The server operator runs a command; there's no in-app way |

## Tracking

| Part | Status |
| --- | --- |
| Server: table, sign-in step, routes, limits | Done |
| Round 2: D10, D11 (set up again, keeping codes) | Done |
| Web: sign-in, admin sign-in, profile, admin section | Done |
| Phone: sign-in, profile, admin section | Done |
| Docs: clinicians getting started, admin users | Done (screenshot `users-04`) |
| Round 2: D12 setting and two-admin requests, Q1 Telegram notice | Done (checklist [two-factor-reset-policy-testing.md](./two-factor-reset-policy-testing.md)) |
| Port onto `main` (23 Dec 2026) | Done on branch `feat/2fa-recovery-port`: merged onto `main`'s head of that day by merge `688ae92e`, and `main` merged in once more by `24c0c124`. The two migrations were generated again as the next free numbers after `main`'s last; their SQL is unchanged |
