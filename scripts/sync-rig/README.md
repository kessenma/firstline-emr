# Sync rig: many phones, seeded scenarios, invariants

Test code only. It runs seeded, repeatable, random scenarios with several headless "phones"
and web users against a real local stack (Postgres + the PowerSync service + the web app),
then checks invariants. A failing seed runs again as the same scenario.

More for readers: `docs/testing/sync-rig.md` (what it found, what it cannot check).

## Run it

```
pnpm install --frozen-lockfile --filter web... --filter mobile... --filter firstline-sync-rig   # once
scripts/sync-rig/run.sh                    # the fixed small set: cases + 3 short seeds
scripts/sync-rig/run.sh run --seeds 1-50   # random scenarios, one per seed
scripts/sync-rig/run.sh run --seeds 1-30 --anesthesia   # with the anesthesia record (named anes-<n>)
scripts/sync-rig/run.sh replay 17          # one seed again (--times 2: twice)
scripts/sync-rig/run.sh cases              # the named regression scenarios (cases/)
scripts/sync-rig/run.sh breaks             # break the rig on purpose; each break must be caught
scripts/sync-rig/run.sh down               # stop the stack; prints what is left to remove
bun scripts/sync-rig/rig.ts show 17        # print a seed's scenario; needs no stack
scripts/sync-rig/ci.sh                     # what the pull request check runs (below)
```

### On pull requests

`.github/workflows/sync-rig.yml` runs `ci.sh` on pull requests that touch sync code: the
phone's sync and upload code (`services/powersync/`, `db/`, the sign-in and local-data
guards, where it connects), the routes it uploads to (`app/api/patient`, `anesthesia`,
`user`, mobile sign-in and the PowerSync token), the sync rules, the migrations (the
chart-access triggers), `up.sh` and the rig itself. `ci.sh` installs web, mobile and the rig
from the lockfile, builds a fresh stack inside the job, runs the fixed small set, and takes
the stack down. Known causes in `findings.json` stay green; anything new fails the job.
Expected time: 6 to 9 minutes (install 1-2, image and database 1-2, the web server's first
compiles 1-2, the set itself about 1-3). Failed runs' folders are kept as an artifact for
7 days (made-up data only). On Linux `ci.sh` lets Postgres listen on Docker's bridge
(`PS_PG_LISTEN`, `PS_PG_HBA_NET` of `up.sh`) so the container can reach it.

`run.sh` starts a stack of its own with `scripts/openemr-test/powersync/up.sh` and a web dev
server from this checkout, then runs `rig.ts`. Each scenario prints one line:

| Line starts with | Means |
|---|---|
| `ok` | every invariant held |
| `known` | it failed only in ways already written down (`findings.json`, or a case's `expect`) |
| `FAIL` | something new: the violations follow, marked `NEW`, and the run's folder is kept |

Exit code 0: no `FAIL` line. After the lines comes "By cause": failures grouped by what broke,
not by seed, and a summary file with the same in JSON.

The phones talk to the rig's own stack and nothing else. Before the first scenario the rig
starts one phone and checks the web and sync addresses the app would use; if either is not
the stack's (a release rule dropped it, a guess, a built-in address), it stops with
`The rig refuses to start: ...` and exit code 2. During a run, a request or sync stream to any
other address is refused, not passed through.

| Setting | Default | What |
|---|---|---|
| `RIG_STACK` | `1` | Stack number n: Postgres 5610+n, PowerSync 6610+n, web 3610+n, container `fl-syncrig-<n>`, database `syncrig_<n>` |
| `RIG_PG_PORT_BASE`, `RIG_SYNC_PORT_BASE`, `RIG_WEB_PORT_BASE`, `RIG_CONTAINER_PREFIX` | `5610`, `6610`, `3610`, `fl-syncrig-` | Other ports or container name, when the usual ones are taken |
| `RIG_STATE_DIR` | `${TMPDIR:-/tmp}/fl-sync-rig` | The stack's files and the runs' folders |
| `RIG_FRESH=1` | | Rebuild the stack's database first |
| `--keep always\|onFail\|never` | `onFail` | Keep a run's folder (journal, requests, phone logs and files) |
| `--steps`, `--phones`, `--without a,b` | by the seed | Shape of the generated scenarios |

Needs: bun, Docker, Postgres 15+ binaries, and on macOS Homebrew's `sqlite` (Apple's SQLite
cannot load extensions; `RIG_SQLITE_LIB` names another library). Local stacks only: the rig
creates accounts and writes rows, so never point it at a shared or deployed server.

A web server that answers 500 with "Could not load the sharp module": run
`pnpm install --frozen-lockfile --force` in this checkout and restart it.

## The decision of the spike: how close to a real phone

A headless phone is a Bun process that loads the phone app's own files and runs them
unchanged. React Native modules are replaced at the edges only.

