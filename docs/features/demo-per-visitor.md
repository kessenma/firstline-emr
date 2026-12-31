# Demo: an account and patients of one's own

Companion to [the demo plan](./demo-mode-plan.md), [the contract](./demo-mode-contract.md) and
[the testing checklist](./demo-mode-testing.md). Kyle's ask: each demo visitor gets their own pseudo
account and their own experience, instead of two shared seeded accounts that every visitor changes
for everyone until the nightly reset.

Status (22 Dec 2026): **step A built** (an account per visitor, `feat/demo-per-visitor`, migration
0086) and **step B built** (a copy of the patients per visitor, `feat/demo-own-patients`,
migration 0090). The spike that preceded B and how B was built are at the end.

## Decisions (Kyle, 21 Dec 2026)

| | Decision |
| --- | --- |
| How far | A first (own account, shared patients), then B (own copy of the patients) if a spike says it fits the demo server. |
| Who is a visitor | A random id decides: an httpOnly cookie on the web, kept on the phone. The address is used only for limits and stored as a hash with a key that changes every day, never as the address. |
| How long a copy lasts | Deleted by the 03:00 UTC job once it has gone 24 hours without use. The demo entry says so in one short sentence. |
| Limits, Leave | 10 new copies per address per hour, 300 copies in use in total ("The demo is busy"). "Leave the demo" lets the copy go. |
| Requests and approvals | Account type and specialty requests and their approvals act on the visitor's own account. |

## How it was (before step A)

- Both clients enter through `enterDemo` (`apps/web/lib/demo/session.ts`): the role (`admin` or
  `doctor`) mapped to one seeded account (amira, sara), the same for every visitor.
- The reset (`lib/demo/reset.ts`) empties every visitor-writable table, users included, and seeds
  again with the same ids. It runs nightly at 03:00 UTC and on entry after 30 quiet minutes.
- Sync rules are one file shared by every Firstline install; nearly every bucket is one shared
  bucket per server.
- There is no organization or tenant concept (one organization row per server).

## Options looked at

| | A visitor gets | Cost | Verdict |
| --- | --- | --- | --- |
| A | Own account (a copy of amira or sara); patients shared | One small migration, copy on entry, lists leave other visitors out, limits. | Built (step A). |
| B | Own account and own copy of the made-up patients | A `demo_space` column on the visitor-writable tables, every web read scoped (or row-level security), a demo-only sync rules file, cleanup per space. | Spiked, see below. |
| C | Own organization / database | A database or sync service per visitor (~375 MiB each at start) on a 3.7 GiB box. | Rejected. |
| D | Shared data plus per-visitor overlay tables merged on read | Every web read and every phone query merges. | Rejected. |

## Step A: what was built

### Entering

- `POST /api/demo/session` takes `{ role?, visitor? }`; the web's NextAuth "demo" provider reads the
  id from the `fl_demo_visitor` cookie, which `proxy.ts` sets (httpOnly, SameSite=Lax, Secure on
  https, 30 days) on the demo's sign-in page when the browser has none.
- With an id that already has a copy for that role (`demo_visitors.key_hash` = SHA-256 of the id),
  the visitor gets that copy back and its "last used" moves forward. Without one (or an older phone
  that sends nothing), a new copy is made within the limits and the answer carries `visitor`, the
  id to keep. One id can hold one copy per role (an admin and a doctor).
- The role still only picks which seeded account is copied; the id only finds the visitor's own
  copy. No user id, e-mail or account type is read from the request.

### The copy (`apps/web/lib/demo/visitors.ts`)

- A `users` row copied from the template (same names, account type, specialties, approval), with its
  own id, an e-mail at `visitor.demo.firstline.local` (never a real address) and
  `users.demo_visitor_id`. Its `user_settings`, and for the admin its `admins` row.
- Links into the seeded data: the template's care-team places (in step A never as the lead; from
  step B on the places are in the visitor's own copy of the patients, lead included) with the
  patient row's copy of its care team rebuilt, and the
  template's notifications with their read state.
- A notification about a patient goes only to accounts of that patient's space
  (`lib/demo/notificationSpace.ts`), and a copy takes from its template only those about a patient
  its own space holds: an entry never fails over a notification.
