# Two-factor recovery: testing checklist

Plan: [two-factor-recovery-plan.md](./two-factor-recovery-plan.md). Branch `feat/2fa-recovery`.

## Checked automatically

- Web type check: no new errors (the one in `scripts/migrate-license-keys.ts` was there before).
- Web tests: all pass, including new ones for the sign-in rule (`lib/signInSecondStep.test.ts`),
  authenticator setup (`app/api/auth/totp/totpSetup.test.ts`) and the profile notice
  (`components/user-profile/twoFactorNotice.test.ts`). Shared: `src/2fa/recovery.test.ts`.
- Database tests (`lib/recoveryCodes.db.test.ts`, run with `RECOVERY_TEST_DATABASE_URL` on a
  migrated, seeded scratch database): 6 pass. Ten codes, each once, typed loosely; a new set replaces
  the old; four requests racing with one code let one in; a reset removes the authenticator,
  passkeys and backup codes, raises both session versions and is logged; temporary codes expire after
  24 hours and a newer one replaces an older one.
- End-to-end against a local dev server with `REQUIRE_2FA_LOGIN=true`: 36 of 36 checks pass
  (phone and web sign-in with backup and temporary codes, NextAuth accepting the token, admin
  summary and reset, non-admin and self refused, old sessions ended, setup refused without a
  sign-in while a code waits, the wait after five wrong codes, limits on the two code-check tools).
- Migration `0062` and the baseline: `pnpm db:baseline:check` current; a fresh database applies all
  migrations.
- Docs: `code-refs` resolve.
- Browser (local, dark and light): the second step with "Use a backup or temporary code", the
  temporary-code-only screen, the profile notice and scroll, making a set of codes, the admin card,
  dialog and shown-once code, and the password reset link button.
- iPhone simulator (Release build of this branch, against the local server): sign-in with a backup
  code, sign-in with only a temporary code (field shown straight away, then the "set up again"
  notice), setting up an authenticator in the profile with the session sent, making backup codes
  there, and the admin section's two-factor card, confirmation and shown-once code.
- Phone: type check 0 errors; jest 477 of 481 pass, the same 4 old failures as before (App,
  AdminContext, adminApi, SharedComponents mocks).

## For a person

- [ ] Sign in on the web with a real authenticator, then with a backup code from the profile.
- [ ] As an admin, reset a colleague's two-factor sign-in; give them the code by phone; they sign in
      and set up the authenticator again. Check the email they get (needs `RESEND_API_KEY`).
- [ ] On a real iPhone once this branch is merged and built (checked on the simulator only).
- [ ] Admin sign-in for the identity provider (`/oidc/login`) with a backup code. Not run here: it
      needs a registered client.
- [ ] Wording: the sign-in hint ("Lost your phone? Ask an administrator…"), the reset dialog, the
      profile notices.

## Things to know

- **Phone builds already installed**: their sign-in screen doesn't know `recovery`. After a reset,
  such an app shows no way to enter the temporary code; use the web or a new build. Their profile's
  authenticator setup sends no session, so adding an authenticator there to an account that already
  has a passkey or Telegram approval is refused with "Sign in first…" until the new build.
- **Demo server**: making backup codes and admin resets are blocked like other second-step setup.
- **Backups**: codes are not in backups. After a move to a new server, people make a new set.
- With `REQUIRE_2FA_LOGIN` off, a person who signs in with a temporary code and skips setting up
  the authenticator is left with password-only sign-in. The profile tells them to set it up.

## Found along the way (fixed on this branch)

- The admin password section's **Generate Reset Link** and **Send Password Reset Email** sent no
  user id (the search answers `id`, the page read `_id`), so both failed.
- Phone: every toast and dialog with a second line drew it on top of the first (`lineHeight` 1.75
  read as points). Fixed in `useToast` and `ui/Dialog`.

## Found along the way (not fixed)

- No endpoint removes an authenticator app: the profile's trash button (web and phone) only
  changes what the screen shows.
- `/api/auth/2fa/status` answers by email without a session (the profile uses it).

## Rerun the automatic checks

Scratch helpers live in `~/.hermes/cache/scratch/2fa/` on the Mac mini (not in the repo):
`stack.sh db` (fresh database on :5499), `stack.sh dev` (dev server on :3471), `python3 e2e.py`.
