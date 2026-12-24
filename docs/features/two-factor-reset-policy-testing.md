# Who may reset two-factor sign-in: testing checklist

Plan: D12 and Q1 in [two-factor-recovery-plan.md](./two-factor-recovery-plan.md). Branch
`feat/2fa-reset-policy` (off `feat/2fa-recovery`).

## Checked automatically

- Web type check: no new errors (the one in `scripts/migrate-license-keys.ts` was there before).
- Web tests: 986 pass, 0 fail. New: `app/api/admin/POST/two-factor-reset-requests/resetPolicyRoutes.test.ts`
  (stand-in database: `off` answers 403 on every step and writes nothing, `two_admins` refuses the
  one-admin reset, input checks), `lib/staff-bot/accountNotices.test.ts` (linked only, failures
  swallowed, wording), `lib/org/validate.test.ts` (the setting's values); staff bot template privacy
  test covers the two new notice kinds. Shared: `src/2fa/resetPolicy.test.ts`.
- Database tests (`lib/twoFactorResetPolicy.db.test.ts`, run with `RECOVERY_TEST_DATABASE_URL` on a
  migrated, seeded scratch database): 7 pass. Default setting; ask, the two other admins told in the
  app and the linked one in the staff bot with the link to the person (no name in the Telegram
  text); one open request per person; the asker and the person can't approve; no code before
  approval; approval resets (authenticator off, code waiting, person told in Telegram); a third
  admin can't make the code; the asker makes it once and it signs in once; logs hold every step and
  never the code; decline changes nothing; requests lapse after 24 h; `off` refuses; account notices
  only for linked people; a setting change is logged and the others are told.
  `lib/recoveryCodes.db.test.ts` still passes (6).
- Migration `0063`: `pnpm db:baseline:check` current; a fresh database installs the baseline; a
  database built at `0062` (with a profile row) applies `0063` through the deploy gate and reads
  `any_admin`.
- `pnpm 2fa:reset <email>` on the scratch database with the setting `off`: resets, prints the code,
  logs "Reset by the server operator"; an unknown email exits 1.
- Browser (local dev server, forged admin sessions): `/admin?section=password-reset&email=…` opens
  the section with the person found; under `two_admins` amira asks (identity box), the waiting list
  shows it, omar sees Approve/Decline and approves, amira makes the code; Organization Profile saves
  `off` and the card then says "Two-factor resets are turned off for this organization."; under
  `any_admin` the direct reset still works.
- Phone: type check 0 errors; jest 483 of 487 pass, the same 4 old failures (App, AdminContext,
  adminApi, SharedComponents mocks). New tests: `utils/admin/__tests__/twoFactorReset.test.ts`
  (`twoFactorResetMode`), `viewModels/admin/__tests__/usePasswordResetViewModel.test.ts` (list,
  ask, approve, make code, refusals).
- iPhone simulator (this branch's bundle, local server, `two_admins`): omar asked by API; amira saw
  the waiting list, opened Huda, approved in the sheet, made the code (shown once).

## For a person

- [ ] Phone: `off` and `any_admin` on the simulator or a phone (only `two_admins` was run).
- [ ] A real staff bot: the request notice's button opens the person in the admin section (web),
      and the reset/password notices arrive for a linked account.
- [ ] Wording of the setting's choices and the request lines.

## Things to know

- The phone has no Organization section; the setting is changed on the web.
- A tap on the phone notice opens Password & 2FA Reset, not the person: the waiting list at the top
  has an Open button for each request.
- `pnpm 2fa:reset` needs the repository's `apps/web` with its dependencies and the server's
  `DATABASE_URL`; the web and migrate images don't include the script.
- Approving resets the account at once; until the code is made, a code nobody knows is waiting, so
  the password alone still doesn't sign in.
