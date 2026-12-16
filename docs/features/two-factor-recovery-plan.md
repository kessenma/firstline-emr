# Two-factor recovery: backup codes and admin reset

Branch `feat/2fa-recovery` (built on `main-next`); phone side on `feat/2fa-recovery-mobile`.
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

## API

| Route | Who | What |
| --- | --- | --- |
| `POST /api/auth/2fa/recovery` `{email, loginToken, code}` | after the password | Second-step token (`authMethod: "recovery"`), plus `kind`, `remaining`, `setUpAgain` |
| `POST /api/auth/mobile-login/verify-2fa` `{loginToken, recoveryCode}` | phone, after the password | Session body plus `recovery: {kind, remaining, setUpAgain}` |
| `GET /api/user/recovery-codes` | signed in | `{remaining, createdAt}` |
| `POST /api/user/recovery-codes` `{password}` | signed in | `{codes, createdAt}`, shown once; replaces the old set |
| `GET /api/admin/GET/two-factor?userId=` | admin | What the account has set up, and a waiting code |
| `POST /api/admin/POST/reset-two-factor` `{userId}` | admin, not self | `{code, expiresAt, removed}` |

Shared types and helpers: `packages/shared/src/2fa/recovery.ts`. Server logic:
`apps/web/lib/recoveryCodes.ts`. Demo: the profile and admin writes are blocked
(`lib/demo/policy.ts`).

## Open questions (defaults are built)

Also on the question board `two-factor-recovery`.

| # | Question | Default built |
| --- | --- | --- |
| Q1 | Should a reset also disconnect Telegram sign-in approval? | No (D6). If the phone was stolen with Telegram signed in, the admin can disconnect Telegram in the staff bot section |
| Q2 | How long should a temporary code work? | 24 hours, like the password reset link (`ADMIN_RESET_CODE_HOURS`) |
| Q3 | Should signing in with a backup code ask the person to set up their authenticator again? | No: a note on the profile says how many codes are left. Only the temporary code asks |
| Q4 | Should accounts with an authenticator be asked to make backup codes (a nudge after sign-in)? | Not yet: the profile offers them |
| Q5 | Should an organization be able to turn admin resets off, or require two admins? | No setting yet |

## Tracking

| Part | Status |
| --- | --- |
| Server: table, sign-in step, routes, limits | Done |
| Web: sign-in, admin sign-in, profile, admin section | Done |
| Phone: sign-in, profile, admin section | `feat/2fa-recovery-mobile` |
| Docs: clinicians getting started, admin users | Done (screenshot `users-04`) |