| Runs as it is in the app | |
|---|---|
| `src/db/powerSyncSchema.ts` | the phone's schema |
| `src/services/powersync/PowerSyncService.ts` | open, connect, credentials, the upload connector, sign-out and clear paths |
| `uploadRoutes.ts`, `uploadOutcome.ts`, `uploadRefusals.ts`, `listItemUpload.ts`, `visitUpload.ts`, `anesthesiaUpload.ts` | every upload rule |
| `src/services/TokenStorage.ts`, `EncryptionKeyManager.ts`, `powersync/dbFiles.ts`, `src/config/index.ts` | tokens, server choice, database files |
| `src/services/LocalDataGuard.ts`, `sessionRights.ts`, `utils/sessionUser.ts`, `utils/sessionEnded.ts` | sign-in and sign-out questions, a session the server ended |
| `OfflineAccountSwitcherService.ts` | the account-type switch and its rows in `offline_queue` |
| `visitsLogic.ts`, `clinicalListsLogic.ts`, `utils/dashboardRow.ts`, `db/specialtySql.ts`, `@firstline/shared` | the builders of local writes |
| `@powersync/common` 2.5.1 (the version the app pins) | the sync client, with the same Rust core extension |

| Stand-in | In place of | What it costs |
|---|---|---|
| `@powersync/node` 1.4.1 (`src/phone/ps-shim.ts`) | `@powersync/react-native` with op-sqlite and SQLCipher | Not encrypted; `node:sqlite` instead of op-sqlite; the sync stream is undici's WebSocket, not React Native's. Retry delay 1 s instead of 5 s. |
| `src/phone/preload.ts` | `react-native` (Platform, Settings, Alert), MMKV, the Keychain, react-native-fs, device-info, NetInfo | Files in the phone's folder. `Alert.alert` is recorded and answered by the scenario. No real Keychain failures. |
| `__DEV__ = false` plus one allowance (`src/phone/preload.ts`) | a release build | The app's release rules run, including "encrypted connections only" (`utils/encryptedTransport.ts`). The one exception: plain `http://` and `ws://` to the rig's own stack on this machine (its web and sync host:port, loopback only). The app's file is loaded with `isPlainTransport` wrapped for that; the file itself is not changed. |
| `src/phone/main.ts` | `AuthContext`, the sign-in screen, the waiting room (React) | The same calls in the same order, written again. A change there needs the same change here. |
| `src/phone/writes.ts`, for notes, care team, creating a patient and link codes | the SQL inside `useNotes`, `useCareTeamActions`, `usePatientDraftViewModel`, and the request of `TelegramLinkCode` (online only) | Copies of those statements and that request; each names its source. |
| `src/phone/anesthesia.ts` | `services/anesthesiaCases.ts` and the case screen's rules | The app's own statement builders and `currentAuthor`, put together as the service does, with the scenario's ids. The beta switch as the phone sees it is not modelled: a write is offered whatever the switch says (a phone with an old profile, or offline), and the server's `feature_off` decides. |
| `src/phone/net.ts` | the radio | "Offline" is a refused request and a cut socket, not a slow or half-open link. |
| A Bearer session for web users | a browser's cookie session | Same routes, same session check; no page code runs. |

No React screen, hook or view model runs: what a screen shows or offers is not checked.

The one dependency is `@powersync/node` (with the `@powersync/common` it carries), as
devDependencies of this folder's `package.json`. The folder is a pnpm workspace package
(`firstline-sync-rig`, listed in `pnpm-workspace.yaml`), so the versions are in the repo's
`pnpm-lock.yaml`, where Dependabot and dependency updates see them. Nothing deployable
depends on it: the web image installs from `apps/web/package.json` alone, the site and docs
images install what `turbo prune` keeps for them (the rig is not among it), and
`.dockerignore` leaves `scripts/` out of the repository-root build context. Its version must follow the
app's `@powersync/common` (1.4.1 goes with 2.5.1); the rig refuses to start when the two
differ.

Not chosen: a phone modelled as SQLite tables fed by `/sync/stream`. It would need a second
copy of the client's bucket logic and would not exercise the app's connector at all.

## How a scenario is built

A scenario is data (`src/scenario.ts`): the accounts on the phones, the web users, and one
ordered list of steps. `generateScenario(seed)` makes it from the seed alone: no clock, no
server. Rows are named by symbols (`$p1`); the runner gives each a fresh id per run.

Accounts (all made in `src/accounts.ts`, nowhere else): an admin, a triage account, doctors A
and C (one specialty), doctor B (another), one account still waiting for approval, one that is
denied mid-run. Three to six of them are phones; the admin, triage and doctor B also act on
the web. They sign up through the web app's own routes with made-up names and generated
passwords that are kept in memory and never printed; the stack's seeded admin approves them.

