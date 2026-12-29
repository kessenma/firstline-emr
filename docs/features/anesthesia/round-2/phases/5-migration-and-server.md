# Phase 5: the one migration, sync, contract

Branch `feat/anes2-server` off `origin/main`. Web/server lane. Read the work order's Data model
with its checklist, D2, D7 to D9, D12, D14, D16, D22, D23, D27, D28, and "What a released build
sees". Read the drugs plan's Data model too
([../../drugs-on-a-mission/README.md](../../drugs-on-a-mission/README.md)).

**Starts:** being built since 28 Dec 2026. It shares one file with Phase 0 and Phase 1, the shared folder's
index, where each adds a line. My cases' second round, with its migration, its membership table
and its buckets, is on `main`. So is the programs groundwork migration (28 Dec 2026): this
migration comes after it and takes the next free number on the day. If another plan's migration
(mission statistics, availability, the cutover) is in review the same week, the two leads agree
an order, so phones download once and not twice.
**Pushes alone: yes:** one migration and the sync rules. The routes and the rights are Phase 5B.
**Phone build:** no. The phone's schema names are written here; its screens come later.

## Order of work

1. **Contract first, pushed before any other code:**
   `docs/features/anesthesia/round-2/contract.md` (new) with every table and column, every route
   Phase 5B will add (who may call it, bodies, answers, error codes), the sync lines, the notices,
   and a last section "What the phone changes" in the shape of
   [the first contract](../../contract.md). Shared types beside it:
   `packages/shared/src/anesthesia/infusions.ts`, `packages/shared/src/anesthesia/shortCase.ts`,
   `packages/shared/src/anesthesia/requests.ts`, `packages/shared/src/anesthesia/missionSettings.ts`
   (all new, pure, each with a test file).
2. **Schema and migration:** `apps/web/db/schema/anesthesiaRound2.ts` (new) and the new columns in
   `apps/web/db/schema/anesthesia.ts`, `apps/web/db/schema/patients.ts` and
   `apps/web/db/schema/organization.ts`; one generated migration with the next free number on the
   day; `apps/web/db/migrations/anesthesia_round2.sql` (new) for the triggers; the baseline.
   - The record's own: `kind` and `short_kind` on the case, `case_infusion_steps`,
     `case_handoffs`, `anesthesia_requests` with its history, `mission_anesthesia_settings`,
     `case_id` on chart photos.
   - For the lead's edit switch: one column on the organization's profile, and
     `anesthesia_list_changes`.
   - For the drugs plan: `mission_drug_sheet_rows`, `mission_drug_sheet_changes`, and
     `sheet_keepers` on the settings table. Kyle chose "Both: a number where the lead wants
     one, a note otherwise" (Q72), so the rows table carries a count unit and, for on site and
     for needed, a number, a note, who and when. The column list is in that plan's Data model.
     All of it belongs here: a column added to a synced table later is a second download.
   - The migration only adds. No row of a synced table is rewritten: prove it by comparing each
     row's change time and a hash of `surgical_cases` and `patient_media` before and after, on a
     database `main` built and seeded.
3. **Sync rules and the phone's schema names**, as the Data model's checklist says. Start the new
   rules once on a local sync service: nobody has run them.
4. **Side lists:** backup and restore, demo spaces and reset, export, the test-account removal
   plan, account and patient delete. Tick each box of the checklist in the work order.

## What it leaves to Phase 5B

Every route, every right, the mount points in My cases' files, the lead's notice. After this
phase nothing new can be done by anyone: the tables are empty and no route writes them.

## Tests

The record's sync rules test extended: the two entry tables go where doses go; the sheet's rows
go to the membership, admin and demo buckets; the server-only tables are in no rule. An upgrade
rehearsal from a database `main` built: one migration, nothing refused by
`apps/web/scripts/check-migrations.ts`, every new table with a primary key. The demo reset twice:
the same ids. Web types and tests, shared tests, against the baseline.

## Docs that travel with it

`apps/docs/content/docs/developers/offline-sync.mdx`,
`apps/docs/content/docs/self-hosting/updating.mdx`.

`CHANGELOG.md`, Upgrade notes: `Sync rules changed: every phone downloads its data again once.
Redeploy the sync service after the web deploy.`

## Done when

The contract is pushed, the rehearsal and the proof that no synced row was rewritten are in the
report, and the lead has the ordered steps for the deploy: web, the migrate log, then the sync
service by hand.
