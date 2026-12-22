# Chart access on the phone: sync scoping

Status: built (December 2026). A phone holds the charts its person may open, by the chart rule
(`evaluateChartAccess` in `packages/shared/src/care-team/chart-access.ts`, server side
`apps/web/lib/patient/chartAccess.ts`): admins and triage every chart; a doctor the charts of
patients on their care team, in their specialties, with a running 24-hour look, and of anesthesia
cases they are named on (the case screens read the chart's weight and allergies). Every approved
account keeps the slim patient list.

## How it works

1. **Who holds what: two tables the database keeps.** `sync_scope(user_id, scope)` says `all`
   (approved admins and every approved non-doctor) or `chart` (approved doctors);
   `patient_access(user_id, patient_id, reason, look_until)` has one row per chart a doctor may
   open. Triggers on `users`, `admins`, `patients`, `patient_care_team`, `chart_access_grants`,
   `surgical_cases` and `case_staff` keep both current
   (`apps/web/db/migrations/chart_sync_scope.sql`, migration 0088; a fresh install applies the same
   file after the baseline). Looks end by time, which writes nothing: `chart_access_sweep()` runs
   every minute from the web server (`apps/web/instrumentation.ts`,
   `apps/web/lib/patient/chartSyncSweep.ts`). Accounts not approved have no rows and get no charts.
2. **Buckets** (`apps/powersync-server/config/sync-rules.yaml`). `chart` is one bucket per
   patient (`SELECT patient_id FROM patient_access WHERE user_id = request.user_id()`) with the
   patient row and every child table (notes and their edits, video calls, media, lists, visits,
   observations, orders, the anesthesia record). `reference_data`, `medication_orders`,
   `chart_media`, `clinical_lists` and `anesthesia_record` carry every chart for `sync_scope =
   'all'`. A table has the same columns and filters in both (a row several buckets send keeps
   only the newest copy, whole; `apps/web/lib/patient/chartSyncRules.test.ts` checks it).
   `note_edits` got a `patient_id`, filled by a trigger, so edits travel with their chart.
3. **The slim list.** `org_reference` sends `FROM patients AS patient_list` (the list columns of
   `packages/shared/src/patient-dashboard/list-fields.ts` plus `has_telegram`) to every approved
   account, with missions and the anesthesia lists. The phone reads lists through
   `patientListRowsSql()`: a held chart's `patients` row (it carries local edits), else the
   `patient_list` row. Dashboard edits of a chart the phone doesn't hold go to `patient_list` and
   upload as `PATCH /patient/{id}` (dashboard fields are open to every staff member).
4. **Limits.** Each chart is a bucket. The sync service's start script sets
   `max_buckets_per_connection` and `max_parameter_query_results` to `POWERSYNC_MAX_BUCKETS`
   (default 5000; PowerSync's own default is 1000). A doctor over the limit gets a sync error.
   Sync Streams (subscribe when a chart opens) would remove the limit; not used yet.
5. **Phone.** A chart that leaves while open shows "You no longer have access to this chart." and
   goes back; one just granted shows "Getting this chart…" until it arrives
   (`apps/mobile/src/utils/chartOnPhone.ts`). Unsent edits still upload. Measured on a local
   stack: a started look reached the sync stream in about 1.5 s, an ended one left in about 0.2 s.
6. **Tests.** `chartSyncRules.test.ts` (rules as text), `chartSync.db.test.ts` (the tables follow
   the chart rule for every seeded account and patient, and every kind of change; needs
   `CHART_ACCESS_TEST_DATABASE_URL`), the phone's `uploadRoutes.test.ts` and `chartOnPhone.test.ts`.

The first sync after the change downloads every phone's data once (as on any sync-rule change); a
doctor's phone then holds their caseload only.

## Why not keep every chart on every phone, hidden?

A hidden copy gives a doctor nothing offline: opening a chart outside their care team and
specialties needs a 24-hour look, and starting a look needs the server. A lost phone carries far
fewer charts. Triage and admins still carry everything; a doctor going somewhere without signal
joins the care team, or starts a look, before leaving.
