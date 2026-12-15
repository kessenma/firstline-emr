# Demo: testing checklist

Kept next to [the plan](./demo-mode-plan.md). Each phase appends to it in its docs commit.

## Baseline before any change (15 Dec 2026, `main` at 72f3303)

| Check | Result |
| --- | --- |
| `pnpm check-types` in `apps/web` | 1 error, already there (`scripts/migrate-license-keys.ts`) |
| `pnpm test` in `apps/web` | 119 pass, 0 fail |
| `pnpm test` in `packages/shared` | 42 pass, 0 fail |

## Checked automatically

(each phase adds a table: what, how, result)

### Phase 0 (15 Dec 2026, branch `feat/demo-mode`)

Phase 0 changes nothing for a server without `DEMO_MODE`. The checks below are about that, and
about the seed writing the same ids every time.

| What | How | Result |
| --- | --- | --- |
| Types | `pnpm check-types` in `apps/web`, before every commit | 1 error, the one from the baseline |
| Unit tests, web | `pnpm test` in `apps/web` | 178 pass, 0 fail, 22 files (119 before; 59 new) |
| Unit tests, shared | `pnpm test` in `packages/shared` | 47 pass, 0 fail |
| Migration is only the new table | Read `0053_demo_state.sql`; `drizzle-kit generate` again | One `CREATE TABLE`; "No schema changes" |
| Baseline | `pnpm db:baseline:check` | Current, covers `0053_demo_state` |
| Migration on an existing database | Deploy gate (`check-migrations.ts --apply`) on a database seeded at 0052 | "No risky statements", applied, data untouched |
| Migration on an empty database | Same gate on an empty database | Baseline installed through 0053; a second row in `demo_state` is refused |
| Seed gives the same data as before | Old script on a fresh database first (the reference), then the new one; exact row count per table | Equal in all 72 tables (136 rows in 24 of them) |
| Same rows, not just counts | Data dumps of both, with ids, times and password hashes masked, sorted and diffed | 136 rows, 0 differing lines |
| Same ids on every seed | Two fresh databases; primary keys of every table dumped in order and diffed | 73 tables, 137 rows, 0 differences. Control against the old seeder: 271 differing lines |
| Ids match wherever they are used | Full data dumps of the two, ids kept, times and hashes masked | 136 rows, 0 differing lines |
| Script output | Console output of old and new script diffed | Identical |
| Seeding a database with data is refused | Script run again on a seeded database | "Database isn't empty", exit 1, row count unchanged |
| The other refusals | `NODE_ENV=production`; a non-local host in `DATABASE_URL` | Both refused, nothing written |
| Script password still signs in | `bcryptjs` compare against the stored hashes | 10 of 10 accounts accept `firstline-demo`, 10 of 10 refuse a wrong one |
| `DEMO_PASSWORD` | Seed with it set | Used for all 10 accounts, printed as `$DEMO_PASSWORD`, the default no longer works |
| Random password mode | `seedDemo(tx, { password: { mode: "random" } })` on a fresh database | 10 different hashes, none accepts `firstline-demo`, nothing logged or returned, ids equal to the other databases |
| `isDemo()` without the switch | Real run with the database unreachable | `false` in 0 ms, no query, no warning |
| Switch on, no marker | Real run on a migrated, unseeded database, called 3 times | `false` each time, one warning |
| Switch on, marker added, then removed | Same database, cache cleared between | `true`, then `false` |
| Switch on, database unreachable | Real run | `false`, no throw |
| Switch on, database filled by the seed script | Real run | `true`; with the switch unset again: `false` |
| Senders unchanged without the switch | `lib/demo/senders.test.ts`: email, Telegram, push, VoIP push and storage run with the network replaced by a recorder | Same requests as before the guards, and the marker is never looked up |
| Senders silent on a demo | Same file, switch on and marker present | No request leaves; email and Telegram report success, an upload is refused with the contract's 403 body |
| Switch alone changes no sender | Same file, switch on, no marker | Requests leave as on a real server, one warning |
| Classification test bites | A throwaway admin route, and a throwaway route that stores a file, added and removed | 2 tests fail with them, 15 pass without |
| Telegram boundary test bites | A stray Bot API address, a fifth file importing the Telegram package, a listed file without its guard | 1 test fails each time, 4 pass after |
| Other branches' seeder edits survive the move | `git merge-tree`: a branch that edits the old script merges the rename commit, then the tip | No conflicts, both edits arrive in `lib/demo/seed.ts`. Merging the tip directly conflicts |
| Docs references | `node apps/docs/scripts/code-refs.mjs` | 109 references in 26 pages resolve |
| Commit messages | `commitlint --from origin/main --to HEAD` | Clean |

