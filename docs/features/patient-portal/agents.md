# How agents work on the patient portal

Read this before touching anything. Several workers build this at once; none remembers anything.

## Roles

- **Lead** (one for the whole run). Creates package branches, builds Phase 1 (the contract) and
  Phase 13 (to `main`) itself, merges packages into `patient-portal`, edits every single-writer
  file, runs every check after each merge, keeps `README.md` → Tracking, `testing.md`, `log.md` and
  `questions.md` current, and keeps the work tracker item current.
- **Worker** (one per phase). Builds one phase in its own worktree and branch, runs its checks,
  does its one browser (or bot) look, reports. Never edits a single-writer file: it writes the
  exact lines it needs under "Needs from lead".

## Branches and worktrees

| What | Name | Made with |
|---|---|---|
| Integration branch | `patient-portal` in `~/ws/firstline-emr-patient-portal` | exists |
| One phase | `pp-p<n>-<slug>` (README → Tracking has each name) | `wt new firstline-emr pp-p<n>-<slug> --base origin/patient-portal` after `git fetch` |

- Never commit to, merge into or push `main`, and open no pull request. The lead takes merged
  phases to `main` (any phase boundary is safe while every mission defaults to Telegram, D19),
  only when Kyle has said so in a turn he started; Phase 13 is the last such step.
- The lead merges a finished phase into `patient-portal` (rebase the package onto it, then
  fast-forward). Before each wave the lead merges `origin/main` into `patient-portal` and reruns
  the checks.
- Never work in `~/ws/firstline-emr` or another thread's worktree. Never `git stash pop` or
  `git stash apply` (the stash list is shared by every worktree).
- The prototype branch `patient-portal-prototype` is never merged: copy files from it with
  `git show origin/patient-portal-prototype:<path>` into the new folders and change them there.

## Single-writer files

Only the lead edits these.

- `apps/web/db/schema/index.ts`, everything under `apps/web/db/migrations/`,
  `apps/web/db/baseline/schema.sql`. **One migration for the feature**, in Phase 1. Workers never
  run `pnpm db:generate`; a missing column is a "Needs from lead" item.
- `apps/web/lib/demo/resetPlan.ts`, `apps/web/lib/demo/policy.ts`,
  `apps/web/lib/demo/adminSections.ts`, `apps/web/lib/demo/spaces.ts`
- `apps/web/lib/backup/tables.ts`, `apps/web/lib/backup/columnMaps.ts`,
  `packages/shared/src/admin/types.ts`
