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
pnpm install --frozen-lockfile --filter web... --filter mobile... --filter firstline-sync-rig   # once
scripts/sync-rig/run.sh                    # the fixed small set; exits 0 when nothing new broke
scripts/sync-rig/run.sh run --seeds 1-50   # random scenarios
scripts/sync-rig/run.sh replay 17          # one seed again
scripts/sync-rig/run.sh breaks             # break the rig on purpose; each break must be caught
scripts/sync-rig/run.sh down               # stop the stack
```

On pull requests that touch sync code, the workflow `Sync rig` runs the same fixed small set
(`scripts/sync-rig/ci.sh`, 6 to 9 minutes). Known findings stay green; anything new fails.

It starts its own stack (Postgres 5611, PowerSync 6611, web 3611, container `fl-syncrig-1`)
with `scripts/openemr-test/powersync/up.sh`. Local stacks only: it creates accounts and writes
rows, so never point it at a shared or deployed server.

## When the phone app changes under the rig

The rig loads the phone's own files, so a phone change can stop it. Two did, on 2026-12-24:

| What changed in the app | What the rig did | Fix in the rig |
|---|---|---|
| Release builds refuse `http://` sync and server addresses (`utils/encryptedTransport.ts`, PR #57) | The rig's phones run as a release build (`__DEV__` false), dropped the stack's `http://localhost` sync address and fell back to the guess `http://localhost:6061`, another program's PowerSync on the same Mac. Every case waited and timed out (`PSYNC_S2101 signature verification failed`). | `__DEV__` stays false. The rig allows plain http to its own stack only (its two host:port pairs, loopback hosts), by wrapping the app's `isPlainTransport` as it loads. The app's rule for real builds is unchanged. |
| "Remove data" also clears picker copies, the network cache and old store bytes (`services/localLeftovers.ts`) | Every phone died at start: the rig's react-native-fs stand-in had no `CachesDirectoryPath` | The stand-ins gained the cache folders, `readDir`, MMKV stores per id with `importAllFrom` / `deleteMMKV`, and `TurboModuleRegistry` |

So that the first kind cannot hide again, the rig now refuses to start when a phone would use
any address but the rig's own stack (`The rig refuses to start: ...`, exit code 2), and refuses
every request to another address during a run.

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
| 2 | Every local write is on the server, or the person was told, or it is still queued; a kept edit or publish is not undone by the row's create sent again |
| 3 | Nothing was made twice, and triage is told once that a patient is new |
| 4 | A phone holds exactly the charts the server lets its account open, and no rows of other charts |
| 5 | Queued rows of other features are still in the shared offline queue |
| 6 | No row was sent before its parent; no orphans on the server |
| 7 | The server never answered 5xx |
| 8 | An online, signed-in phone does not keep unsent changes |
| 9 | The anesthesia record: a signed case takes addenda only (no plain entry typed after the signature, no new staff row), and a change of who is charting is recorded by an event |

## What it cannot check

- No real phone: no screen, hook or view model runs. What a screen shows is not checked.
- No real radio: "offline" is a refused request and a cut socket, not a slow or half-open link.
- No SQLCipher, no op-sqlite, no Keychain, no background or foreground life cycle of the OS.
- The sign-in flow, three of the local writes (notes, care team, new patient) and the link code
  request are copies of the statements in the app's React hooks and screens. A change there
  needs the same change in the rig (`src/phone/main.ts`, `src/phone/writes.ts`).
- The anesthesia record is written only with `--anesthesia` (`run.sh run --seeds 1-30
  --anesthesia`, and the cases named `anesthesia-*`). The beta switch as the phone sees it
  (its cached org profile) is not modelled: a phone offers the record whatever the switch
  says, and the server's `feature_off` answer decides. The assessment before a case is
  written on the web only; the phone has no form for it.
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

### The anesthesia record (`--anesthesia`, December 24)