Notes for the merge:

- The migration got number **0053** (`0053_demo_state`). Other open branches also hold 0053 and
  0054: renumber at merge by regenerating, not by hand.
- Bring another branch's edits to the seeder across in two steps: merge the commit "move the demo
  seed data into lib/demo/seed.ts" first, then the rest of this branch. Then bump `SEED_VERSION`.

Not checked in Phase 0:

- A production build. `lib/demo/seed.ts` imports only what the app already uses (`bcryptjs`,
  `drizzle-orm`, `@/db/schema`, `@/data`), but no standalone image was built to confirm it.
- The three moved Telegram routes over HTTP with a signed-in session. The sender they now call is
  tested; the routes themselves were read and type-checked.
- Any real email, Telegram message, push or upload. Nothing was sent anywhere.

To run the database checks again: an empty throwaway Postgres, `bun scripts/check-migrations.ts
--apply` and `bun scripts/seed-demo.ts` in `apps/web` (twice, into two databases), then compare
`select id from <table> order by 1` for every table.

## For a person to check

(only what an agent can't: a real third-party account, wording, how it feels)

- [ ] Wording of the new `DEMO_MODE` line where server settings are listed (the admin dashboard's
      Server setup section reads this list): "Only for a public demo server that holds made-up patients. Leave it unset
      on your server; on its own it changes nothing." Text in
      `packages/shared/src/server-config/registry.ts`.

## Found along the way (not fixed)

(one line each, with the path)

- Sending a photo to a patient ignores `TELEGRAM_BOT_API_URL` and always uses Telegram's own
  servers; text and audio follow the setting. Kept as it was (plan Q15).
  `apps/web/app/api/telegram-thread/[telegramChatId]/send-photo/route.ts`
- Four places still send through the `node-telegram-bot-api` package rather than
  `lib/telegram-send.ts`. Each has a demo guard now; moving them is Phase 1.
  `apps/web/utils/telegram/signupConfirmation.ts`, `utils/telegram/sendPatientDeletionMessage.ts`,
  `app/api/telegram-thread/new-thread/route.ts`,
  `app/api/telegram-thread/[telegramChatId]/new-patient/route.ts`
- Under `bun test`, importing `node-telegram-bot-api` makes later imports load fresh copies of
  every module. Tests that need those helpers run them in a child process.
  `apps/web/lib/demo/senders.test.ts`
- Sending feedback is blocked in the demo policy because the request can carry a file; the plan
  expects feedback to work (plan Q13). `apps/web/app/api/feedback/route.ts`
- Denying a new signup is blocked in the demo policy because the route accepts any user id (plan
  Q14). `apps/web/app/api/admin/POST/deny-users/route.ts`
- The notifications server (Go) has no demo check. The demo doesn't run it today.
  `apps/notifications-server/`
- `storageService.upload()` now throws `DemoBlockedError` on a demo. Routes that catch upload
  errors will answer their usual 500 until Phase 1 turns it into the contract's 403.
- The plan counts 302 API routes; the walk in `lib/demo/policy.test.ts` finds 304 (81 under
  `/api/admin`, as planned).