When `firstline test-accounts` is on main, `makeAccounts` becomes one call of
`firstline test-accounts create --set sync-rig --label <tag> --out <file>` plus one more
clinician for the account that is denied mid-run, and `retireAccounts` becomes
`firstline test-accounts remove --label <tag>`. Nothing else in the rig makes an account.

Steps run one after the other. Before a phone's step the rig waits until that phone holds what
the server has (it stamps the account's own settings row and waits for the stamp), and after a
write it waits for the upload. That is what makes a seed give the same verdict twice.
`RIG_RACE=1` leaves both waits out: steps then race the stream and the uploads. That finds
other things and replays less well.

| Step | What happens |
|---|---|
| `write` | A local write on a phone (below). PowerSync queues it and the app uploads it. |
| `api` | A request through the web API, by a web user or from a phone's online-only screen |
| `net` | A phone loses or regains the web API, the sync stream, or both |
| `fault` | The next upload of a phone: the answer is lost after the server took it, or the phone gets 400, 401, 500 or 503. In a case, `"then": "offline"` on a lost answer also drops the phone's connection to the web API from that answer on, until a `net` step brings it back: what happens between is done while the server has the row and the phone does not know |
| `kill`, `restart` | The app dies with no goodbye and starts again from its files |
| `signOut`, `signIn` | With unsent rows the app asks; the scenario answers send, discard or cancel. Signing in as someone else is the account switch. |
| `queueForeign`, `switchType` | Rows of other features in the shared `offline_queue` (with `"held": true`, refused anesthesia changes in `anesthesia_unsent` instead); the account-type switch |
| `syncService` | `docker network disconnect` / `connect` of the PowerSync container |
| `webApi` | The web API unreachable for every phone while PowerSync still streams |
| `together` | One web user sends several requests at the same moment (cases only; the generator does not make it) |
| `settle` | Wait until every phone that can has an empty queue and an idle stream |

Local writes: create a patient with list entries, edit a chart, dashboard edits (status,
priority, notes), notes (create, edit, publish, delete), list entries (add, edit, remove),
vitals with their visit (add, remove), care team (join, leave, yield lead), Telegram link
code. API steps: patients, specialties (moves chart access), notes, list entries, care team,
24-hour looks, medication and prescription orders, staff messages, settings, and the admin's
approve, deny and "sign out phones".

Tables with an upload route and where they are covered:

| Table | Covered by |
|---|---|
| `patients`, `patient_list` | create, chart edit, dashboard edit (the list row when the chart is not held) |
| `notes` | create, edit, publish, delete |
| `patient_list_items` | add (also with a new patient), edit, remove |
| `patient_encounters`, `patient_observations` | vitals with a new visit, remove a reading, remove a visit |
| `patient_care_team` | join, leave, yield lead; two leads offline (the conflict path) |
| `telegram_link_codes` | **No longer written by phones.** Since PR #57 the app makes a link code online only (the server makes it): offline the `linkcode.create` step is skipped, online it asks the server as the screen does. A row a build before the F2 fix queued offline: case `link-code-queued-by-earlier-build`. |
| `users` | the account-type switch (through `offline_queue`, as the app does) |
| `surgical_cases`, `case_staff`, `case_events`, `case_doses`, `case_fluids`, `case_readings`, `case_checklist`, `case_controlled_drugs` | With `--anesthesia` (`src/phone/anesthesia.ts`, the app's own builders from `utils/anesthesia/rows.ts` and `charting.ts`): start a case with its staff, the six kinds of entry (some back-timed), a correction (`replaces`), a strike, sign record, take over charting, hand over. A write is offered as the app's screen offers it: doctors only, the case on the phone, not while someone else charts it here. |
| `anesthesia_assessments` | Written on the web by doctor B (`POST /api/anesthesia/assessments`): the phone has no form for it. Phones get it through sync. |

## Invariants (`src/invariants.ts`)

Checked when the scenario has settled, with everything reachable again.

| | Holds when |
|---|---|
| 1 old-equals-fresh | A phone that lived through the scenario holds, in every synced table, what a brand-new phone signed in as the same account holds |
| 2 nothing-vanished | Every local write is on the server (read from Postgres), or the person was told (a refusal in the sync sheet's list, a discard they chose), or it is still queued. An edit that was kept is not undone by the row's own create (a create sent again), and a note that was published stays published unless a later write made it a draft |
| 3 no-duplicates | Nobody is on a care team twice, no note was "created" twice, no row on the scenario's patients that no step made, no extra link codes, one "new patient" notice per patient |
| 4 access | A phone holds exactly the charts `sync_scope` / `patient_access` give its account, no child row of a chart it does not hold, and `GET /api/patient/{id}` agrees chart by chart |
| 5 shared-queue | Rows of other features are still in `offline_queue`, and held anesthesia changes in `anesthesia_unsent` |
| 6 parents-first | No request for a patient's rows before the patient was on the server; no orphans in Postgres |
| 7 no-server-errors | No 5xx answer, from any actor (answers the rig made itself are not counted) |
| 8 queue-drains | An online, signed-in phone does not keep unsent changes |
| 9 anesthesia | The record's own rules, read from Postgres for the scenario's cases: a signed case holds no entry typed after the signature that is not an addendum, and no staff row made after it; a case charted by another account or device than the one that started it has a `charting_taken_over` or `charting_handover` event |

For the anesthesia record, invariant 2 also counts a change the phone keeps in
`anesthesia_unsent` (shown on the case as "Not on the server") as told, and invariant 4 checks
the nine tables as rows of a chart.

Invariant 1 needs no second copy of the sync rules; invariant 4 asks the server and does not
work the chart rule out again.

## Drivers: what a later device package plugs in

`src/driver.ts` is the interface. `HeadlessPhone` (`src/headless.ts`) is the only driver today.
A simulator or Android driver runs the same scenarios and is judged by the same invariants.

| Driver call | A real device |
|---|---|
| `start`, `kill`, `signIn`, `signOut`, `refreshSession` | Launch, terminate, the sign-in form, the profile's sign-out, background and foreground |
| `write(op)` | Drive the screen for that write (or a debug hook that runs the same statement) |
| `api(op)` | The screen that does it online |
| `setNetwork` | Airplane mode, or stopping the local web server and cutting the sync container |
| `status`, `read`, `peekDisk` | Read the app's database file (it is SQLCipher there; `firstline-mobile-verify` has the recipe) |
| `fault` | **Not possible** without a proxy in front of the web app: a device cannot lose one answer on purpose |
| `queueForeign` | **Not possible** as a direct insert; type a staff message offline instead |
| `read().http` | **Not there**: use the web server's log for invariants 6 and 7 |

## Cases

`cases/*.json` are named scenarios kept from failures, shrunk by hand. A case with
`"expect": ["2 nothing-vanished"]` is a known finding: it counts as expected while it still
breaks that invariant and is reported when it stops ("fixed?"). `run.sh` with no arguments
runs every case plus three short seeds.

`cases/racy/` holds scenarios whose outcome depends on timing (two requests in the same
moment). They run only when named: `run.sh cases cases/racy/same-person-twice-on-team.json`.
A racy case that does not break this time prints `FAIL ... expected to break ... (fixed?)`;
run it again before believing that.

`cases/slow/` holds scenarios that take minutes (F8 waits about 2.5 minutes to show that the
queue does not drain). They also run only when named, so the fixed set stays short.

`findings.json` lists the causes already written down, as patterns over a violation's cause
line. Remove an entry when its bug is fixed: the seeds that hit it then fail as `NEW` until
they pass.

## Does the rig notice? Three on-purpose breaks

```
scripts/sync-rig/run.sh breaks                 # all three
scripts/sync-rig/run.sh breaks skip-table      # one
```

Each file in `breaks/` is a small scenario. It runs twice: as it is (it must pass) and with
the break switched on (the named invariant must catch it).

| Break | What is broken, and where | Caught by |
|---|---|---|
| `drop-refusal` | The phone process replaces the app's `uploadRefusalStore.record` with nothing, so a refused upload is dropped without a word (`RIG_BREAK` in `src/phone/main.ts`) | 2 nothing-vanished |
| `skip-table` | The phone process marks `notes` in the app's `UPLOAD_ROUTES` as not uploaded, so a note is skipped | 2 nothing-vanished |
| `widen-bucket` | The stack's own copy of the sync rules (`<state>/stack<n>/psconf/sync-rules.yaml`) gets a bucket that sends every note to every phone; the sync container restarts, and the checkout's rules are put back afterwards | 4 access |

The switches change objects in the rig's phone process and a file in the stack's state folder.
No file of the app or of `apps/powersync-server` changes. What a run printed is in
`docs/testing/sync-rig.md`.

## Layout

```
run.sh            stack + web server + rig, one command
ci.sh             the pull request check: install, fresh stack, fixed set, stack down
rig.ts            command line
src/scenario.ts   scenario format and the seeded generator
src/runner.ts     plays a scenario
src/invariants.ts the checks
src/accounts.ts   ALL account making (one file to switch to the CLI's test accounts)
src/apiOps.ts     the requests behind API steps
src/server.ts     a web user
src/stack.ts      ports, the database, the sync container's network
src/driver.ts     the phone interface;  src/headless.ts  the headless driver
src/phone/        the headless phone process (preload, shim, network, writes, main)
cases/            named regression scenarios
breaks/           the on-purpose breaks
findings.json     causes already written down
```