Seeds 1 to 40 with `--anesthesia`, on one stack: 24 passed, 16 failed only on F7, none
unexplained (615 s). An earlier run of seeds 1 to 30, before the generator wrote entries
mostly on the phone that started the case, found F8 once (anes-30).

What the 16 kept runs did (asked by the seed, and really done; a step is skipped when the
app would not offer it: not a doctor, the case not on the phone, someone else charting it):

| | Asked | Done |
|---|---|---|
| Start a case with its staff | 39 | 39 |
| Entries (six kinds, some back-timed, some corrections) | 66 | 48 |
| Sign; strike an entry; take over charting; hand over | 7; 5; 10; 2 | 7; 1; 1; 1 |
| Assessment on the web; beta switch on or off | 11; 16 | all |

Thin spots: strikes, take-overs and handovers ran only once each in these runs, and an
entry after the signature (an addendum) is tried mainly by the case
`anesthesia-take-over-and-late-entry`. Invariant 9 found nothing.

### The findings

The 320 seeds found six causes (F1 to F6), all ordinary bugs; the anesthesia runs found two
more (F7, F8).

### F1. A refused list entry, vital or visit leaves the phone and nobody is told

| | |
|---|---|
| What a user sees | They add an allergy (or a medicine, a problem, vitals) offline. Back online the server refuses it, for example because the chart moved to another specialty meanwhile. The entry disappears from the phone. The sync sheet's list of refused changes stays empty. |
| How often | 19 of 320 scenarios (6%) |
| Smallest scenario | `scripts/sync-rig/cases/refused-list-entry-not-told.json` (7 steps, 2 phones) |
| Where | `apps/mobile/src/services/powersync/PowerSyncService.ts`, `processListItemChange` and `processVisitChange`: they ignore the `'drop'` outcome that `uploadListItemChange` and `uploadVisitChange` return. Only a thrown `UploadRefusedError` reaches `uploadRefusalStore.record` (same file, `processTableChanges`). |
| Whose bug | The phone app |
| How sure | Seen in the rig and confirmed by reading the code. The audit's DB-6 says refusals are listed in the sync sheet; these three tables are not. |
| Status | Fixed on branch `fix/refused-upload-is-told`. `uploadListItemChange` and `uploadVisitChange` now throw `UploadRefusedError` like every other upload, so the sync sheet lists the refusal with the kind of entry, the patient and the server's sentence ("An allergy for … wasn't saved on the server: …"). The case must pass now, and the entry is gone from `findings.json`. Seen in jest and in the rig; not tried on a device. |

### F2. A Telegram link code made offline is never sent

| | |
|---|---|
| What a user sees | Offline, the phone shows a link code and says "This code will sync when you reconnect". The doctor reads it out. After reconnecting, the phone shows a different code: the server made its own. The first code never exists on the server, so the patient cannot link with it. |
| How often | 64 of 320 scenarios (20%): every scenario that makes a code offline |
| Smallest scenario | `scripts/sync-rig/cases/offline-link-code-replaced.json` (6 steps, 1 phone) |
| Where | `apps/mobile/src/components/patient-chart/messaging/TelegramLinkCode.tsx` (the offline branch makes the code and the message), `PowerSyncService.processTelegramLinkCodeChange` (sends a POST with no code), `apps/web/lib/telegram-db-helpers.ts` `generateLinkCode` (always makes a new one) |
| Whose bug | The phone app and the route together: nothing carries the code |
| How sure | Seen in the rig and confirmed by reading the code |
| Status | No longer possible on `main` since PR #57: the phone makes a link code online only (the server makes it) and the button is disabled offline. Branch `fix/offline-link-code-needs-connection` also takes the sentence "Making a link code needs a connection to the server." away once the phone is back online, so the button is offered again, and no longer sends a link code row an earlier build queued offline (the server would only make a different code). The sync sheet says instead "A Telegram link code for … wasn't saved on the server: Link codes are made only by the server now, so the code shown offline will not work. Make a new one while connected." The rig's link code step does what the screen does (no row; online it asks the server). The case must pass, a second case (`link-code-queued-by-earlier-build`) covers the old row, and the entry is gone from `findings.json`. Seen in jest and in the rig; not tried on a device. |

