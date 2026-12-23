# Sync rig: many phones, random scenarios, invariants

A test rig for sync. It plays seeded, repeatable, random scenarios with several headless
"phones" and web users against a real local stack (Postgres, the PowerSync service, the web
app), then checks rules that must always hold. A seed that fails runs again as the same
scenario.

- Code and the full how-to: `scripts/sync-rig/` (start with its `README.md`).
- Test code only. Nothing under `apps/` or `packages/` changes, and nothing ships.
- First written 2026-12-23. The numbers below are from that night, on one busy Mac mini.

## Why

The edge-case audit (`docs/audits/edge-case-audit.md`) found sync bugs one at a time, by hand.
Chart-access sync (`docs/features/chart-access-sync.md`) added tables, triggers and a sweep.
No test exercised sync with more than one device, and none at random.

## Run it

```
pnpm install --frozen-lockfile --filter web... --filter mobile...   # once
scripts/sync-rig/run.sh                    # the fixed small set; exits 0 when nothing new broke
scripts/sync-rig/run.sh run --seeds 1-50   # random scenarios
scripts/sync-rig/run.sh replay 17          # one seed again
scripts/sync-rig/run.sh breaks             # break the rig on purpose; each break must be caught
scripts/sync-rig/run.sh down               # stop the stack
```

It starts its own stack (Postgres 5611, PowerSync 6611, web 3611, container `fl-syncrig-1`)
with `scripts/openemr-test/powersync/up.sh`. Local stacks only: it creates accounts and writes
rows, so never point it at a shared or deployed server.

## What a scenario is

- Accounts: an admin, a triage account, three doctors over two specialties, one account still
  waiting for approval, one that the admin denies mid-run. Three to six are phones; some also
  act on the web.
- Steps, in one seeded order: local writes on phones, requests through the web API, phones
  going offline and coming back, uploads whose answer is lost or refused, a phone killed and
  restarted, sign-out and account switch with unsent rows, the web API down for everyone, the
  PowerSync container cut off the network.
- A headless phone runs the phone app's own sync code (`PowerSyncService`, the upload
  modules, the schema, the sign-out guards) under Bun. React Native is replaced at the edges.

## What it checks

| | Rule |
|---|---|
| 1 | A phone that lived through the scenario holds what a brand-new phone of the same account holds |
| 2 | Every local write is on the server, or the person was told, or it is still queued |
| 3 | Nothing was made twice |
| 4 | A phone holds exactly the charts the server lets its account open, and no rows of other charts |
| 5 | Queued rows of other features are still in the shared offline queue |
| 6 | No row was sent before its parent; no orphans on the server |
| 7 | The server never answered 5xx |
| 8 | An online, signed-in phone does not keep unsent changes |

## What it cannot check

- No real phone: no screen, hook or view model runs. What a screen shows is not checked.
- No real radio: "offline" is a refused request and a cut socket, not a slow or half-open link.
- No SQLCipher, no op-sqlite, no Keychain, no background or foreground life cycle of the OS.
- The sign-in flow and four of the local writes (notes, care team, new patient, link code) are
  copies of the statements in the app's React hooks. A change there needs the same change in
  the rig (`src/phone/main.ts`, `src/phone/writes.ts`).
- The anesthesia record's nine tables are not written by any step.
- Web users act through the API with a phone-style session. No browser page runs.
- Steps run one after the other. Two things happening in the same millisecond are only tried
  with `RIG_RACE=1`, and such a run replays less exactly.

The table of real modules and stand-ins is in `scripts/sync-rig/README.md`.

## What it found

Seeds 1 to 320, one scenario each, on one stack:

| | |
|---|---|
| Scenarios | 320 (10 of them, seeds 41-50, with `RIG_RACE=1`) |
| Size | 44 steps on average (25 to 70); 3 to 6 phones; about 14,000 steps, 3,600 local writes and 14,000 requests in all |
| Time | median 25 s per scenario (5 s to 161 s; the Mac was busy with other work), about 2 h 40 min in all |
| Passed | 238 |
| Failed on a bug below | 82 (some on two) |
| Left unexplained | 0 |

