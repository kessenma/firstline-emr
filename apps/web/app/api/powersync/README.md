# PowerSync admin API routes

Routes the admin dashboard's PowerSync section (`components/adminDashboard/sections/powersync/`)
reads. All of them are admin tools; on the demo server `lib/demo/policy.ts` blocks them.

| Route | What it answers |
|-------|-----------------|
| `GET /api/powersync/health` | The sync service's liveness probe (`ready`, `started`, `touched_at`), passed through. `touched_at` is the last activity, not a start time, so the dashboard shows no uptime. |
| `GET /api/powersync/sync-stats` | Row counts and disk size of the synced tables. |
| `GET /api/powersync/processed-queue?limit&offset&table&operation` | Recent changes from `user_profile_logs`, newest first, with `total` and `hasMore` for paging. The dashboard's "Load more" asks for the next `offset`. |
| `GET /api/powersync/account-switches` | Offline account switches reported by phones. |

## No upload queue

There is no server-side record of a phone's pending uploads: a phone keeps its own upload queue
and PowerSync sends it when the phone is online. The dashboard used to show a Pending Queue tab
with Retry all failed and Clear completed buttons, backed by three routes that always answered
success without doing anything. They were removed (docs/features/admin-api-fixes, D3). Building a
real queue would need a table the phones report into; that is not planned.