### F4. Two edits at the same moment put one person on a care team twice

| | |
|---|---|
| What a user sees | A triage account that edits a chart is put on its care team by the server. When two of that person's edits arrive in the same moment (the phone uploading while the web saves, or two requests of one page), the team lists the person twice. |
| How often | 2 of 320 scenarios (seeds 104 and 300). It depends on timing: seed 104 did not repeat it on a second run. The small case hit it 2 times out of 3. |
| Smallest scenario | `scripts/sync-rig/cases/racy/same-person-twice-on-team.json` (depends on timing; run it by name) |
| Where | `apps/web/lib/server/ensureCareTeamMembership.ts`: it looks for a row, then inserts one, with no transaction and no unique index on patient and person for rows that are not removed (`patient_care_team` has none) |
| Whose bug | The server |
| How sure | Seen in the rig and confirmed by reading the code |
| Fixed | On branch `fix/care-team-once`. The three places that add a person to a team (after an edit, the join request, "take case") take a lock for the patient and person, then look and add in one transaction (`apps/web/lib/server/careTeamPlace.ts`). Before: the small case hit it 4 times out of 11. After: 0 out of 40, and seeds 104 and 300 pass. Migration `0099_care_team_once` then adds the unique index `pct_patient_user_active_idx` (one active row per patient and person), so the rule also holds for a restore or SQL by hand. It first merges rows already doubled: the earliest row stays (with a lead the person held on a later row), later ones are marked removed. Test: `apps/web/db/careTeamOnce.db.test.ts`. |

### F5. Queued sends are dropped without a question when another person signs in

| | |
|---|---|
| What a user sees | A person has unsent rows of other features in the phone's offline queue (a staff message or a patient message typed offline, a photo waiting to upload) and signs out. Someone else signs in on that phone. The phone starts the new person from an empty database, which is right. But it only asks about unsent chart changes; the queued rows are deleted and nobody is told. |
| How often | 3 of 320 scenarios (seeds 118, 179, 251), and every run of the small case |
| Smallest scenario | `scripts/sync-rig/cases/queued-sends-lost-on-account-switch.json` (5 steps, 1 phone) |
| Where | `apps/mobile/src/services/LocalDataGuard.ts` `prepareLocalData`: the count it asked about came from `countPendingChangesOnDisk`, which counted `ps_crud` only. `offline_queue` was not counted. |
| Whose bug | The phone app |
| How sure | Seen in the rig with stand-in rows shaped like those features' rows, and confirmed by reading the guard. The features' own send loops do not run in the rig. |
| Status | Fixed on branch `fix/queued-sends-asked-before-switch`. The guard now reads `ps_crud` and `offline_queue` (`readUnsentOnDisk`) and names what it found ("2 messages and 1 photo from the last person who signed in here haven't been sent yet …"), at a sign-in by another person, at a server switch and before the data is removed at sign-out. The case must pass now, and the entry is gone from `findings.json`. The rig's stand-in rows now carry the operations the features write. Seen in jest and in the rig; not tried on a device. |
| Same for held anesthesia changes | Anesthesia changes the server refused for good are held in `anesthesia_unsent` until they are sent again from their case. They were cleared without a question the same way. Branch `fix/held-anesthesia-changes-asked-before-switch` counts them with the rest and names them ("2 refused anesthesia record changes from the last person who signed in here haven't been sent yet …"); "Send now" does not send them, and the message says "Refused anesthesia record changes are sent again from their case." Case `held-anesthesia-asked-on-account-switch` (failed on `main`, passes on the branch). |

### F6. Signing out while an upload is under way drops the rest of the batch