Every failure was read. Eight scenarios first failed because the rig was wrong; those are in
"False alarms" and passed (or showed only a bug below) after the rig was fixed.

What the scenarios did, counted in the last 179 (asked by the seed, and really done; the rest
were skipped because that phone did not hold the chart or row, or was signed out):

| | Asked | Done |
|---|---|---|
| Local writes: patient create / edit / dashboard edit | 219 / 194 / 523 | 207 / 125 / 495 |
| Notes: create / edit / publish / delete | 367 / 121 / 37 / 54 | 246 / 45 / 13 / 22 |
| List entries: add / edit / remove | 369 / 112 / 69 | 247 / 47 / 30 |
| Vitals with their visit: add; remove a reading; remove a visit | 254; 34; 23 | 171; 1; 0 |
| Care team: join / leave / yield lead | 366 / 103 / 37 | 282 / 19 / 5 |
| Telegram link code | 72 | 65 |
| Web API: patient create / edit / specialties | 600 / 205 / 188 | 599 / 195 / 110 |
| Web API: notes, list entries, care team, looks, orders, messages, settings | 688 | 440 |
| Admin: approve, deny, sign out phones | 72 | 72 |
| Phone offline stretches; kill and restart; sign-outs; sign-ins | 716; 148; 139; 139 | 716; 148; 126; 86 |
| Lost answers; refused (400); 401; 500; 503 | 142; 52; 37; 49; 76 | all |
| Sync service cut off; web API down for all | 96; 88 | all |
| Rows of other features queued; account-type switch | 122; 54 | all |

Thin spots: removing a reading or a visit almost never ran (the seed rarely picks one the
phone holds), and prescription orders mostly got refused. Those paths are not tested by these
runs.

Six causes, all ordinary bugs.

### F1. A refused list entry, vital or visit leaves the phone and nobody is told

| | |
|---|---|
| What a user sees | They add an allergy (or a medicine, a problem, vitals) offline. Back online the server refuses it, for example because the chart moved to another specialty meanwhile. The entry disappears from the phone. The sync sheet's list of refused changes stays empty. |
| How often | 19 of 320 scenarios (6%) |
| Smallest scenario | `scripts/sync-rig/cases/refused-list-entry-not-told.json` (7 steps, 2 phones) |
| Where | `apps/mobile/src/services/powersync/PowerSyncService.ts`, `processListItemChange` and `processVisitChange`: they ignore the `'drop'` outcome that `uploadListItemChange` and `uploadVisitChange` return. Only a thrown `UploadRefusedError` reaches `uploadRefusalStore.record` (same file, `processTableChanges`). |
| Whose bug | The phone app |
| How sure | Seen in the rig and confirmed by reading the code. The audit's DB-6 says refusals are listed in the sync sheet; these three tables are not. |

### F2. A Telegram link code made offline is never sent

| | |
|---|---|
| What a user sees | Offline, the phone shows a link code and says "This code will sync when you reconnect". The doctor reads it out. After reconnecting, the phone shows a different code: the server made its own. The first code never exists on the server, so the patient cannot link with it. |
| How often | 64 of 320 scenarios (20%): every scenario that makes a code offline |
| Smallest scenario | `scripts/sync-rig/cases/offline-link-code-replaced.json` (6 steps, 1 phone) |
| Where | `apps/mobile/src/components/patient-chart/messaging/TelegramLinkCode.tsx` (the offline branch makes the code and the message), `PowerSyncService.processTelegramLinkCodeChange` (sends a POST with no code), `apps/web/lib/telegram-db-helpers.ts` `generateLinkCode` (always makes a new one) |
| Whose bug | The phone app and the route together: nothing carries the code |
| How sure | Seen in the rig and confirmed by reading the code |

### F4. Two edits at the same moment put one person on a care team twice

