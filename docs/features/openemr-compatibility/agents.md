# How agents work on this plan

Read this before touching anything. It exists so several agents can work at once, or one after
another over many nights, without undoing each other.

## Roles

- **Lead** (one per phase). Owns the phase from start to finish: creates the branch, does the
  contract work package first, hands out the rest, merges them, runs every check, updates
  `README.md` → Tracking, `testing.md`, `log.md` and `questions.md`.
- **Worker** (one per work package). Builds one package in its own worktree and branch, runs that
  package's checks, and reports back. Never edits a single-writer file (below).

One agent working alone plays both roles and does the packages in the order listed.

## Branches and worktrees

| What | Name | Made with |
|---|---|---|
| Integration branch for the whole feature | `openemr` in `~/ws/firstline-emr-openemr` | `wt new firstline-emr openemr` |
| One work package | `openemr-p<phase>-<slug>` in its own worktree | `wt new firstline-emr openemr-p1-api --base openemr` |

- Without `wt`: `git worktree add ../firstline-emr-openemr -b openemr origin/main`.
- **Never commit to, merge into or push `main`.** Pushing `main` deploys the docs, the site and
  the web app. Pushing `openemr` and package branches is fine and wanted (it is the backup).
- The lead merges a package with a rebase onto `openemr` and a fast-forward. No merge commits
  inside the feature branch.
- At the start of each phase the lead merges `origin/main` into `openemr` and reruns the checks.
- The main checkout (`~/ws/firstline-emr`) may hold other threads' uncommitted files. Don't work
  there.

## Single-writer files

Only the lead edits these. A worker that needs a change lists it under "Needs from lead" in its
report, with the exact lines.

- `apps/web/db/schema/index.ts`, everything under `apps/web/db/migrations/`,
  `apps/web/db/baseline/schema.sql`
- `apps/web/lib/backup/columnMaps.ts`
- `apps/powersync-server/config/sync-rules.yaml`, `apps/mobile/src/db/powerSyncSchema.ts`
- `apps/web/components/adminDashboard/sectionRegistry.ts`, `packages/shared/src/admin/constants.ts`
- `packages/shared/package.json` (its `exports` map), `packages/shared/src/index.ts`, and any
  `index.ts` barrel two packages both add to
- every `package.json` and `pnpm-lock.yaml` (ask the lead to add a dependency)
- `apps/web/lib/fhir/support.ts`
- `apps/docs/content/docs/meta.json`
- Every `CLAUDE.md` and `AGENTS.md`
- Everything in `docs/features/openemr-compatibility/` except a worker's own entry in `log.md`

**One migration per phase.** The lead changes the schema in the contract package, generates the
migration once, and regenerates only if a later package proves a column wrong. Workers never run
`pnpm db:generate`.

## A phase, step by step