| | |
|---|---|
| What a user sees | A person makes a patient with a list entry offline, comes back online and signs out straight away, keeping the data on the phone. The patient reaches the server. The list entry does not: it is gone from the phone's queue, it was never sent, and nothing says so. Signing in again does not send it. |
| How often | 1 of 320 scenarios (seed 272, which repeated it on a second run); the small case hit it 3 times out of 3 |
| Smallest scenario | `scripts/sync-rig/cases/sign-out-during-upload-drops-rest.json` (it depended on timing before the fix and hit it 3 times out of 3) |
| Where | `apps/mobile/src/services/powersync/PowerSyncService.ts` `uploadData`: when one table of a batch was sent and another throws a plain error, the whole batch is still marked done ("Only complete the batch if at least one table succeeded"). Here the error is "No authentication token available" from `processTableChanges`, because sign-out (`AuthContext.logout`) clears the tokens before it closes the database. Any other unexpected error in one table of a batch would be dropped the same way. |
| Whose bug | The phone app |
| How sure | Seen in the rig (the phone's log shows the order) and confirmed by reading `uploadData`. The app's real sign-out makes one more network call before it clears the tokens, so the timing on a phone differs; the order of the two steps is the same. Not tried on a device. |
| Status | Fixed on branch `fix/sync-resend-safe`. A batch is marked done only when every change in it is settled (table below). A missing session token keeps the batch, so the entry goes when the person is signed in again. The case must pass now and runs with the fixed small set; the entry is gone from `findings.json`. Seen in jest and in the rig; not tried on a device. |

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

A kept batch is sent again whole, so each upload route has to take a repeat. What was read and
tried: a patient create sent again is answered with the patient as stored and writes nothing,
also after a web edit (F9, fixed on the same branch); edits set the same values again; removals
of a removed row answer that row. Two things grow with each resend: a note's edit history gets
one more "updated" entry, and a care team removal gets a new removal time.

### F7. A doctor named on an anesthesia case holds the chart, but the routes refuse it

| | |
|---|---|
| What a user sees | Doctor A starts an anesthesia case and names doctor B, of another specialty and not on the care team, as the anesthesia provider (or watcher). Doctor B's phone then gets the patient's chart through sync, as `docs/features/chart-access-sync.md` says it should ("anesthesia cases they are named on"). But the routes refuse that chart to doctor B (`GET /api/patient/{id}` answers 403), so whatever doctor B changes in it on the phone is likely refused on upload. Not checked here: which of doctor B's chart changes the server refuses. |
| How often | 8 of the first 30 anesthesia seeds, 16 of the 40 after the generator change, and every run of the small case |
| Smallest scenario | `scripts/sync-rig/cases/named-on-case-chart-refused.json` (5 steps, 2 phones) |
| Where | The sync side gives the chart to people named on a case (`apps/web/db/migrations/0092_chart_rule_on_tables.sql`, "Anesthesia cases: the people named on a case"). The routes' rule (`evaluateChartAccess` in `packages/shared/src/care-team/chart-access.ts`, through `apps/web/lib/patient/chartAccess.ts`) has no such path. |
| Whose bug | The server: its two chart rules disagree. Which one is meant is for the lead; the doc reads as if both should allow it. |
| How sure | Seen in the rig; the missing path confirmed by reading `chartAccess.ts`. Not tried on a device. |
| Status | Not fixed (recorded only). In `findings.json` as F7. |

### F8. An anesthesia case refused with 404 is sent again and again; the queue never drains

| | |
|---|---|
| What a user sees | A doctor starts a case with two people on it while offline. Meanwhile the server takes the chart away (here: the patient moved to another specialty). Back online, the server answers 404 for the case. The phone keeps the case as "Not on the server", as meant, but then sends the case and its staff rows again and again: in 2.5 minutes about 180 requests, the case "kept" 24 times, and the queue still holds 3 changes. Every later change of that phone waits behind them. |
| How often | 1 of the first 30 anesthesia seeds (anes-30, before the generator wrote entries mostly on the starting phone; 0 of 40 after), and 2 of 2 runs of the small case. With one staff row instead of two, the same case drained after about 40 s (6 resends). |
| Smallest scenario | `scripts/sync-rig/cases/slow/case-refused-404-never-drains.json` (8 steps, 2 phones; about 2.5 minutes, so it is not in the fixed set: run it by name) |
| Where (likely) | `apps/mobile/src/services/powersync/anesthesiaUpload.ts`: a 404 is retried a few times, then the case is held. Its staff rows also get 404, and while their case is still in the queue (`isParentPending`) they are retried, so the batch is not completed and the case comes back; its 404 count was cleared when it was held, so it starts over. Read, not traced step by step. |
| Whose bug | The phone app |
| How sure | Seen in the rig twice (the phone's log shows the loop); the cause above is from reading the code. Not tried on a device. |
| Status | Not fixed (recorded only). In `findings.json` as F8 (the unsent changes). The chart and case left on the phone also break rules 1 and 4 in that scenario; those are not listed as F8, so a seed that hits F8 still shows them as new. |

### F9. A patient create sent again undid a later edit (fixed)

Found on a simulator with the fix for F6 (a kept batch sends the create again), not by the
seeds: there a lost answer is followed by the retry within a second, with nothing in between.

| | |
|---|---|
| What a user saw | A doctor makes a patient on the phone. The upload reaches the server but the phone does not get the answer. Before the phone sends the create again, someone corrects the name or sets status and priority on the web. After the resend the old values were back. |
| Smallest scenario | `scripts/sync-rig/cases/resent-create-keeps-later-edit.json` (6 steps, 1 phone). A lost answer there also drops the phone's connection (`"then": "offline"`), so the web edit falls between the two sends. |
| Where | `POST /api/patient` (`apps/web/app/api/patient/route.ts`, `lib/patient/createExisting.ts`): the creator's create for a patient that exists was answered as a create only while the stored patient still matched it. After an edit it answered 409, and the phone (`PowerSyncService.ts`) then sent the create's old fields to the edit route. |
| Whose bug | The server, with the phone's answer to a 409 |
| How sure | Seen in the rig (3 of 3 runs before the fix) and by requests on a local stack (409, then the phone's PATCH put the old name, status and priority back). Not tried on a device. |
| Status | Fixed on branch `fix/sync-resend-safe`. The creator's create for a patient that exists answers as a create does (201), with the patient as it is now, and writes nothing, whatever it holds; the chart rule and the 409 for everyone else come first, as before. The case passes and expects nothing. Tests: `app/api/patient/createOnce.test.ts`, `createOnce.db.test.ts`, `lib/patient/createExisting*.test.ts`. |

### F10. A note's first save sent again undoes a later edit and opens a published note

Found by reading the notes route after F9, then shown in the rig.

| | |
|---|---|
| What a user sees | A doctor writes a draft note on the phone. The upload reaches the server but the phone does not get the answer. Before the phone sends the note again, someone corrects it on the web and publishes it. After the resend the phone's first text is back and the note is a draft again. |
| Smallest scenario | `scripts/sync-rig/cases/resent-note-keeps-later-edit.json` (9 steps, 1 phone), built like F9's case. |
| Where | `PATCH /api/patient/{id}/notes/doctor-notes` (`apps/web/app/api/patient/[id]/notes/doctor-notes/route.ts`): the phone sends a new note as the whole note with its id, and the route treats the whole note for an id it has as an edit. It cannot tell a first save sent again from an edit. |
| Whose bug | The server, with the phone's upload of a new note |
| How sure | Seen in the rig, 3 of 3 runs: the web's correction was lost and the note was a draft again. Not tried on a device. |
| Status | Not fixed. The case expects rule 2 to fail. |

### False alarms of the rig itself (fixed in the rig)

| What the rig said | Why it was wrong |
|---|---|
| A care team leave "was not kept" | The server puts whoever edits a chart back on its team; and an account the admin denies is taken off its teams. Both are the server's design. |
| "A visit no step made" | A vital whose visit was refused is filed by the server in a visit it makes (`visitUpload.ts`). |
| "A row was sent before its patient" | The patient was sent first and refused; its rows then got 404. That is the right order. |
| Link codes, list rows "not on the server" | The first version compared with a phone's copy; removed rows are not synced. It now reads Postgres. |
| A note delete or a care team join "was not kept" | Someone wrote the same row again later: a web save re-creates a note it does not know; the person left or joined again on another device. |
| A step "could not run" (connection reset) | The rig's web user reused an idle connection the dev server was closing. It now opens one per request. |
| Thousands of rows differ, phones "did not catch up", after the sync service was cut | Cutting the container off the network also cut its own replication link to Postgres, which on a busy machine sometimes did not come back. The rig now checks replication after "back" and before each scenario, and restarts the service if it is not running (a line in `run.log` says so). The scenario in which the link died can still fail this way; the ones after it no longer do. |

### F3. A value outside the server's list gets 500, not 400 (low)

| | |
|---|---|
| What a user sees | Nothing with today's apps: they only send values from the lists. A script or an older client that sends `"role": "Surgeon"` (the list says `surgeon`) or an unknown priority or status gets "Internal Server Error" and no hint what was wrong. Nothing is saved. |
| How often | Not from the random scenarios once the generator used the lists. Found while writing the rig; rule 7 caught it. |
| Smallest scenario | `scripts/sync-rig/cases/out-of-list-value-answers-400.json` (named `…-answers-500` before the fix) |
| Where | `POST /api/patient/care-team` (`role`), `PATCH /api/patient/{id}` (`priority`, `status`): the value reaches a Postgres enum column unchecked |
| Whose bug | The server |
| How sure | Seen (repeated by hand with the seeded admin: 500 each time, the row unchanged). The routes' code was not read line by line. |
| Fixed | On branch `fix/out-of-list-values-answer-400`, in the two routes named above: the care team's `role` (join and change) and a patient's `priority`, `status`, `baselineAmbu` and a prescription's `rxStatus` are checked against the column's own list (`apps/web/lib/enumField.ts`) and answered 400 with the field named. Then, on the same branch, every other route a probe on a scratch stack found answering 500: `POST /api/patient` (`priority`, `status`, `baselineAmbu`), `POST /api/patient/drafts/publish` (`priority`, `status`), `POST` and `PATCH /api/patient/{id}/notes/doctor-notes` (`noteType`), `POST /api/admin/POST/create-mission` and `update-mission` (`status`), `POST /api/admin/POST/create-user`, `POST /api/auth/signup` and `POST /api/admin-signup/confirm-account` (`gender`), the filters of `GET /api/feedback` (`status`, `category`), `DELETE /api/user/device-token` (`platform`), `POST /api/notifications/admin` and `POST /api/admin/POST/notifications` (`type`), `POST /api/internal-messages/{id}` and the bot's `PATCH /api/telegram-thread/{chatId}/save-message` (`type`), and the two backup uploads (`backupMode`, checked before the file is stored). Test: `apps/web/app/api/outOfListValues.db.test.ts`. |
| Left | The account type `Evac`, which sign-up and create-user accept and the database's list lacks: branch `fix/remove-evac-account-type`. `POST /api/patient/{id}/take-case` takes a role outside the list as `surgeon` (200), as before. |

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
- December 24, after the https fix: seeds 1 to 300 again on one stack: 298 passed, seed 272
  failed on F6 and seed 300 on F4, as before; F1, F2 and F5 did not show. Four scenarios
  (seeds 74, 75, 84, 143) first failed because the sync service's replication died after a cut
  (see "False alarms"); they passed when run again after the rig's check was added.

## Later: real devices

The rig talks to a phone through one interface (`scripts/sync-rig/src/driver.ts`). A
simulator or Android driver can run the same scenarios and be judged by the same rules. The
README lists which steps a real device cannot do (losing one answer on purpose, direct rows in
the offline queue, its own request log).
