# Chart access on the phone: sync scoping (next step)

Status: not built. The server and both apps apply the chart rule (`evaluateChartAccess` in
`packages/shared/src/care-team/chart-access.ts`, server side `apps/web/lib/patient/chartAccess.ts`):
admins and triage see every chart; doctors see their care team's patients and patients in their
specialties, and any other chart during a 24-hour look. The PowerSync sync rules still send every
chart to every approved account (`reference_data`, `chart_media`, `clinical_lists`,
`medication_orders`, `anesthesia_record` in `apps/powersync-server/config/sync-rules.yaml`), so on
the phone the rule is applied by the screens, not by what the phone holds.

## What scoping needs

1. **An access table the sync rules can read.** Sync rules can't join or read views, and extra
   parameter queries add buckets rather than narrow them. So the server keeps
   `patient_access(user_id, patient_id, reason)` for non-admin doctors (care team rows, specialty
   matches, running 24-hour looks) and `sync_scope(user_id, scope)` with `all` for triage and
   admins. Postgres functions keep it current on changes to `patients.specialties`,
   `patient_care_team`, `users` (specialties, account type, approval), `admins` and
   `chart_access_grants`. Looks end by time, so a sweep (when looks are read, and on a timer)
   removes expired ones.
2. **Buckets.** One `chart` bucket keyed by patient
   (`SELECT patient_id FROM patient_access WHERE user_id = request.user_id()`) with the patient row
   and every child table (notes, note edits, list items, visits, observations, orders, rx items,
   media rows, calls, anesthesia rows). The shared buckets above take their parameter query from
   `sync_scope` (triage and admins only). Column lists stay identical wherever a table appears in
   more than one bucket (a row sent by several buckets keeps only the newest copy, whole).
3. **A slim list for everyone.** A separate client table (`FROM patients AS patient_list`, the
   shared list columns from `packages/shared/src/patient-dashboard/list-fields.ts`) for every
   approved account. The phone's dashboard, search, patient cards and statistics read
   `patient_list`; the chart reads `patients`.
4. **Limits.** Each chart is a bucket. PowerSync allows 1000 buckets per connection and 1000
   parameter-query results per user by default; self-hosted instances raise both under
   `api.parameters` (`max_buckets_per_connection`, `max_parameter_query_results`). A doctor whose
   specialties cover more patients than that would fail to sync: measure on a real organization,
   set the limits with headroom (e.g. 5000) and log when someone nears them. Sync Streams
   (subscribe when a chart opens) would remove the limit; check support on the pinned service and
   SDK first.
5. **Phone.** When a chart's bucket leaves (a look ends, a doctor leaves a care team), its rows
   leave the phone; unsent edits still upload. The open chart must say "this chart is no longer
   on this phone" instead of showing an empty page. A started look reaches the phone with the next
   sync, so the look also works offline afterwards.
6. **Tests.** Rules tests in the style of `apps/mobile/src/services/powersync/__tests__/uploadRoutes.test.ts`: every
   child table in the `chart` bucket, identical column lists, no chart columns in `patient_list`,
   and a run against a local PowerSync stack with a doctor, a triage account and a look.

The first sync after the change downloads a doctor's caseload once; triage and admins see no
change in volume.
