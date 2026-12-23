# Phase 1: the contract (lead)

Branch `pp-p1-contract` off `patient-portal`, built by the lead (or one worker briefed with only
this file and `contract.md`). Runs beside Phases 0 and 3. **Pushes alone**: it carries the
feature's one migration.

Read: `contract.md` (all), README → Data model, D6, D19 (no beta switch); `apps/web/db/schema/chartAccess.ts`
(the append-only trigger pattern) and the "Triggers, SQL functions, … new server-only tables"
reference of the `firstline-web-verify` skill.

## Owns

- New: `apps/web/db/schema/patientPortal.ts`, `apps/web/db/schema/chartChanges.ts`, the migration
  and its snapshot, `packages/shared/src/patient-portal/` (`index.ts`, `types.ts`, `routes.ts`,
  `rules.ts`, `rules.test.ts`, `texts/` with the area files holding only the keys this phase
  needs: none, plus the `texts.test.ts` checks and the `fillText`/`portalText` helpers),
  `packages/shared/src/patient-portal/docsLinks.ts` (`docs.md` → In-app help links),
  `apps/web/lib/patient-channel/decide.ts` (`channelForPatient(patientId)`: one query for the
  facts, then `decideChannel`) with `apps/web/lib/patient-channel/decide.db.test.ts`. Phase 0 owns
  the other files in that folder; no file is shared.
- Edits (single-writer): `apps/web/db/schema/index.ts`, `apps/web/db/baseline/schema.sql`,
  `packages/shared/package.json` (export `./patient-portal`), `apps/web/lib/demo/resetPlan.ts` (all eleven tables in
  `WIPE_TABLES`), `apps/web/lib/backup/tables.ts` + `apps/web/lib/backup/columnMaps.ts` (the five
  tables README → Data model names, in `SERVER_ONLY_BACKUP_TABLES` with restore order after their
  parents).

## Checklist

- [ ] Tables exactly as `contract.md` → Tables. Every table has a primary key. FKs to `patients`
  and `missions` cascade; `updated_by`/`actor_user_id` set null.
- [ ] `chart_changes`: a trigger that refuses UPDATE (write it the way migration 0084's
  chart-access trigger is written, in the same generated migration's SQL with
  `--> statement-breakpoint`). DELETE stays possible (patient cascade, demo reset).
- [ ] `portal_settings` gets its one row from the migration (`'org'`, mode `telegram`, 30, 12,
  `notice_choice` `plain`). Header: `-- gate: allow-auto-apply — inserts the default settings row
  into a new table` only if the deploy gate refuses the INSERT; read
  `apps/web/scripts/check-migrations.ts` first.
- [ ] `pnpm db:generate` (dummy `DATABASE_URL`), read the SQL (strip anything not this feature's),
  `pnpm db:check`, `pnpm db:baseline`, `pnpm db:baseline:check`.
- [ ] Apply on a database `main` built and seeded: `check-migrations.ts --apply`; then prove no
  synced table changed: `xmin` and `updated_at` of every row in `patients`, `missions`,
  `telegram_messages`, `telegram_threads`, `patient_list_items` equal before and after; the
  `powersync` publication untouched (`FOR ALL TABLES`, so the new tables are in it; each has a
  primary key).
- [ ] Shared: `decideChannel` with a table test of every row of README → "Which channel";
  `normalizePairingCode` (Western and Arabic-Indic digits, spaces, `/start pp_` prefix, refuses
  anything else); `checkNoticeText` and `fillNoticeText`; `SESSION_BOUNDS` clamp helper;
  `PORTAL_TIMINGS`. The three boilerplate notice texts in all 8 languages, English reviewed, the
  others marked unreviewed.
- [ ] No beta key (D19). `channelForPatient` answers `telegram` for every patient of a freshly
  migrated database (no mission settings rows, org default `telegram`): a DB test proves it.
- [ ] Backup round trip for the five backed-up tables (the skill's `SERVER_ONLY_BACKUP_TABLES`
  recipe: `generateServerBackup` with `backupTablesFor("full_migration")`, restore into a fresh
  copy, compare with `psql -Atc`).
- [ ] `resetPlan.test.ts` and `policy.test.ts` pass.

## Done when

- `pnpm db:baseline:check` passes; the migration applies on a `main`-built, seeded database with
  no synced row touched.
- `@firstline/shared/patient-portal` imports in web and passes its tests.
- Every seeded patient's channel is `telegram` on a migrated database.

## Checks

Migration rows of `agents.md` → Checks, web types/tests, shared tests, commitlint. Merge alone,
rerun everything on `patient-portal` after the merge, then dispatch wave 2.
