# Demo: an account of one's own (and, later, patients of one's own)

Companion to [the demo plan](./demo-mode-plan.md), [the contract](./demo-mode-contract.md) and
[the testing checklist](./demo-mode-testing.md). Kyle's ask: each demo visitor gets their own pseudo
account and their own experience, instead of two shared seeded accounts that every visitor changes
for everyone until the nightly reset.

Status (21 Dec 2026, branch `feat/demo-per-visitor`): **step A built** (an account per visitor),
**step B measured in a throwaway spike, not built** (patients per visitor). Findings and the
recommendation for B are at the end.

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
- Links into the shared data: the template's care-team places (never as the lead, so no patient
  gets a second lead surgeon) with the patient row's copy of its care team rebuilt, and the
  template's notifications with their read state.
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

Sync is unchanged: demo phones still receive other visitors' copies in `users` (and admin phones
their `admins`, `user_settings` and requests rows); the phone leaves them out when showing lists.
Leaving them out of the sync itself means changing shared buckets, which every install would
download again; that belongs in step B's demo-only rules file.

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

> Your demo account is yours alone and is cleared after a day without use. The patients are shared
> with other visitors and reset every night.

Older servers send no `entryNote`; the clients then show nothing.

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

## What is left

- Not seen on the live demo: it runs `main`, so nothing of step A is there until this branch is
  merged and deployed (migration 0086 applies on deploy).
- The phone's entry note and "Leave the demo" against a server with step A: see the testing
  checklist for what was checked where.
- Demo phones still receive other visitors' account rows through sync (hidden in the app).
- Statistics (doctor specialty counts) and the call log still count every visitor's copy.
- Step B, if Kyle says go.