- `packages/shared/src/admin/constants.ts`, `apps/web/components/adminDashboard/sectionRegistry.ts`
- `apps/web/proxy.ts` (public entries `/portal/`, exact `/portal`, `/api/portal/`, and the upload
  routes in the matcher's exclusion) and `apps/web/components/org/patientRoutes.ts`
- `apps/web/lib/telegramBoundary.test.ts` and `apps/web/lib/portal/portalBoundary.test.ts`
  allow-lists
- `packages/shared/src/patient-portal/types.ts`, `packages/shared/src/patient-portal/routes.ts`,
  `packages/shared/src/patient-portal/rules.ts` (workers may add a new file of their own under
  `packages/shared/src/patient-portal/texts/` when the phase says so)
- `packages/shared/package.json` (exports), every other `package.json`, `pnpm-lock.yaml`
- `apps/notifications-server/main.go` (handler registration and knockers; Phase 3's worker may
  edit it because Phase 3 is the only Go phase, and says so in its report)
- `apps/powersync-server/config/sync-rules.yaml`, `apps/mobile/src/db/powerSyncSchema.ts` (this
  feature changes neither)
- Docs: every `meta.json` under `apps/docs/content/docs/` and the shared pages listed in
  `docs.md` → Page ownership (data-and-privacy, status-and-limits, roadmap, …).
  Each package owns only the docs pages its phase file names.
- **Never, by anyone**: `CLAUDE.md`, `AGENTS.md`, any per-area `CLAUDE.md`. Proposed wording goes
  in `docs/features/patient-portal/claude-md-changes.md`.
- Everything in `docs/features/patient-portal/` except a worker's own entry at the bottom of
  `log.md` and the boxes of its own phase file.

## A phase, step by step

1. **Lead: start.** `git fetch`; merge `origin/main` into `patient-portal` if it moved; rerun the
   checks; write the counts at the top of the package brief (they replace any older ones).
2. **Lead: brief.** Copy the brief below, fill it in, add the phase's open-question defaults.
3. **Worker: baseline.** Before the first edit run the phase's checks and write the counts and
   failing test names in the report (pre-existing failures aren't the phase's).
4. **Worker: build** exactly the phase file's checklist. Keep new logic in pure files with tests.
5. **Worker: verify** against "Done when" with real runs (scratch database, fake Bot API, local
   dev server, a browser look with a forged cookie, never a typed password).
6. **Worker: report** with the headings below. Push the branch (`git push -u origin <branch>`)
   after commitlint passes.
7. **Lead: merge**, fix "Needs from lead", rerun every check (not only the phase's), log it.

## Package brief (copy, fill in)

```
You are building one phase of the patient portal for Firstline EMR (public repo).

Worktree <path>, branch <pp-p<n>-<slug>>, based on patient-portal at <sha>.
Baselines on that commit (replace older ones): web types <n> errors, web tests <pass>/<fail>,
shared tests <pass>/<fail>, Go vet/test <ok>.

Read first, in this order:
  1. docs/features/patient-portal/agents.md (all of it)
  2. docs/features/patient-portal/phases/<n>-<slug>.md  ← your phase
  3. docs/features/patient-portal/contract.md (the sections your phase names)
  4. docs/features/patient-portal/README.md: <sections the phase names>
  5. <area CLAUDE.md files the phase names>, and the Hermes skill(s): firstline-web-verify
     (web/Go), firstline-mobile-verify (phone), feature-planning → "Implementing a phase"
  6. If the phase has a Docs section: docs/features/patient-portal/docs.md, apps/docs/CLAUDE.md,
     and the Hermes skill product-docs-site ("Multi-audience docs", "Feature docs", Pitfalls)

Hard limits:
  - Edit only the paths your phase owns. Single-writer files: write the exact lines under
    "Needs from lead".
  - Never push main, never open a PR, never merge other branches except as the phase says.
  - Never edit CLAUDE.md or AGENTS.md. Never git stash pop/apply.
  - Public repo: no unfixed weakness in code, comments, commits or docs (report it under
    "Private findings"); no string of 32+ random-looking characters anywhere (build long test
    values from parts at run time).
  - Commits: Conventional Commits, lower-case subject, body lines <= 100 chars; run
    node_modules/.bin/commitlint --from origin/patient-portal --to HEAD before every push.
  - Never use the shared dev database or a deployed server. Never message a real Telegram chat.
  - Scratch files only under ~/.hermes/cache/scratch/<your id>/; delete only what you made.
  - No command the approval layer flags (Kyle gets a notification for each overnight): no
    `python3 -c` / `node -e` / `bun -e`, no heredocs, no `bash -c`, no `rm -rf`, no long chained
    one-liners with nested quotes. Write scripts to files and run them; commit with
    `git commit -F <file>`; delete through a script with a fixed path list.
  - Don't start the next phase.

Done when: the phase file's "Done when".
Checks: the phase file's "Checks" plus agents.md → Checks rows for the apps you touched.

Report with exactly these headings:
  Done            what now works, in user terms
  Checked         each command with counts (before → after), the browser/bot look
  Not checked     what you could not verify and why
  Needs from lead exact edits to single-writer files
  Mismatches      places the contract or plan was wrong, with your fix or proposal
  Questions       for Kyle, each with the default you used
  Commits         hashes, pushed yes/no
  Private findings weaknesses you saw (never in the repo)
```

## Checks

Run from the worktree root. First:
`export PATH=$HOME/.hermes/tools/node-26.12.1-darwin-arm64/bin:$HOME/.bun/bin:/opt/homebrew/bin:$PATH`.

| What | Command | Notes |
|---|---|---|
| Web types | `pnpm --filter web check-types` | Compare the count with the baseline (old errors exist) |
| Web tests | `pnpm --filter web test` | `bun test`; compare pass/fail and the failing names |
| Shared tests | `pnpm --filter @firstline/shared test` | |
| Migration (lead) | in `apps/web`: `pnpm db:generate`, `pnpm db:check`, `pnpm db:baseline`, `pnpm db:baseline:check` | A dummy `DATABASE_URL` is enough to generate; read the SQL |
| Migration applies | in `apps/web`: `DATABASE_URL=<scratch> bun scripts/check-migrations.ts --apply` | On a database `main` built and seeded |
| Go | in `apps/notifications-server`: `go vet ./... && go test ./...`, and `GOTOOLCHAIN=go1.23.4 go vet ./... && go test ./...` | The Dockerfile builds with Go 1.23 |
| Phone (Phase 12) | `pnpm --filter mobile check-types`, `pnpm --filter mobile test` | Compare failing suite names too |
| Docs | `node apps/docs/scripts/code-refs.mjs`, `pnpm --filter docs shots`, `pnpm --filter docs build` | Every package that touches `apps/docs` or moves a file a page references |
| In-app docs links | in `apps/web`: `bun test lib/portal/docsLinks.test.ts` | From Phase 2 on |
| Commits | `node_modules/.bin/commitlint --from origin/patient-portal --to HEAD` | Before every push |
| Guards | in `apps/web`: `bun test lib/telegramBoundary.test.ts lib/portal/portalBoundary.test.ts` | Every phase from 0 on (the second file exists from Phase 0) |

## Where to test

| Where | For | Notes |
|---|---|---|
| This Mac: scratch Postgres, `next dev`, a fake Bot API | Every phase | `testing.md` → Environments. The fake answers like Telegram and records calls |
| The test install (Kyle's test server) with a test bot | Phase checks from Phase 3 on (real Telegram), lead only | Names live in gitignored env files; log when you take it |
| Simulator / Pixel | Phase 12 only | `firstline-mobile-verify`; the Pixel is Kyle's real phone (`hermes-android unlock|done`) |

## Data and safety rules

- Made-up data only. Never paste patient data into a commit, log or doc.
- No log line may hold a token, code, message text, name or chat id with a name (Go:
  `logsafe.go`; web: `errorSummary`).
- No new env var may be required to boot. The portal needs none: it uses `NEXTAUTH_URL` (through
  `getServerBaseUrl`), `FIRSTLINE_SERVICE_KEY` and the bot's existing token.
- Legal text (privacy policy, terms) is never edited; the privacy statement in this plan is a UI
  text, reviewed by Kyle on the board.
- Every patient-facing text exists in all 8 languages when it ships, English reviewed, the rest
  marked unreviewed (`contract.md` → Texts).

## Stop rules

Keep going without asking; a question goes in `questions.md` with the default you used.

Stop the current line and write a note in `log.md` when:

- the next step needs Kyle: a merge to `main`, a store or TestFlight build, a production deploy,
  wording in a language you can't read, legal text, a `CLAUDE.md` edit;
- a check that passed at baseline fails and two tries didn't fix it;
- Phase 0's before/after recording differs in any byte, or a guard test needs an allow-list entry
  the phase file doesn't name;
- the plan is wrong in a way that changes a D-number (write it under "Mismatches");
- a fact about Telegram marked "verify against the API docs" turns out different.

## `log.md` entries

Newest at the bottom, under fifteen lines:

```
## <date> · <phase> · <agent>
Did:        …
State:      branch, last commit, pushed or not, what is running (and how to stop it)
Next:       the very next step
Watch out:  what would have saved you time
```