| | |
|---|---|
| What a user sees | A triage account that edits a chart is put on its care team by the server. When two of that person's edits arrive in the same moment (the phone uploading while the web saves, or two requests of one page), the team lists the person twice. |
| How often | 2 of 320 scenarios (seeds 104 and 300). It depends on timing: seed 104 did not repeat it on a second run. The small case hit it 2 times out of 3. |
| Smallest scenario | `scripts/sync-rig/cases/racy/same-person-twice-on-team.json` (depends on timing; run it by name) |
| Where | `apps/web/lib/server/ensureCareTeamMembership.ts`: it looks for a row, then inserts one, with no transaction and no unique index on patient and person for rows that are not removed (`patient_care_team` has none) |
| Whose bug | The server |
| How sure | Seen in the rig and confirmed by reading the code |

### F5. Queued sends are dropped without a question when another person signs in

| | |
|---|---|
| What a user sees | A person has unsent rows of other features in the phone's offline queue (a staff message or a patient message typed offline, a photo waiting to upload) and signs out. Someone else signs in on that phone. The phone starts the new person from an empty database, which is right. But it only asks about unsent chart changes; the queued rows are deleted and nobody is told. |
| How often | 3 of 320 scenarios (seeds 118, 179, 251), and every run of the small case |
| Smallest scenario | `scripts/sync-rig/cases/queued-sends-lost-on-account-switch.json` (5 steps, 1 phone) |
| Where | `apps/mobile/src/services/LocalDataGuard.ts` `prepareLocalData`: the count it asks about comes from `countPendingChangesOnDisk`, which counts `ps_crud` only. `offline_queue` is not counted. |
| Whose bug | The phone app |
| How sure | Seen in the rig with stand-in rows shaped like those features' rows, and confirmed by reading the guard. The features' own send loops do not run in the rig. |

### F6. Signing out while an upload is under way drops the rest of the batch

| | |
|---|---|
| What a user sees | A person makes a patient with a list entry offline, comes back online and signs out straight away, keeping the data on the phone. The patient reaches the server. The list entry does not: it is gone from the phone's queue, it was never sent, and nothing says so. Signing in again does not send it. |
| How often | 1 of 320 scenarios (seed 272, which repeated it on a second run); the small case hit it 3 times out of 3 |
| Smallest scenario | `scripts/sync-rig/cases/sign-out-during-upload-drops-rest.json` (it depended on timing before the fix and hit it 3 times out of 3) |
| Where | `apps/mobile/src/services/powersync/PowerSyncService.ts` `uploadData`: when one table of a batch was sent and another throws a plain error, the whole batch is still marked done ("Only complete the batch if at least one table succeeded"). Here the error is "No authentication token available" from `processTableChanges`, because sign-out (`AuthContext.logout`) clears the tokens before it closes the database. Any other unexpected error in one table of a batch would be dropped the same way. |
| Whose bug | The phone app |
| How sure | Seen in the rig (the phone's log shows the order) and confirmed by reading `uploadData`. The app's real sign-out makes one more network call before it clears the tokens, so the timing on a phone differs; the order of the two steps is the same. Not tried on a device. |
| Status | Fixed on branch `fix/upload-batch-keeps-unsent`. A batch is marked done only when every change in it is settled (table below). A missing session token keeps the batch, so the entry goes when the person is signed in again. The case must pass now and runs with the fixed small set; the entry is gone from `findings.json`. Seen in jest and in the rig; not tried on a device. |

What happens to a batch of two tables, A uploaded before B:

| Table A | Table B | Before | Now |
|---|---|---|---|
| sent | sent | Batch done | The same |
| sent | refused by the server (most 4xx) | Batch done; B's change listed in the sync sheet | The same |
| sent | to be sent again (no answer, 401, 408, 429, a 5xx for up to 15 minutes) | Batch kept; A is sent again with B | The same |
| sent | no session token (sign-out under way) | **Batch done: B's changes dropped unsent** | Batch kept; all of it goes after the next sign-in |
| sent | an error inside the app | **Batch done: B's changes dropped unsent** | Batch kept and sent again for up to 15 minutes; then that change is listed in the sync sheet as not sent, and the rest goes |
| an error inside the app | sent | **Batch done: A's changes dropped unsent** (when more than half of A's changes failed; fewer: only those were dropped) | As the row above; B waits behind A meanwhile |
| an error inside the app | an error inside the app | Batch kept and sent again without end: nothing later could upload | Sent again for up to 15 minutes; then both are listed as not sent and later changes go |