- Sample notices (`lib/demo/sampleNotices.ts`, notification-taps plan D10): one of each kind the
  copy's role gets, written to that copy alone, about its own patient copies, the seeded mission
  and a staff chat of its own with the seeded Omar. Given on entry and after every reset, and again
  when the role changes. The seeded accounts visitors copy hold no seeded notices.
- Made inside one transaction under an advisory lock, so the limits hold when many enter at once.

### Limits and what is stored

- 10 new copies per address per hour (`429` "Too many new demo visitors from this network. Try again
  in an hour.") and 300 copies in use in total (`503` "The demo is busy. Try again in a few
  minutes."). The in-memory limit of 20 entries a minute per address stays.
- `demo_visitors` holds: the SHA-256 of the visitor id, the role, `HMAC-SHA256(day key, address)` cut
  to 16 bytes, created / last used / left times. The day key (`demo_state.ip_key`) is replaced at the
  first use after 03:00 UTC and by the nightly call, so a hash can't be linked across days. The id
  and the address are never stored (the database test scans every text column for the address).
- `demo_visitors` and `users.demo_visitor_id` are in no backup list and not in the sync rules.

### Use, reset and cleanup

- Signed-in requests move a copy's "last used" forward at most every 10 minutes per account and
  process (`noteDemoActivity`).
- The reset keeps the accounts (users, admins, user_settings, demo_visitors rows) of copies used in
  the last 24 hours, empties everything else as before, seeds again, and links the kept copies to
  the new seed. So a visitor's account type, profile and settings survive the nightly reset; the
  patients don't.
- A copy that is left or unused for 24 hours is a new reset reason ("visitors"): the nightly call
  runs the reset and the copy goes with it. The reset answer reports `visitorsKept`.

### Leave

- Phone: "Leave the demo" calls `POST /api/demo/leave { visitor }` (at most 5 s, works offline by
  skipping it), forgets the id, then signs out and clears local data as before. The server stops
  finding the copies of that id, ends their sessions (token versions raised) and deletes them at
  the next cleanup. The next entry starts with a new copy.
- Web: there is no "Leave the demo" on the web; signing out keeps the copy, and the same browser
  gets it back within the 24 hours.

### Lists

Each visitor sees the seeded clinic and their own accounts, never the copies other visitors use:
web user lists (admin existing users and search, staff directory and search, admins and their
search, mission members), the admin's request queues (profile and mission requests: own and seeded
only), a patient's care team on both clients, the phone's staff directory and admin user list, the
admin's notification list, and the Chart Access Record (page, CSV and person filter) with its list
of running 24-hour looks. The seeded account a visitor's own was copied from is left out of
those lists too (the visitor is that person here, so the name would show twice). Anyone who isn't a
visitor (the reviewer account; every organization's server) sees no difference.

Sync in step A was unchanged (phones received other visitors' accounts and hid them). Step B
leaves them out of the sync itself: see "Sync" under step B.

### Actions by id

A route that acts on one person, request, care-team place or look by its id answers 404, as for a
missing record, when the id belongs to another visitor's own account
(`lib/demo/visitorTargets.ts`): user read and edit, approve, re-approve, deny, mission members,
mission request review, profile update request review and delete, profile logs, call history,
licences, unread counts, care-team changes and ending a 24-hour look. A request naming several
people is refused whole when one of them is another visitor's. Seeded staff, the templates
included, stay reachable as before (the demo policy still decides what may change them), and an
account that isn't a visitor (the reviewer) reaches no copy. `lib/demo/visitorLists.test.ts` keeps
each of these routes on the rule. Off a demo the checks answer at once without a query.

### The note on the entry

The profile's `demo` field gains `entryNote` (contract section 1), shown on the web entry card, the
phone's demo sign-in panel and the "Try the demo" confirm card:

> Your demo is yours alone and is cleared after a day without use.

(Step A said the patients were shared and reset every night; step B made that untrue.)

Older servers send no `entryNote`; the clients then show nothing.

Dropped on 23 Dec 2026: the banner's notice now says the same ("Made-up patients. Yours alone,
cleared after a day without use.") and the entry shows it already, so the server no longer sends
`entryNote` and the clients no longer show a second line.

### Checked

- Unit tests: visitor id, hashes, demo day, limits, cookie (web); list rule and the seed's template
  e-mails; entry note on the card; shared helpers; phone id store, entry, leave, care team filter,
  confirm card and sign-in panel note.
- `lib/demo/visitors.db.test.ts` against a scratch Postgres (`DEMO_VISITORS_TEST_DATABASE_URL`):
  copy, find again, doctor copy with care-team places, no address in any column, the 11th copy
  refused, busy at 300, reset keeps and relinks, lists, use noted, cleanup after 24 h, leave,
  actions by id (accounts, requests, looks), the chart access record and looks.
- A local demo (`DEMO_MODE=true` dev server, scratch Postgres bootstrapped by the reset): the
  card's note and cookie, entering twice in one browser gives the same account, a new cookie a new
  one, the admin user list shows only the seeded staff and the visitor.

## Step B: the spike (throwaway, on a scratch copy)

Run on 21 Dec 2026 on a local Postgres 17 with a local PowerSync 1.31.1 container
(`scripts/openemr-test/powersync/up.sh`), never against the demo server. Spike code lived in a
scratch folder and was deleted; nothing of it is in the repo.

What was done: `demo_space uuid` added to users, patients, notes, list items, visits, readings and
care-team rows; a SQL function copied the seeded chart rows into a space (ids remapped, record
number from the sequence, Telegram chat id cleared); one visitor account per space; a sync bucket
keyed by the user's space (`SELECT demo_space AS space FROM users WHERE id = request.user_id()`,
data `WHERE demo_space = bucket.space`); 100 spaces; tokens minted locally to read `/sync/stream`.

| Question | Result |
| --- | --- |
| Rows per space | 85 for the chart tables copied (16 patients, 6 notes, 29 list items, 4 visits, 17 readings, 13 care-team rows); the whole seed is about 140. |
| Copy time per space | 33-50 ms in SQL for 85 rows. The real seed hashes a password per staff account (bcrypt): copies must reuse one hash to stay well under a second. |
| Postgres size | +4 MB for 100 spaces (15 → 19 MB). |
| PowerSync storage | 12 → 48 MB for 100 spaces while the shared buckets were not filtered (every space's rows also sat in `reference_data` and `clinical_lists`). Each rules change keeps the old copy until cleanup (95 MB after a few changes). |
| PowerSync memory | 309 MiB with the seed only. 100 spaces with filtered buckets: 335 MiB idle, 342 MiB while 99 visitors made their first sync at once. Unfiltered shared buckets: up to 480 MiB with 20 first syncs at once. |
| First download | Unfiltered shared buckets: 8.7 MB per phone (every space's patients and notes). With the space bucket instead of `reference_data` and `clinical_lists`: 320 KB, of which 306 rows of `staff_directory` (other visitors' accounts, also to be filtered) and 85 rows of the space. |
| A user without a space (NULL) | Gets the bucket `space_data[null]` with **no rows**: rows whose space is NULL are not put in any bucket. On an organization's server a space-keyed bucket would therefore sync nothing. |
| Mapping NULL to a value | `ifnull(demo_space, 'none') = bucket.space` in a data query is refused ("Parameter match expression is not allowed here"), and the error stops the whole sync service. What works: two parameter queries (`... AND demo_space IS NOT NULL` → the space; `... AND demo_space IS NULL` → `'none'`) and a stored generated column (`coalesce(demo_space::text, 'none')`) in the data query. |
| Row-level security | With a policy `demo_space IS NOT DISTINCT FROM current_setting('app.demo_space')` and an app role that is not a superuser: without the setting only rows without a space are visible (fails closed for visitor data); `SET LOCAL` inside a transaction shows exactly that space; the next transaction on the same connection is back to no setting. A superuser ignores the policy entirely. |
| Replication and RLS | PowerSync's replication role is not a superuser: with RLS on and no `BYPASSRLS`, its first copy took 16 of 1,632 patients and the visitor's space bucket came out with 69 rows instead of 85, without an error. With `BYPASSRLS` on that role: 1,632 copied, 85 rows. |
| Changing the rules | Any change re-copies every table, and the new version waits for the next database write before its first checkpoint (phones get nothing until then). |

### Recommendation: go for B, with conditions

The demo server has room: 100 visitors' copies cost a few MB in Postgres and about 30 MiB of
PowerSync memory once the shared buckets are filtered by space. Seeding a copy takes tens of
milliseconds if the password hash is reused. So B fits the 3.7 GiB box.

It is worth doing only with these conditions, each of which the spike showed is needed:

1. **A demo-only sync rules file**, generated from the shared one with the space filter on every
   bucket that carries visitor-writable rows (`reference_data`, `clinical_lists`, `global`,
   `staff_directory`, `medication_orders`, `chart_media`, `anesthesia_record`), plus a test that
   the two differ only by that filter. A space-keyed bucket in the shared file would sync nothing on
   every organization's server (NULL), and the working NULL workaround needs a generated column on
   every such table of every install.
2. **Row-level security only with the right roles**: the app connects to the demo database as a
   role that is not a superuser, and PowerSync's replication role has `BYPASSRLS`. A check after
   each deploy compares the rows PowerSync copied with the table counts. Without the second, phones
   silently miss rows; without the first, RLS does nothing.
3. **Every web read scoped** (RLS above, or explicit filters in the 64 files that read patients or
   notes) and the 03:00 job deleting spaces unused for a day, then compacting PowerSync storage.
4. A copy's seed reuses one password hash.

If the effort isn't worth it now, step A stands on its own: the account, profile, settings,
requests and approvals are the visitor's; patients, notes and intake messages stay shared and are
reset every night, and the entry note says so.

## Step B: what was built

Kyle said go (EA36). The production check came first: one web container serves both
`app.firstline.care` and `demo.firstline.care` with `DEMO_MODE=true`, on one Postgres database and
one PowerSync service (`sync.firstline.care`). A demo-only rules file was therefore not possible
(condition 1 of the spike), and neither was row-level security without changing the roles of
that shared database (condition 2). B is built with explicit filters and one rules file instead,
arranged so that a server that isn't a demo behaves exactly as before.

### The space (`apps/web/lib/demo/spaces.ts`, migration 0090)

- `demo_space uuid` (NULL by default) on the accounts (`users`, `admins`, `user_settings`) and on
  every table a chart is made of: patients, notes and their edits, list items, visits and
  readings, orders and prescriptions, media, calls, care team and its conflicts, the anesthesia
  record's tables, Telegram threads, their messages, participants and follow-ups
  (`SPACE_TABLES`). Every row of an organization's server, and every seeded row of the demo,
  has NULL.
- Database triggers (`db/migrations/demo_spaces.sql`) fill it on insert: a patient takes its
  creator's space and keeps it for good; a chart row takes its patient's; a Telegram row its
  thread's; an admin or settings row its account's. No code path can forget it, and no request
  can choose it.
- A visitor's first account (admin or doctor) makes the space: a copy of every seeded patient and
  chart row, with ids derived from the space and the original id (`demo_copy_id`, the same in SQL
  and TypeScript), new record numbers, no Telegram chat ids, and the template account's places
  (care team, case staff, authorship) given to the visitor's account. The visitor's second account
  joins the same space and takes over its template's places. About 50 ms per visitor; 300
  visitors: 41 MB of database, slowest entry 132 ms.
- The reset keeps the spaces of visitors in use, edits included (set aside, seed, put back), and
  drops the others with their accounts. With 300 spaces it took 2.0 s. A copy and the reset
  hold the chart rule's triggers for their transaction and work out who holds what once at the
  end (`firstline.chart_access_deferred`, `chart_access_refresh`).
- An account made before step B gets its space at its next entry (or the next reset).

### Who sees what

- **The chart rule** (`lib/patient/chartAccess.ts`, `chart_sync_scope.sql`): a chart in another
  space answers as missing (404), on the web and in `patient_access`. A visitor's accounts have
  sync scope `chart`: their admin holds every chart of their space (reason `space`), their doctor
  the charts the rule opens for sara's copy (care team, specialty, case), within the space.
  Accounts without a space (the reviewer, the seeded staff, everyone on an organization's server)
  hold what they held before and nothing of any space.
- **Web lists** (`lib/demo/spaceFilter.ts`): patient lists and searches, archived and unassigned
  lists, the admin's patient search, delete, order and conflict lists, follow-ups, unread counts,
  statistics and the image owner lookup add `demo_space = <the visitor's>` or, for everyone
  else, `demo_space IS NULL` (every row on an organization's server).
- **Data exchange**: a chart bundle by id keeps to the account's space; the server-wide patient
  lookup (for new jobs, which a demo never starts) is blocked on a demo.

### Sync

One rules file serves every install (`apps/powersync-server/config/sync-rules.yaml`):

- The shared buckets send rows without a space only (`AND demo_space IS NULL` in their data
  queries). On an organization's server that is every row: the buckets hold what they held, as
  the before/after stream comparison below shows.
- `global` and `org_reference` leave visitors' own accounts out (they carry the seeded clinic's
  patients). The other per-user buckets (`user_data`, `user_care_team`, messages, `chart`) need no
  change: they are keyed by the account or by `patient_access`, which keeps to the space.
- Four demo buckets, each with `demo_space IS NOT NULL` in its parameter query, so they never
  exist where no account has a space: `demo_space` (the space's patient list and its two
  accounts), `demo_space_admin` (care teams and conflicts, settings and admin rows, Telegram of
  the space, for its admin), `demo_admin` (the seeded clinic's people and admin lists without its
  patients) and `demo_org` (missions and the anesthesia lists). Their column lists match the
  shared buckets' (tests), since PowerSync keeps one copy of a row sent by several buckets.
- No row-level security, so the replication role needs nothing new.

The rules change makes every phone download its buckets once (as any rules change does), and
PowerSync must be redeployed with the new file after the web deploy.

### Checked

- `lib/demo/spaces.db.test.ts` (scratch Postgres, `DEMO_SPACES_TEST_DATABASE_URL`): a full copy
  per visitor, chart rows pointing at the space's own patients, `patient_access` per account
  (admin: the whole space; doctor: sara's charts copied; reviewer and sara unchanged; no account
  holds another space's chart), two visitors share nothing, by-id 404s, lists, new patients and
  notes land in the creator's space, a reset keeps a used space with its edits and drops a left
  one, an account from before step B gets a space.
- `lib/demo/spaceSyncRules.test.ts`: every shared bucket filters spaced tables, the demo buckets
  need a space, the same columns as the shared buckets.
- Organization servers: on a local PowerSync stack, the stream of each of the 10 seeded accounts
  under main's rules and database and under this branch's (fresh install) held the same rows
  (same tables and ids per account; only fields relative to the seeding time differed).
- A local demo on that stack: two visitors (admin and doctor each) and the reviewer, over the API
  and the sync stream: each visitor saw only their own 16 copies, the reviewer only the 16
  seeded patients, nobody another visitor's account.

## Surgical missions or telehealth (31 Dec 2026, telehealth demo)

Decided ORG24/ORG25 (org-modules D14: the demo server stays Both; a visitor's choice narrows only
their own screens). Kept small: the demo will be redesigned later.

- **Asked**: a server that offers `demo.setups` asks "Surgical missions or telehealth?" first in
  the entry wizard (and as one more line on the fast path); the answer goes with the demo
  sign-in as `setup` (`lib/demo/entryChoice.ts`). Absent, the visitor keeps their earlier answer.
- **Stored**: `demo_visitors.setup` (migration 0115), on every visitor row of the space
  (`lib/demo/visitorSetup.ts`). Read by space, cached 5 s. Off a demo, or without a space, nothing
  is read.
- **Narrowed for that visitor only** (pure rules: `packages/shared/src/demo/setup.ts`, following
  the Telehealth preset): the profile their pages and phone read (`/api/org/profile` with their
  session, the root layout) drops surgery and what needs it from `modules`, marks medicine and
  mental health in use and orthopedics not in `specialtyFields`, gives the preset's word for
  "mission" as `missionWord` (Program: the admin dashboard's category, its menu and the mission
  sections read Programs; so do the empty patient dashboard and Profile's My Programs, on the web
  and the phone, from `missionPhrases` in `@firstline/shared/org`), and says `demo.setup`. The
  entry wizard's Clinician line leaves out
  the anesthesia record for a telehealth answer, and its specialty list offers the Medicine names
  instead of the orthopedic ones (`forSetup` on the kind, `kindForSetup` in
  `@firstline/shared/demo`). The seeded patients are a surgical mission, so
  a telehealth visitor's patient lists (the dashboard, the list routes, patient search) leave out
  the space's copies of them (`lib/demo/setupPatients.ts`); the copies stay, and switching back to
  surgical shows them as they were left. Their own patients and the sample intake's stay listed;
  a chart opened by its address still opens. Which answer does this is shared
  (`@firstline/shared/demo`, `setupPatients.ts`). The phone's lists come from sync, which holds
  the copies: the profile the visitor's own session reads names them in `demo.leftOutPatients`,
  and the phone's dashboard, cards and patient search leave them out in their SQL
  (`utils/setupListFilter.ts`); a chart opened by id still opens there too. The seed's two
  missions are surgical too (Amman Orthopedic Mission, the Irbid follow-up clinic): the same
  answer leaves them out of that visitor's mission lists (`lib/demo/setupMissions.ts`: GET
  `/api/missions`, the admin's list, their own join requests and the profile's mission ids; the
  phone's `useMissions` from `demo.leftOutMissions`). Missions have no space, so nothing is
  copied or removed; a mission a visitor makes stays listed. The
  server-side checks follow for their requests: `moduleOffRefusal`/`isModuleEnabled` with the
  session, `patientStatusSet`/`statusForCreate` with the session or the patient (telehealth set:
  a new patient gets New), the patient specialty check (Medicine names accepted), and MedGemma's
  list and wording per patient space. The server's switches never change; a visitor without an
  answer or with surgical missions sees today's demo.
- **Changed later**: the banner says "Showing telehealth." with "Switch to surgical missions" (or
  the other way round): `POST /api/demo/setup` (`lib/demo/ownSetup.ts`, policy `ownSetup`),
  account from the session only. A switch moves the visitor's own patient copies into the chosen
  status set (`SETUP_STATUS_MOVES`) so their list reads in it.
- **The phone** (the telehealth demo phone branch) reads the same narrowed profile: on a demo only, its
  profile request carries the visitor's Bearer token (`orgProfileFetchHeaders`), and the signed-in
  frame reads it again once (`DemoFrame`). Its entry wizard asks the question first when the
  profile has `demo.setups` (`utils/demoWizard.ts`, held equal to the web's words and choices by
  `demoWizard.sameAsWeb.test.ts`; the phone asks two questions without it, three with it) and
  sends `setup`. The banner's second line says what the visitor sees with the switch
  (`services/demoSetup.ts`: the same route, then the profile again; the moved patients arrive by
  sync).

## Add demo patients (31 Dec 2026; replaced "Send sample Arabic intake")

Kyle's DP1-DP5. The patient list of a visitor's own session (web and phone, surgical and
telehealth) has **Add demo patients** with a language choice (Arabic, English, Mix) where the
sample-intake strip was. Contract: [demo-mode-contract.md](demo-mode-contract.md), section 9.

- The pool: 200 made-up cases in `apps/web/lib/demo/pool/` (100 telehealth forms of a Gaza
  telehealth NGO's shape, 100 surgical-mission screenings), each written in Arabic and English,
  copied into `demo_patient_pool` (migration 0116) by `lib/demo/poolTable.ts` at each reset and
  at the first add after a file's `version` changed. The reset keeps the pool.
- `GET`/`POST /api/demo/patients/add` (`lib/demo/addPatients.ts`, policy `addPatients`): the
  account from the session; the reviewer and seeded staff get the demo's 403, off a demo 404.
  5 cases at random a tap: telehealth cases for a telehealth visitor, surgical ones otherwise,
  in the chosen language or, for Mix, the pool's languages in turn. `demo_pool_draws` keeps
  which case each space took: no repeats until the pool is used up (409 "You have added all 100
  demo patients"). The reset keeps the draws of spaces still in use.
- The patients arrive as a Telegram intake brings one in (`createPatient`, the visitor's status
  set, the form's fields, medicines, allergies and chronic diseases as list rows by the patient,
  the active intake mission, a triage notification to the space's own accounts; chat id
  `demo-sample-`). Telehealth patients get no gender (the intake form doesn't ask it); surgical
  screenings get gender, diagnosis, ICD-10, planned operation, walking aid and past operations.
  Answers the form has no column for (HbA1c, blood pressure, severity, consent) stay in the pool.
- Then `requestRunNowFor(ids)`: MedGemma reads them at once, surgical ones too (DP4). The
  suggestion shows when the Specialty cell opens (telehealth: after a priority; surgical: after
  a status and a priority); the answer's line says which.
- The test labels (expected specialty, look first, reason) stay in `demo_patient_pool.labels`:
  no route answers them and no patient row gets them; neither table is synced or backed up.
- The old `POST /api/demo/sample-intake` stays for phone builds released with the old strip: 5
  Arabic patients from the pool, in the old answer shape.
- Words and answer readers for both clients: `packages/shared/src/demo/addPatients.ts`. Web:
  `components/demo/AddDemoPatients.tsx`; phone: `components/demo/AddDemoPatients.tsx`,
  `services/demoPatients.ts`, `utils/demoPatientsPlace.ts` (above the empty state when the list
  is empty, the list's header otherwise). Both read the list and MedGemma's marks again at once
  and every 15 s for four minutes after an add.

## Telehealth clinicians (31 Dec 2026, telehealth demo)

The seeded clinic's doctors are all orthopedic, so a telehealth visitor's **Use** on a Medicine
suggestion opened "No Clinicians Available" and nobody was told. Now a telehealth visitor's space
has clinicians of its own (`lib/demo/telehealthClinicians.ts`), made-up and approved, one per
specialty:

| Name | Specialty |
| --- | --- |
| Rania Awad | Family medicine |
| Khaled Mansi | Internal medicine |
| Samir Odeh | Cardiology |
| Dalia Shaheen | Endocrinology and diabetes |
| Yara Abed | Pediatrics |
| Hiba Jaber | Psychotherapy |
| Tariq Barakat | Psychiatry |

- **Made** when the visitor answers or switches to telehealth (`writeVisitorSetup`), and before
  the sample intake if missing. Ids come from the space and the name's key (`demo_copy_id`), so
  making them again changes nothing. Switching back to surgical leaves them: they hold no
  orthopedic specialty, so the surgical screens never show them.
- **Like the visitor's patients, not like the seeded staff**: they are users of the visitor's
  space with no `demo_visitor_id`. The seed is unchanged, so the seeded clinic, the reviewer and a
  surgical visitor see what they saw before.
- **Who sees them**: the visitor only. Lists and lookups leave out every account of another
  space (`otherVisitorsCopies` in `lib/demo/visitorLists.ts`, so `notAnotherVisitor` and
  `demoAccountFilter` too); by id they answer as missing to anyone else; the shared sync buckets
  send accounts without a space only.
- **Told**: they serve Palestine - Gaza (the sample intake's country) and Jordan (the seeded
  patients'), and a notification about a patient reaches accounts of its space only
  (`lib/demo/notificationSpace.ts`), so a Cardiology pick for the chest-pain patient tells Samir
  Odeh of that space. Which specialties have a clinician (`/api/doctors/available-specialties`)
  and who is told (`/api/user-settings/get-by-specialty`) now count the seeded clinic and the
  visitor's own accounts on a demo (`demoAccountFilter`), not every visitor's.
- **The No Clinicians modal** offers only names the patient may take (the visitor's specialty
  list), so a surgical visitor never sees a Medicine name there and a telehealth visitor never
  an orthopedic one.
- **Reset**: kept with the space while the visitor uses the demo (`visitorAwareDeletes` keeps
  the other accounts of live spaces), gone with it after.
- Phones receive them through the `demo_space` bucket like the visitor's own accounts.

## What is left

- Statistics (doctor specialty counts) and the admin call log count the seeded clinic and the
  visitor's own accounts only, like the lists of people (since 22 Dec 2026).
- Pages that read whole tables for the admin (backups, data exchange job lists) show the seeded
  clinic and are blocked or read-only on a demo as before; they don't know about spaces.
- PowerSync storage grows with spaces and keeps old copies until compacted; the spike measured
  about 0.3 MB per space. Compaction runs nightly at 03:20 UTC, after the reset
  (`apps/powersync-server/compact.sh`, docs/features/demo-mode-sync-steps.md).
