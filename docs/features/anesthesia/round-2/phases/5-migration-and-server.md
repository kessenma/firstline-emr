# Phase 5: the one migration, routes, sync, contract

Branch `feat/anes2-server` off `origin/main`. Web/server worktree. Read the work order's Data model
with its checklist, D1 to D3, D7 to D9, D12, D14, D16, D17, and "What a released build sees".

**Starts:** waits for My cases round 2 on `main`: its migration, `team_members` and its membership
module, its sync buckets. It also waits if the cutover's branch is open (two sync changes close
together are two downloads). Needs Kyle's answers to Q65, Q66, Q68 and Q70.
**Pushes alone:** yes: one migration, the sync rules, and the lead's new right.
**Phone build:** no. The phone's schema names are written here; its screens are Phases 7 and 10.

## Order of work

1. **Contract first, pushed before any other code:**
   `docs/features/anesthesia/round-2/contract.md` (new) with every table and column, every route
   (who may call it, bodies, answers, error codes), the sync lines, the notices, and a last section
   "What the phone changes" in the shape of [the first contract](../../contract.md). Phases 6 to 10
   build against it. Shared types beside it:
   `packages/shared/src/anesthesia/infusions.ts`, `packages/shared/src/anesthesia/shortCase.ts`,
   `packages/shared/src/anesthesia/requests.ts`, `packages/shared/src/anesthesia/missionSettings.ts`
   (all new, pure, each with a test file).
2. **Schema and migration:** `apps/web/db/schema/anesthesiaRound2.ts` (new) and the new columns in
   `apps/web/db/schema/anesthesia.ts` and `apps/web/db/schema/patients.ts`; one generated
   migration; `apps/web/db/migrations/anesthesia_round2.sql` (new) for the triggers; the baseline.
   The migration only adds. No row of a synced table is rewritten: prove it by comparing each row's
   change time and a hash of `surgical_cases` and `patient_media` before and after, on a database
   `main` built and seeded.
3. **Routes**, all under `/api/anesthesia`, each with its demo policy rule:
   - the two entry tables join the generic entry routes (`ENTRY_ROUTE_SEGMENTS`,
     `ANESTHESIA_TABLE_ORDER`): append-only, strike, replace, addendum after signing, as for doses;
   - a short case through `POST /api/anesthesia/cases` with `kind`: made running, today as its day
     in the mission's time zone, no template needed, never a status change on the patient;
   - `apps/web/app/api/anesthesia/mission-settings/route.ts` (new): `GET` for any approved account
     (the settings in force), `PUT` for an admin or that mission's anesthesia lead, with the
     feature on. Rule and reader in `apps/web/lib/anesthesia/missionSettings.ts` (new);
   - `apps/web/app/api/anesthesia/requests/route.ts` and
     `apps/web/app/api/anesthesia/requests/[id]/route.ts` (new): make, take, give back, close.
     Logic in `apps/web/lib/anesthesia/requests.ts` (new). "Now" sends one notice through
     `sendCaseNotice`'s service with the `case_list` category; taking adds the care-team row;
   - the upload route `apps/web/app/api/patient/[id]/upload-photo/route.ts` accepts a case and the
     source `anesthesia_paper`. No new upload route.
4. **The lead's right:** a guard test that an account with only the anesthesia lead marker can
   change `mission_anesthesia_settings` of its own missions and nothing else new; that a lead of
   mission A is refused on mission B; that taking the marker away ends the right at once. Run
   `apps/web/scripts/access-snapshot.ts` before and after: equal files (no chart moves).
5. **Mount points in My cases' files** (each named to that thread first): `gapsOf` gives a short
   case no surgeon gap; a list item carries `kind`; "Copy settings from" takes the new table;
   `apps/web/app/api/my-cases/roles/route.ts` calls `apps/web/lib/anesthesia/leadNotice.ts` (new)
   when a lead is marked.
6. **Sync rules and the phone's schema names**, as the Data model's checklist says. Start the new
   rules once on a local sync service: nobody has run them.
7. **Side lists:** backup and restore, demo spaces and reset, export, the test-account removal
   plan, account and patient delete. Tick each box of the checklist in the work order.

## Tests

`apps/web/lib/anesthesia/round2.db.test.ts` (new) on a scratch database: every route per kind of
caller; an entry sent twice; a stop before its start; a request closed by a short case and not by
an unrelated operation; the settings defaults with no row. The record's sync rules test extended.
An upgrade rehearsal from a database `main` built: one migration, nothing refused by
`apps/web/scripts/check-migrations.ts`, every new table with a primary key. The demo reset twice:
the same ids. Web types and tests, shared tests, against the baseline.

## Docs that travel with it

`apps/docs/content/docs/developers/offline-sync.mdx`,
`apps/docs/content/docs/self-hosting/updating.mdx`,
`apps/docs/content/docs/developers/access-control.mdx` (the lead's right).

`CHANGELOG.md`, Upgrade notes: `Sync rules changed: every phone downloads its data again once.
Redeploy the sync service after the web deploy.`

## Done when

The contract is pushed, the rehearsal and the two proofs (no synced row rewritten, no chart moved)
are in the report, every route answers per the contract on a local stack, and the lead has the
ordered steps for the deploy: web, the migrate log, then the sync service by hand.