Sending a kept batch again is safe as far as the routes were read: creates carry their id and
answer the row that is there, edits set the same values again, removals of a removed row answer
that row. Two things do grow with each resend: a note's edit history gets one more "updated"
entry, and a care team removal gets a new removal time.

### False alarms of the rig itself (fixed in the rig)

| What the rig said | Why it was wrong |
|---|---|
| A care team leave "was not kept" | The server puts whoever edits a chart back on its team; and an account the admin denies is taken off its teams. Both are the server's design. |
| "A visit no step made" | A vital whose visit was refused is filed by the server in a visit it makes (`visitUpload.ts`). |
| "A row was sent before its patient" | The patient was sent first and refused; its rows then got 404. That is the right order. |
| Link codes, list rows "not on the server" | The first version compared with a phone's copy; removed rows are not synced. It now reads Postgres. |
| A note delete or a care team join "was not kept" | Someone wrote the same row again later: a web save re-creates a note it does not know; the person left or joined again on another device. |
| A step "could not run" (connection reset) | The rig's web user reused an idle connection the dev server was closing. It now opens one per request. |

### F3. A value outside the server's list gets 500, not 400 (low)

| | |
|---|---|
| What a user sees | Nothing with today's apps: they only send values from the lists. A script or an older client that sends `"role": "Surgeon"` (the list says `surgeon`) or an unknown priority or status gets "Internal Server Error" and no hint what was wrong. Nothing is saved. |
| How often | Not from the random scenarios once the generator used the lists. Found while writing the rig; rule 7 caught it. |
| Smallest scenario | `scripts/sync-rig/cases/out-of-list-value-answers-500.json` |
| Where | `POST /api/patient/care-team` (`role`), `PATCH /api/patient/{id}` (`priority`, `status`): the value reaches a Postgres enum column unchecked |
| Whose bug | The server |
| How sure | Seen (repeated by hand with the seeded admin: 500 each time, the row unchanged). The routes' code was not read line by line. |

Apart from that, rule 7 saw no 5xx answer from the server in these runs.

## Breaks: does the rig notice?

`scripts/sync-rig/run.sh breaks` runs three small scenarios twice each: as they are (they
pass), and with one thing broken on purpose.

| Break | Printed with the break on |
|---|---|
| `drop-refusal` (a refused upload is dropped silently) | `2 nothing-vanished: phone:0 note.create: insert of notes was not kept, and nobody was told (the row is not on the server; last answer 400 (made by the rig))` |
| `skip-table` (`notes` out of the upload map) | `2 nothing-vanished: phone:0 note.create: insert of notes was not kept, and nobody was told (the row is not on the server; no request carried its id)` |
| `widen-bucket` (every note to every phone) | `4 access: phone0 (doctorA) holds 18 notes row(s) of charts it does not hold` (4 on a new database) |

## Same seed, same result

- `bun scripts/sync-rig/rig.ts show 17` printed the same bytes twice.
- `replay <seed> --times 2` gave the same verdict both times for seeds 4 (passes), 13 (F1) and
  36 (F1 and F2). Seed 272 (F6) and seed 118 (F5) failed the same way on a later run.
- One exception by nature: F4 needs two requests in the same few milliseconds. Seed 104 hit it
  once and passed on the second run. The scenario was the same; the server's timing was not.

## Later: real devices

The rig talks to a phone through one interface (`scripts/sync-rig/src/driver.ts`). A
simulator or Android driver can run the same scenarios and be judged by the same rules. The
README lists which steps a real device cannot do (losing one answer on purpose, direct rows in
the offline queue, its own request log).
