# Package S: server and contract

Branch `feat/my-cases-server` off `feat/my-cases`. Read the plan README first: Decisions from
Kyle, D1 to D18, Data model, Flows, Edge cases.

## Order of work

1. **Contract first, pushed before any code**: `docs/features/my-cases/contract.md` with every
   table and column (types, defaults, constraints), every route (method, path, request and response
   types, who may call it under each style, error codes), the sync buckets (which columns reach whom),
   the notices (kind, text, who gets them, when), and the shared rule's exported names and
   signatures. Shared request/response types and the rule live in `packages/shared/src/my-cases/`
   (new folder, exported like the other shared folders). Packages W, P and C build against this file;
   change it later only with a line in its "Changes" section.
2. Migration (one, generated with the repo's drizzle tooling) and schema files: the tables and
   columns of the Data model, the `patient_access` trigger for published `case_assignments` rows
   with an account (same shape as `chart_access_on_case_staff` in
   `apps/web/db/migrations/chart_sync_scope.sql`), `staffing_mode` and `monitors` nullable or
   defaulted for planned cases (check every reader of those columns, web and phone, still copes),
   `patients.surgery_date` dropped (grep first; the backups column map names it). Primary key on
   every new table. Baseline regenerated (`db:baseline`, then `db:baseline:check`).
3. Side lists: backups (`lib/backup/tables.ts`, `columnMaps.ts`), demo reset (`lib/demo/resetPlan.ts`,
   `lib/demo/policy.ts` if writes need a rule), account removal, chart export (a patient's cases
   with day and people).
4. The shared rule (`packages/shared/src/my-cases/rules.ts`): who may plan, assign, ask, accept,
   publish, call, confirm, cancel, under each style and itinerary (D2, D4, D5, D16, D17); pure, with a
   table test covering every style x actor x action.
5. Routes under `apps/web/app/api/my-cases/` (names your call, in the contract): mission case
   settings (get, put), copy settings from a mission (preview and apply, D11, including
   `portal_mission_settings`), mission roles, local staff, cases (list by mission and day range,
   plan, move, cancel, confirm, start), assignments (put me on, ask, accept, remove), drafts (get,
   put per day), publish (one day or a range, D4/D17, conflict check against what was published
   meanwhile), calls (send, answer, close, D16), import (rows matched by MRN, else name and date of
   birth; dry run first; unmatched listed, never creates patients), chat post (D12). Every route uses
   the shared rule and the existing session helpers; demo space filter like the other routes.
6. D7 on the server: `take-case` and the care-team route no longer set **Peri-Op / In Surgery**;
   starting a case does. D8: being put on a case adds a care-team row (lead only when the patient has
   none). D6: notices through `notificationService`, a new user setting `notify_case_list`, one per
   person per publish; care-team adds by someone else notify too.
7. Sweeps (D10, D17): started from `instrumentation.ts` like `chartSyncSweep`: the web draft reminder
   (5 minutes after the last web edit, once), the 17:00 "tomorrow has no list" push (mission time
   zone, at most once a day, rules in D10), the before-arrival note 3 days ahead. Quiet hours
   respected.
8. Sync rules (`apps/powersync-server/config/sync-rules.yaml`) and the phone schema
   (`apps/mobile/src/db/powerSyncSchema.ts`): a slim case-list bucket for every approved member of
   the mission (cases with their plan columns, published assignments with names and roles, the
   mission's case settings, roles and local staff), a draft bucket for that mission's planners and
   admins. Phone schema columns only; no phone screens (package P).
9. `user_settings`: `start_screen`, `notify_case_list`, with the settings route accepting them.
10. Demo seed: two made-up missions on the demo server, one **before arrival** with five planned
    days, one **on the ground** with today's list and tomorrow in draft, in different styles; the
    seeded visitor accounts include a planner. Check the demo reset keeps it working.

## Checks (record baseline first, report baseline vs after)

- web `check-types` and `test`, shared `test`, cli `test`, `db:baseline:check`.
- A scratch-database end-to-end script (kept under your scratch dir, path in your report) that,
  for each style and both itineraries: plans cases, drafts, publishes, asks and accepts, calls and
  answers, imports a spreadsheet, copies settings, and checks notices written, `patient_access`
  rows for published assignments only, care-team rows, and the patient status staying put until
  start. Run the demo reset twice and check the seed comes back identical (ids and counts).
- Sync rules: the repo's sync-rules tests, if any, pass; read your bucket queries against the
  PowerSync facts in skill `firstline-mobile-verify` (no views; parameter queries).

## Done when

The contract is pushed, every route answers on a local stack per the contract, the end-to-end
script passes, and the docs page `apps/docs/content/docs/developers/access-control.mdx` has one
section on who may plan cases (code paths in its frontmatter). Update this package's row in the
README Tracking table on your branch.