1. **Lead: start.** Read `README.md` (Tracking, then anything you haven't read), this file, the
   phase file, the last three entries of `log.md`, and `questions.md` for new answers. Merge
   `origin/main` into `openemr`.
2. **Lead: baseline.** Run the checks below before changing anything. Write pre-existing failures
   into `log.md` so they aren't blamed on the phase.
3. **Lead: contract package** (always the first one, `P<n>-0`): shared types, schema and
   migration, route shapes, fixtures. Merge it. Workers build against it.
4. **Workers: packages in parallel**, at most four at a time. Each gets the brief below.
5. **Lead: merge** each package as it reports. Fix "Needs from lead" items. Rerun all checks
   after each merge, not only the new package's.
6. **Lead: phase check.** Deploy the branch to the test install. Run the phase's end-to-end
   script and its "Done when" list for real. Do a browser pass on every new or changed screen,
   and a phone pass (simulator and Pixel) when the phase changes what the phone sees.
7. **Lead: write up.** Tick the boxes in the phase file, update Tracking and "Next task", append
   to `testing.md` and `log.md`, push. Tell Kyle the phase is ready to merge; he merges, or says
   to. Raise anything in Tracking → "Come back to" that is due. Then go on to the next phase unless a stop rule applies.

## Work package brief

Copy this into the worker's instructions and fill it in. A worker knows nothing else.

```
You are building one work package of the OpenEMR compatibility plan for Firstline EMR.

Repo: <worktree path>, branch <branch>, based on <base>. Public repo.
Read first, in this order:
  1. docs/features/openemr-compatibility/agents.md
  2. docs/features/openemr-compatibility/phases/<phase file>  → your package is <id>
  3. docs/features/openemr-compatibility/README.md  → sections: <the ones that matter>
  4. docs/features/openemr-compatibility/fhir-mapping.md  (if you map, import or send)
  5. <area CLAUDE.md files named in the package>

Your package: <id and title>
You own: <paths>. Don't edit anything else; list needed changes under "Needs from lead".
Contract you build against: <types file, route shapes, fixtures>
Done when: <the package's Done when lines>
Checks to run before reporting: <commands>

Report back with exactly these headings:
  Done            what now works, in user terms
  Checked         each command and its result (pass counts, not "passed")
  Not checked     what you could not verify and why
  Needs from lead exact edits to single-writer files
  Mismatches      places the contract or the plan was wrong
  Questions       anything for Kyle, each with the default you used
  Commits         hashes, pushed yes/no
```

## Checks

Run from the worktree root unless a folder is given. Node and Bun may not be on `PATH`; add them
before anything else.

| What | Command | Notes |
|---|---|---|
| Web types | `pnpm --filter web check-types` | Compare the error count with the baseline; some errors are old |
| Web unit tests | `pnpm --filter web test` | `bun test`; test files are outside `tsconfig` on purpose |
| Shared tests | `pnpm --filter @firstline/shared test` | |
| Mobile types, tests | `pnpm --filter mobile check-types`, `pnpm --filter mobile test` | Phases that touch `apps/mobile` |
| Migration (lead) | in `apps/web`: `pnpm db:generate`, then `pnpm db:check`, `pnpm db:baseline`, `pnpm db:baseline:check` | A dummy `DATABASE_URL` is enough to generate. Read the SQL; strip statements that belong to other work and regenerate until it reports no changes |
| Go server | in `apps/notifications-server`: `go vet ./... && go test ./...` | Phase 6 |
| Docs | `node apps/docs/scripts/code-refs.mjs`, `pnpm --filter docs shots`, `pnpm --filter docs build` | After page or referenced-file changes |
| Commits | `node_modules/.bin/commitlint --from origin/main --to HEAD` | Conventional Commits |

## Where to test

Three places, from cheapest to most real. Kyle approved all three (2026-12-13).

| Where | Used for | Notes |
|---|---|---|
| This Mac: scratch Postgres, `next dev`, the test OpenEMR in Docker | Every work package | Fast; nothing shared. Docker has about 8 GB here: stop OpenEMR when idle |
| The test install on Kyle's test server | Every phase check, and anything that needs real HTTPS between Firstline and OpenEMR (Phase 3 on) | Deployed from the branch with `scripts/install/test/run.sh install --name <name> --keep -- --branch openemr`. Names and addresses live in the gitignored `scripts/install/test/.env.local`, never in the repo. Confirm the web container's `SOURCE_COMMIT` equals the branch head before checking anything. Shared with other threads: log when you take it and when you're done. Other apps on that server must keep running; never touch their databases |
| Phones: the iOS simulator and the plugged-in Pixel | Every phase that changes what the phone sees (1, 4, 5) | Point the app at the local stack or the test install. Use a made-up account from the seed. The Pixel is a real device: restore any setting you change |

- The test install gets made-up patients from `seed-demo.ts` (run inside its web container) and
  nothing else. Read the demo sign-in from the environment; never print or commit it.
- From Phase 3 the test OpenEMR also runs on the test server behind its proxy, so Firstline
  reaches it over HTTPS the way a real organization's would be reached. P0-B writes the runbook.
- Production (`app.` and any organization's server) is never a test target.

Rules for real runs:

- **Never use the shared local dev database or any deployed server.** Start a scratch Postgres on
  a spare port, load `apps/web/db/baseline/schema.sql`, then `bun scripts/seed-demo.ts` from
  `apps/web`. Delete it when done.
- The OpenEMR test server is the one from Phase 0 (`scripts/openemr-test/`). It holds made-up
  patients only. Stop it when the phase ends; it uses a lot of memory.
- Run the dev server with its env in the same command (or a subshell). A leftover
  `NODE_ENV=development` in the shell breaks later builds.
- Sign in to local pages with a forged session cookie, never a typed password.
- Don't `sleep` to wait for a write. Make the code await it, or poll for the row.
- Each phase keeps one end-to-end script (`scripts/openemr-test/e2e/phase-<n>.ts`). After every
  phase, rerun all of them.

## Data and safety rules

- **Made-up data only.** Fixtures come from the seed script or the test OpenEMR. Never commit an
  export from a real server, and never paste patient data into a commit message, log or doc.
- **Public repo.** Don't describe an unfixed weakness in code comments, docs, commits or this
  folder. Fix it under a neutral commit message and tell Kyle in the report.
- **Secrets** never go in the repo, the logs or the chat. Test keys are generated at run time and
  kept under the scratch folder.
- **Error text from another server may contain patient text.** Store it on the job; don't
  `console.log` it.
- **No new env var may be required for the app to boot.** A feature that needs one stays off and
  says why.
- **Legal text** (privacy policy, terms, consent strings): draft a change in `questions.md` and
  wait. Never edit it.
- **User-facing docs** for a feature are written in the phase that ships it (`docs-section.md`).

## Stop rules

Keep going between packages and phases without asking. For a question, write it in
`questions.md` with the default you chose and carry on.

**Waiting on Kyle is not a reason to stop the run.** Park the item (in `questions.md`, or
Tracking → "Come back to"), finish everything else in the phase, and go on to the next phase
that doesn't depend on it. Stop the whole run only when nothing is left that can be done
without him.

Stop the current line of work and leave a note in `log.md` when:

- the next step needs Kyle: a TestFlight or store release, a merge to `main`, a production
  deploy, wording in a language you can't check, legal text, a blocked edit to a `CLAUDE.md`
  (deploying the branch to the test install is fine);
- a check that passed at baseline now fails and two attempts haven't fixed it;
- the plan is wrong in a way that changes a decision (D-number) rather than a detail. Write what
  you found under "Mismatches" and propose the change;
- a Phase 0 check (`fhir-mapping.md` → V1–V18) comes out differently from the finding a later
  phase depends on.

## Keeping the plan true

- A new edge case goes into the README's table in the same commit as the code that handles it.
- A fact about OpenEMR is only written as fact with its source: a file in `~/ws/openemr`, or a
  dated row in `fhir-mapping.md` → "Checked against the test server". Anything else is marked
  **verify**.
- Counts and constants quoted in the plan are re-checked when the code they describe changes.
- When Kyle answers a question, move it to the README's "Decisions from Kyle" with the date and
  rewrite the sections it touches in the same pass.

## `log.md` entries

Newest at the bottom. Keep each under fifteen lines.

```
## <date> · <phase / package> · <agent or session>
Did:        …
State:      branch, last commit, pushed or not, what is running (and how to stop it)
Next:       the very next step
Watch out:  what would have saved you time
```
