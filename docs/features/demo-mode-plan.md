# Demo: plan

Status: the web demo is live at `demo.firstline.care` with sync at `sync.firstline.care` (Phases 0,
1, 2 and the web half of 3B, on `main`, 15 Dec 2026). The phone code (Phases 3 and 3B) is merged
but has not run on a simulator or a phone, and no phone build is out (see Tracking). Kyle answered
Q1-Q12 on 14 and 15 Dec 2026 (see Decisions). Q13-Q16 each have a default (Open questions).

## Goal

Anyone can open the web app or the phone app, tap **Try the demo**, and look around as an admin
on a server full of made-up patients. No account, no address to type, no setup. It serves App
Store reviewers and clinicians who want to see what Firstline does.

## Why this is needed

- The phone app's first screen asks for an organization's address, then a sign-in
  (`apps/mobile/src/screens/ServerChoiceScreen.tsx`). A reviewer or a curious clinician has
  neither.
- Apple asks for it. App Review Guidelines 2.1(a), read 14 Dec 2026: "include demo account info
  (and turn on your back-end service!) if your app includes a login. If you are unable to provide
  a demo account due to legal or security obligations, you may include a built-in demo mode in
  lieu of a demo account with prior approval by Apple. Ensure the demo mode exhibits your app's
  full features and functionality."
- Our own publishing page already says to give reviewers "an account on a test server with fake
  patients" (`apps/docs/content/docs/publishing/store-review.mdx`). The test server exists (F1),
  but there is no way in without credentials, and nothing stops a visitor from breaking it.
- The demo data exists (`apps/web/scripts/seed-demo.ts`), but only as a script for a local
  database.

## Options looked at

The question was whether this can work without an extra server.

| | Option | Web | Phone | Cost | Verdict |
| --- | --- | --- | --- | --- | --- |
| A | **Demo on the server we already run.** `app.firstline.care` is already a test server holding only seeded demo data (F1). Make it safe, self-resetting and one tap to enter. | Yes | Yes, once sync runs there (F3) | Small. No new machine, no new vendor. | **Recommended** |
| B | **Demo inside the phone app, no server.** Bundle the seed as a local database (clinical screens read local SQLite already, F6) and answer API calls from fixtures in the app. | No | Yes | Large and ongoing: the app has 183 direct `fetch(` calls in 76 files (F7), every endpoint needs a fake, and fakes drift from the real server silently. | Later, only if A proves fragile. Apple also wants prior approval for a demo mode in place of an account, and "full features". |
| C | **Web demo with no server.** | No | n/a | The web app is 302 API routes, server-rendered pages and Postgres (F8). A browser-only build is a port, not a feature. | Rejected. "No server" for web already exists as "run it on your computer" in the docs. |
| D | **A private sandbox per visitor.** | Yes | Yes | One database and one sync stream per visitor on a 3.7 GiB box. | Rejected for now. A shared sandbox with resets is enough. |

So: the web demo needs a server either way, and we already run one. Option A adds no third party.

## Outcome we want

- `demo.firstline.care` shows the usual sign-in page with an **Enter the demo** card. One
  click and you are the demo admin.
- The phone app's first screen has a small **Try the demo** link. One tap, one confirmation, and
  you are the demo admin with patients synced.
- A thin banner everywhere: "Demo. Made-up patients. Resets every night. Don't enter real data."
  (Since each visitor has their own copy: "Made-up patients. Yours alone, cleared after a day
  without use.")
- An admin can open every section. Sections that could harm the server or reach the outside world
  say "Not available in the demo" instead of working.
- The data goes back to the seed every night, and sooner when nobody is using it.
- Nothing leaves the demo server: no email, no Telegram, no push, no calls.
- A visitor can try taking a photo or recording a voice note. It stays on their device and is
  never uploaded (D10).
- Visitors can't use the demo to pass content to each other (D11).
- A real organization's server is unaffected, and can't be turned into a demo by mistake.

## Non-goals

- No demo mode on an organization's own server. Demo is one switch for one dedicated server.
- No offline, in-app demo (option B) in this plan.
- No per-visitor data. Visitors share one dataset between resets.
- No video calls, server-side translation or push in the demo (those services aren't deployed,
  F3, and the server stays the size it is). Translation on the phone itself may work (F18).
- No file uploads from visitors, on any screen.
- `app.firstline.care` doesn't stay. It answers only until the next phone build is out (D12).
- No analytics on demo visitors beyond a daily count.
- No new sign-up flow. Sign-up is off on the demo.

---

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The test server's database holds 10 users and 16 patients; all 10 users are seeded demo accounts. | `select count(*)` on the Coolify postgres, 14 Dec 2026 | It is already a demo in all but name. Option A is hardening plus an easy way in, not a new deployment. |
| F2 | The seeder refuses `NODE_ENV=production`, a non-local database host, and a non-empty database. It let the database generate most ids. | `apps/web/scripts/seed-demo.ts` (`checkTarget`) | It can't reset a running server, and every re-seed changed every id. Phase 0 moved the data to `lib/demo/seed.ts` with ids worked out from keys; the script keeps the refusals. |
| F3 | Only web, postgres, object-storage, docs and site are deployed. No PowerSync, notifications server, LiveKit or translation. `sync.firstline.care` has no DNS record. Postgres runs `wal_level = replica`. | `coolify resource list`, `dig`, `show wal_level` | The phone demo needs PowerSync first: `wal_level = logical` (a Postgres restart) and the sync service. Same prerequisite as the on-demand admin tools plan. |
| F4 | The server has 3.7 GiB RAM, about 2.4 GiB available, 2 CPUs. | `free -h` | Room for PowerSync. Measure after adding it. Not room for LiveKit and translation as well. |
| F5 | The production image carries only Next's standalone output: no `scripts/`, no seeder. | `apps/web/Dockerfile` (runner stage), `ls /app` in the container | Reset has to run inside the web app, from `lib/`, not as a script. |
| F6 | On the phone, clinical screens read local SQLite (27 synced tables). The admin dashboard, sending messages, media and notifications call the API. | `apps/mobile/src/services/powersync/CLAUDE.md`, `utils/admin/adminApi.ts` (29 methods) | A phone demo against a real server needs nothing special in those screens. |
| F7 | The phone app has no single place API calls go through: 183 `fetch(` calls in 76 `.ts`/`.tsx` files, 15 calls through `apiClient` in 4 files. | grep of `apps/mobile/src` | This is what makes option B expensive. |
| F8 | The web app has 302 API route files, 81 of them under `/api/admin`. Auth is checked per route (four helpers across 219 files), not in one place. | `apps/web/app/api`, `apps/web/lib/dal.ts` | Demo rules can't live in the auth helpers alone. Every request does pass `apps/web/proxy.ts`. |
| F9 | Outside-world actions each have one sender: `sendEmail` (`utils/emails/resend-config.ts`), `lib/telegram-send.ts` plus three routes that call Telegram directly, `storageService.upload()` (`lib/storage/storage-service.ts`), `lib/delivery` for push. Found in Phase 0: four more places send to patients through the `node-telegram-bot-api` package (`utils/telegram/signupConfirmation.ts`, `utils/telegram/sendPatientDeletionMessage.ts`, and the bot-facing routes `telegram-thread/new-thread` and `telegram-thread/[telegramChatId]/new-patient`), VoIP pushes have their own sender (`lib/voipPush.ts`), and the admin "test push" route calls the push server itself. | grep for `api.telegram.org`, `node-telegram-bot-api`, `sendEmail`, `/api/push/` | Few places to guard. Phase 0 moved the three direct routes onto the sender and gave every other one its own guard; a test keeps the list closed. Moving the four package users onto the sender is Phase 1. |
| F10 | `/api/org/profile` is public, and the phone app already reads it before sign-in to show "Is this your organization?". It also carries the sync address (`services`). | `apps/web/app/api/org/profile/route.ts`, `ServerSwitchService.ts` | One more field there (`demo`) tells both clients they are on a demo. No hostname checks in the app. |
| F11 | Switching server on the phone already clears the local database and handles unsent changes. | `apps/mobile/src/services/LocalDataGuard.ts` | Entering and leaving the demo reuses it. Demo data never mixes with an organization's. |
| F12 | The app's built-in server is `app.firstline.care`, described in code as "Firstline's test server, not an organization". | `apps/mobile/src/config/index.ts` (`PRODUCTION_URLS`) | The demo address is one constant. |
| F13 | Seeded dates are relative to now (`daysAgo`). Not seeded: media files, staff-to-staff messages, the organization profile. | `seed-demo.ts` header | A nightly reset keeps "today" fresh for free. Charts look bare without a few images (Phase 4). |
| F14 | Apple: "Demos, betas, and trial versions of your app don't belong on the App Store" (2.2). | App Review Guidelines | The app must not look like a demo. **Try the demo** is a small secondary link, not the main button. |
| F15 | The app has a sign-up screen; Apple then requires in-app account deletion (5.1.1(v)). | `store-review.mdx` | Separate from this plan, but it blocks the same review. Listed so it isn't forgotten. |
| F16 | `app.firstline.care` is used in three places: the phone app's built-in address (`PRODUCTION_URLS`, three lines, on `main` and every open branch); the deployed web app's proxy rule and settings (`NEXTAUTH_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SITE_URL`, `WEBAUTHN_ORIGIN`, `WEBAUTHN_RP_ID`, `OIDC_ISSUER_URL`); and the marketing site on two unmerged branches (`apps/site/lib/links.ts`, `apps/site/app/not-found.tsx` on `feat/app-invite-links` and `feat/staff-bot`). Docs, site and file storage have their own addresses. | grep of `apps/` on `main` and the worktrees; `docker inspect` on the server, 14 Dec 2026 | Moving to `demo.` is a settings change and a rebuild (`NEXT_PUBLIC_*` are fixed at build time). Installed TestFlight builds keep calling `app.` until they update. |
| F17 | Kyle, 14 Dec 2026: there is no live data on any Firstline server. | Q9 answer | The test database can be emptied, re-seeded and restarted without a maintenance window. |
| F18 | The phone translates on the device. It downloads its models through `/api/translation-models/download-url`, which signs a link to object storage. Object storage is deployed. | `apps/mobile/src/services/TranslationModelService.ts`, `apps/web/app/api/translation-models/download-url/route.ts` | Phone translation may work in the demo with no extra server. Not checked: whether the model files are in the deployed storage. |
| F19 | 18 routes and `lib/org/logo.ts` write files through `storageService.upload()` (counted again by `lib/demo/policy.test.ts`). The phone has a local-only `media_cache` table. | grep of `apps/web`; `apps/mobile/src/db/powerSyncSchema.ts` | One guard covers every upload (D5). The phone has a place for a file that never leaves it; confirm it fits in Phase 3B. |
| F20 | The app has no account deletion today, on phone or web. | grep of `apps/` for delete-account wording | Nothing to block in the demo yet. Planned separately (Coordinating with). |

## Architecture decisions

**D1. The demo is a real server: the one we already run.**
Same code, same image, with `DEMO_MODE=true`. Rejected: fakes inside the app (option B). They show
reviewers a copy of the product rather than the product, and need upkeep for every endpoint.

**D2. Two keys to be a demo: the env switch and a marker in the database.**
`DEMO_MODE=true` does nothing unless the database also has a `demo_state` row, and that row is only
written by seeding an **empty** database. Resetting needs both. Setting the env var on a real
server by mistake changes nothing and logs a warning. Rejected: env var alone.

**D3. No password to enter.**
`POST /api/demo/session` (only answers in demo) signs the visitor in as a seeded person. Seeded
accounts get random passwords that are never printed. Sign-up, password reset, 2FA setup and
passkeys are off on the demo. The password form stays for one account only: the private reviewer
account (Q5), created by hand on the server and kept by resets. Rejected: a shared password on the
sign-in page; people change it, and it invites scripted logins.

The interface between server, web and phone is in [the contract](./demo-mode-contract.md). What
was checked is in [the testing checklist](./demo-mode-testing.md).

**D4. One shared sandbox, reset on a schedule.**
Everyone sees the same data. It resets nightly, and at the next entry when the last activity was
more than 30 minutes ago. Most visitors therefore start from a clean seed. Rejected: per-visitor
copies (option D).

**D5. Guard where things leave, explain at the door.**
- The senders refuse in demo: `storageService.upload()`, `sendEmail`, the Telegram sender, push
  delivery. This holds even if a route is missed.
- `proxy.ts` reads a policy table (`lib/demo/policy.ts`) and answers blocked requests with a plain
  `403 { error, demo: true }` both clients can show. The file upload routes don't run the proxy
  (it would hold their whole body in memory); each asks the same policy first through
  `demoBlockForUpload()` (`lib/demo/uploadGate.ts`), and `uploadGate.test.ts` checks that every
  one does and gets the proxy's answer.
- Under `/api/admin`, writes are **blocked unless listed**. A new admin route is safe by default.
- A test walks `app/api/**/route.ts` and fails when an admin route isn't classified.

**D6. Show blocked sections, don't hide them.**
A visitor should see that backups, server setup and the bot settings exist. The section opens with
its description and a "Not available in the demo" note.

**D7. The seeder becomes a library with fixed ids.**
`lib/demo/seed.ts` holds the data and is called by the script (local use, unchanged) and by the
reset. Ids are derived from each record's key, so a reset rewrites the same rows. Sessions, open
charts and phone sync survive it.

**D8. On the phone, the demo is a server like any other.**
**Try the demo** runs the existing check-and-switch for the demo address, then calls
`/api/demo/session`. The banner, the hidden sign-up and the "Leave the demo" row are driven by
`demo` in `/api/org/profile`.

**D9. Patient chat is simulated.**
In demo, sending a Telegram message stores it as sent and contacts nobody. A later phase adds a
canned reply from the made-up patient, so the conversation feels alive.

**D10. Trying a photo or voice note never uploads it.**
In demo, the camera, photo picker and voice recorder work as usual. The result is shown in the
chart or chat on that device only, marked "Demo: kept on this device, not uploaded", and is gone
when the visitor leaves the demo or reloads the page. The server never receives the file: the
upload guard in D5 stays on for everyone. Rejected: uploads with size limits and cleanup at reset;
an open server would still show strangers' files to each other until the reset (Kyle, Q3).

Next to the camera and the recorder there is a **Use a sample** button (Kyle, Q12). It attaches a
made-up photo or voice note that ships with the app, so a visitor who doesn't want to give camera
or microphone access, or is on a simulator, still sees the result. Samples follow the same rule:
shown on the device, not uploaded.

On the web (Phase 3B) the items live in the page's memory only, as object URLs: nothing is written
to disk, to browser storage or to the server. They are gone on a reload, when the page is left or
the tab closed, and on sign-out (which loads a new page). A server reset does not reach into a
visitor's page: an item attached to a seeded patient stays on that visitor's own screen until one
of those events, and an item whose patient or chat is gone is simply never shown again.

**D11. The demo is for looking, not for leaving things for others.**
Kyle, Q3: "Don't want to enable people to share content or talk with each other randomly."
- No files reach the server (D10).
- Anything shown to everyone before sign-in is locked: organization name, logo, legal text.
- Admin announcements and feedback stay inside the demo and are cleared at reset.
- Text a visitor writes (notes, orders, messages, patient names) is cleared at the next reset,
  which runs when someone enters after 30 quiet minutes. It can be seen by another visitor only
  while both are in the demo. Kyle accepts that gap (Q11): it is text only, short-lived, and rare
  at demo traffic.
- Entering as a doctor or triage nurse (Phase 4) follows the same rules: seeded staff never
  answer, and every role shares the same reset.

**D12. The demo lives at `demo.firstline.care`. `app.firstline.care` goes away.**
Kyle, Q1. The web app's settings and sign-in move to `demo.` in Phase 1. `app.` keeps answering
the same web app (API calls only matter) until a phone build with the new address is out, then
its proxy rule and DNS record are removed in Phase 3. Rejected: a redirect from `app.` to `demo.`; the phone's calls are POSTs carrying a sign-in token,
and redirects to another host don't carry those reliably (not tested).

## Data model

One new table, web only, never synced to phones:

| Table | Columns | Notes |
| --- | --- | --- |
| `demo_state` | `id` (always 1), `seed_version`, `seeded_at`, `last_reset_at`, `last_activity_at`, `last_write_at`, `entries_today`, `entries_day` | Its existence is the marker in D2. `last_write_at` later than `last_reset_at` means visitors changed something (Phase 1). |

Checklist for the new table:

- [x] Drizzle schema + generated migration, listed in `_journal.json` (Phase 0; the migration
      number is in the testing checklist, renumber at merge)
- [x] Baseline (`pnpm db:baseline`, `pnpm db:baseline:check`)
- [x] Not in PowerSync sync rules or the mobile schema
- [x] Excluded from admin backups and restore previews (the backup lists are allow-lists; a test
      fails if `demo_state` appears in one)
- [x] "Clear Test Data" doesn't touch it (no foreign keys)
- [x] Reset leaves it in place (`KEEP_TABLES` in `lib/demo/resetPlan.ts`)
- [x] `last_write_at` added in Phase 1 (`0054_demo_state_last_write`, one nullable column;
      renumber at merge like 0053)

Who writes the row: `pnpm db:seed-demo`, in the same transaction as the data, and only because the
script has just checked the database was empty; and `POST /api/demo/reset` when `DEMO_MODE` is on
and every table it would empty is empty (the first seed of a new demo). The reset updates it.

What a reset keeps: `demo_state` (the marker), and `icd10_codes` and `cpt_codes` (lists the code
search reads, which no route writes and the seed doesn't own). It empties the other 70 tables.
Drizzle's migration bookkeeping lives in its own schema and is never touched.

No columns added to existing tables.

Reset covers every table: a second test compares the schema's table list with the reset's
"wipe" and "keep" lists and fails when a table is in neither.

## Flows

**Enter (web)**

```
demo.firstline.care/auth/login
  → page reads /api/org/profile → demo.enabled
  → "Enter the demo" card (admin by default; doctor and triage nurse in Phase 4)
  → NextAuth credentials provider "demo" → session as the seeded admin
  → patient dashboard, banner on
```

**Enter (phone)**

```
First screen → "Try the demo"
  → existing server check on the demo address → confirm card ("Firstline Demo", address, note)
  → switchToServer() (clears other local data, F11)
  → POST /api/demo/session → same payload as /api/auth/mobile-login (auth + sync tokens)
  → sync starts → patient dashboard, banner on
```

**Reset**

```
Nightly (Coolify scheduled task → POST /api/demo/reset with the service key)
or on entry when idle > 30 min
  → check DEMO_MODE and demo_state (D2), take an advisory lock
  → nothing changed since the last reset, same seed, under 20 hours old: stop ("clean")
  → one transaction: empty the "wipe" tables (DELETE, children first), seed again with the same ids
  → update demo_state
Phones pick the change up through sync. Web pages get it on next load.
```

A reset is about 300 row changes (140 seeded rows deleted and inserted again, plus whatever
visitors added), and every one is replayed to syncing phones. So a reset runs only when there is
something to undo: `last_write_at` is later than `last_reset_at`, `SEED_VERSION` changed, or the
last reset is more than 20 hours old (seeded dates are relative to the time of seeding, so
untouched data still drifts; 20 rather than 24 so a call scheduled every 24 hours finds last
night's reset old enough). `proxy.ts` sets `last_write_at` when a request that can change data
passes the policy: any method but GET, HEAD and OPTIONS under `/api`, except signing in, the
demo's own routes and the lookups in `POSTS_THAT_ONLY_READ`. A visit that only looks causes no
reset. Writing only the rows that differ was looked at and left: nearly every seeded row carries
a date relative to the time of seeding, so almost all of them differ from one day to the next.

**Blocked action**

```
Request → proxy.ts → policy says blocked
  → 403 { error: "Not available in the demo", demo: true }
  → web: toast or the section's note; phone: the same message
```

## Admin and user experience

What the demo admin can do. "Real" means it really happens and the next reset undoes it.

| Area | In the demo | Why |
| --- | --- | --- |
| Patients, charts, notes, orders, prescriptions, triage, care team | Real | The point of the demo |
| Staff messages, notifications inbox | Real, in-app only | |
| Patient Telegram chat | Simulated send (D9) | No real bot, no real patients |
| New signups, approve / deny, user breakdown, feedback, profile requests | Real, on seeded people. Two exceptions today: **deny** is blocked (the route takes any user id, so it could deny the demo's own accounts, Q14), and **sending** feedback is blocked (it can carry a file, Q13) | |
| Missions, patient intake settings, med orders, care team conflicts | Real | |
| Admin announcements | Real in-app, no push or Telegram | D5 |
| Clear Test Data (delete a patient) | Real | Reset brings it back |
| Create user, send email to user, password reset links and emails | Blocked | Sends email; makes accounts with passwords |
| Admin management (add / remove admins), deny existing users | Blocked | Would lock other visitors out until the reset |
| Organization profile, logo, legal documents | View only | Shown to everyone before sign-in, including reviewers |
| Database backups (create, upload, restore, download, delete) | Blocked | Restore replaces the database |
| Server setup, server report, server links, Coolify link | Blocked | Describes the real server |
| Telegram bot and staff bot settings, push devices, APNs check | Blocked | Holds or uses real tokens |
| Image storage admin | View only | |
| PowerSync, analytics and admin-tool sections | Blocked | Operate the server |
| Patient photos (chart media, patient chat) and voice notes (patient chat) | Try it, kept on the device, never uploaded. Web: built (Phase 3B). Phone: built, not yet run on a device | D10 |
| Documents (a PDF in chart media), files and voice notes in staff messages, profile photo, licence, mission files, feedback files | "Not available in the demo" | D10 covers patient photos and voice notes only |
| Video calls, translation on the web | "Not set up on the demo" | Not deployed (F3); the server stays this size (Q8) |
| Translation on the phone | Works if the models are in storage (check in Phase 3) | F18 |
| Own profile: password, 2FA, passkeys, photo | Blocked | Shared account |

The same table is the first version of `lib/demo/policy.ts`.

The banner (web and phone): one line, always visible, with **Leave the demo** on the phone
(back to the first screen, local data cleared).

## Edge cases

**Safety**

| Case | Handling | Phase |
| --- | --- | --- |
| `DEMO_MODE=true` set on a real server | No `demo_state` row: every demo feature stays off, a warning is logged, the admin Server setup section shows a failed check, and the reset call refuses (409) because the database holds data | 1 |
| The database is empty and `DEMO_MODE` is on, before the first seed | The server is not a demo yet, so the first-run `/setup` page is open: whoever creates the first account becomes an admin, and the first seed then refuses. Set `FIRSTLINE_SETUP_CODE` and run the two deploy commands back to back, or use the way without an empty database (Phase 1, Deploy, step 5) | 1 |
| `demo_state` restored into a real server from a backup | The table is excluded from backups; env switch still needed | 1 |
| A new admin route is added and nobody thinks of the demo | Blocked by default (D5); the test fails until it's classified | 0 |
| A route calls a sender directly instead of through the seam | The sender itself refuses in demo | 0 |
| New code calls the Telegram Bot API, or the Telegram package, outside the sender | `lib/telegramBoundary.test.ts` fails | 0 |
| The database can't be read for a moment on the demo | `isDemo()` keeps the last answer the database gave, so the guards stay on; it asks again after 5 seconds. With no earlier answer it says "not a demo" | 0 |
| The web app's code is loaded more than once in one process (per route, hot reload) | One answer and one cache per process, kept on `globalThis` | 0 |
| The notifications server (Go) sends staff-bot notices and pushes and has no demo check | The demo doesn't run it (F3). If that changes, it needs its own check first | later |
| Someone scripts `/api/demo/session` or the reset-on-entry | Rate limit per address; reset-on-entry at most once per 30 min and only when idle | 1 |
| A visitor types real patient data | Banner; nightly reset; nothing leaves the server; said plainly on the docs page | 1 |
| A visitor writes something offensive that another visitor sees | Only possible while both are in the demo: idle reset (D4), no files (D10), name and logo locked (D11). The rest is accepted (Q11) | 1 |
| Search engines index demo pages | `noindex` header in demo | 1 |

**Reset**

| Case | Handling | Phase |
| --- | --- | --- |
| Reset while someone is mid-edit | Their change is lost; the next save of a deleted record fails with a "the demo was reset" message | 1 |
| Session of a visitor after a reset | Still valid: ids are stable (D7) | 0 |
| Phone has unsent changes for records that were reset | The server rejects them; confirm the upload pipeline drops rejected changes rather than retrying forever | 3 |
| Two resets at once (schedule and entry) | Advisory lock; the second one skips | 1 |
| A reset with nothing to undo (nobody came, or visitors only looked) | Skipped: the scheduled call answers `reason: "clean"`, entering resets nothing. Each reset costs syncing phones about 300 row changes | 1 |
| Nobody changes anything for days | Seeded dates drift. A reset runs anyway once the last one is more than 20 hours old | 1 |
| A screen sends a lookup by POST on every page load | It would count as a change on every visit. Listed in `POSTS_THAT_ONLY_READ` (`lib/demo/resetPlan.ts`); a test fails if a listed route gains a write | 1 |
| A request that passes the policy but writes nothing (refused by its route, a POST that reads) | Counts as a change: one reset that wasn't needed. The other mistake, a change nobody noticed, would leave one visitor's data for the next | 1 |
| A database row is changed by hand with SQL | The server can't see it. It is undone at the next reset that runs for another reason, at the latest 20 hours after the previous one | 1 |
| Reset fails halfway | One transaction: the old data stays | 1 |
| PowerSync and bulk deletes | Use `DELETE`, not `TRUNCATE`, unless PowerSync is confirmed to replicate truncates (verify in Phase 2) | 2 |
| A deploy with a new migration | Reset seeds through the current schema; `seed_version` changes when the seed data changes, forcing a reset after deploy | 1 |
| Someone changes the seed data and forgets `SEED_VERSION` | It is bumped by hand (`lib/demo/seed.ts`). Forgetting it only delays the new data until the nightly reset | 0 |
| Another branch edited `scripts/seed-demo.ts` before the move | Merge the rename commit first, then the rest of the branch: git then carries the edits into `lib/demo/seed.ts` (rehearsed, see the testing checklist) | 0 |
| A row is added to the seed with a key that already exists in its table | The second gets a counter in its id, so ids stay unique and stable | 0 |

**Clients**

| Case | Handling | Phase |
| --- | --- | --- |
| Older server without `demo` in the profile | Field absent means not a demo; the app behaves as today | 3 |
| The demo server is down when someone taps Try the demo | The existing server check reports it; message says the demo is unavailable, try later | 3 |
| Demo server down during App Review | Uptime check on `/api/health`; review notes include a contact. This is the main risk of option A | 3 |
| Reviewer needs a fallback | Review notes also carry the address and a reviewer-only account, per `store-review.mdx` (kept out of the repo) | 3 |
| Installed TestFlight builds still call `app.firstline.care` | `app.` keeps answering the web app until the new build is out (D12) | 1, 3 |
| The sign-in address changes (`WEBAUTHN_RP_ID`, `NEXTAUTH_URL`) | Existing passkeys and web sessions on the test server stop working. Only seeded accounts exist (F1), and the database is re-seeded in the same step | 1 |
| The visitor is on a simulator, or doesn't want to grant the camera | **Use a sample** (D10) | 3B |
| A visitor expects their demo photo to be there after a reload | The label says it isn't kept; the chart shows the seeded sample images | 3B |
| Camera or microphone permission refused | Same message as outside the demo. On the web the recorder shows nothing of its own when the microphone is refused, in the demo or out of it (the browser shows its own sign); **Use a sample** works either way | 3B |
| A document (PDF) picked in the chart's media box on the demo | Refused in place with "Not available in the demo"; no request is made. Only pictures can be tried | 3B |
| The visitor leaves the page and comes back with the browser's Back button | The page empties its kept items when it is left, so a page the browser kept for Back comes back without them | 3B |
| Signed out in another tab, or the session runs out, while items are on screen | Forgotten as soon as the page learns the session ended | 3B |
| A visitor keeps trying photos for a long time | The page holds the newest 24 items; older ones are dropped | 3B |
| A reset runs while a visitor has items on screen | Seeded patients keep their ids, so the items stay on that visitor's own screen until a reload. An item for a patient or chat that no longer exists is never shown again and breaks nothing | 3B |
| The device's clock is wrong | Kept items sit in the chat by the device's time, so they can appear a little out of place among the server's messages. Nothing else depends on it | 3B |
| The chat's `send-photo` and `send-audio` requests on a demo | Answered with the demo's 403 (`lib/demo/policy.ts`), like the uploads: with no upload there is no stored file to point at. The web app does not make them on a demo | 3B |
| A photo or voice note is taken on the phone while offline in the demo | Kept on the phone like any other; nothing is queued, so nothing is sent when the connection returns | 3B |
| The visitor leaves the demo on the phone while a captured file is still being saved | The item is dropped and the file removed | 3B |
| The phone app is closed before the items were cleared | The demo's cache folder is emptied at the next start | 3B |
| A file was already waiting in the phone's offline queue when the app is pointed at a demo | It is not sent to the demo; it is sent as usual on a server that is not a demo | 3B |
| Someone sends a message that names a file by hand (a type of image or audio, or an address) on a demo | Refused with the demo's 403 before anything is saved, in staff messages and in the patient chat's save route. Text is unchanged | 3B |
| The web chart has no voice-note entry point | Voice notes exist only in the patient chat (in the chart, on the Messages page, in the dashboard's chat window); chart media takes pictures | 3B |
| A browser that can't play AAC audio | The sample voice note is AAC in an MP4 file, which Safari, Chrome, Edge and Firefox play. A browser without it shows the player's own "Failed to decode audio" (not seen in testing) | 3B |
| Visitor is signed in to their organization and taps Try the demo | Not offered: the link shows only on the first screen, and the existing "unsent changes" guard runs on any switch | 3 |
| Push permission prompt in the demo | Not asked; device registration is skipped in demo | 3 |
| Passkey button | Hidden in demo. `isFirstlineCloud()` in `LoginScreen.tsx` would otherwise show it on a `firstline.care` address | 3 |
| Deep links (`firstline://connect`, `/go/<id>`) pointing at the demo | Work as for any server; `/go` ids survive resets only for seeded records | 3 |
| A bottom sheet opened on the phone under the demo banner | It is drawn over the whole window, so it takes the window's top inset (`components/demo/windowInsets.ts`), not the one the screens under the banner get. Without that its header sat on the clock | 3 |
| The demo's storage holds no translation models (true on 15 Dec 2026) | Downloading one on the phone says "Translation models are not set up on the demo." instead of a status code. Translating before sending says "Translation Failed" and offers to send in English | 3 |
| The demo refuses an action on a phone screen that words its own failures ("Failed to ... Please try again.") | Denying a user shows the server's words (`failedActionAlert` in `utils/demoBlocked.ts`). Other admin screens still show their own words | 3 |
| A photo that is already a file on the phone (the sample, or one the visitor tried) | Shown without a loading spinner: for a small file the image's load-end event can arrive before the screen listens for it, and the spinner never left | 3B |

## Phases

### Phase 0: groundwork, no behaviour change

- [x] `apps/web/lib/demo/config.ts`: `isDemo()` (env **and** marker, cached), off by default.
      The rule itself is in `lib/demo/demoCheck.ts`, tested without a database
- [x] `demo_state` table and migration (Data model checklist). Moved here from Phase 1: it is
      groundwork
- [x] Move the data from `scripts/seed-demo.ts` into `lib/demo/seed.ts` with ids derived from keys;
      the script stays as a thin caller with its current checks. Also: `seedDemo(tx, options)` with
      a `random` password mode for the reset, `SEED_VERSION`, and `writeDemoMarker()`
- [x] `lib/demo/policy.ts` with the table above, and the route-classification test
- [x] `isDemo()` checks in the senders (F9); move the three routes that call Telegram directly
      onto `lib/telegram-send.ts`. Also guarded: the four places that use the Telegram package,
      VoIP pushes and the admin "test push" route; `lib/telegramBoundary.test.ts` keeps it closed
- [x] `DEMO_MODE` in the server-config registry (`packages/shared/src/server-config/registry.ts`)
      and the starter `docker-compose.yaml`, so the diagnostic report and env audit know it
- [x] `pnpm --filter web test` passes; `pnpm db:seed-demo` on an empty local database gives the
      same data as before, twice in a row with the same ids

**Done when:** a local server without `DEMO_MODE` behaves exactly as today, and seeding twice
(into two fresh databases) produces identical ids.

### Phase 1: web demo

- [x] Turn `DemoBlockedError` (thrown by `storageService.upload()`) into the contract's 403 where
      routes catch upload errors: upload routes are blocked first (`demoBlockForUpload()`), and
      `demoBlockedResponse()` in `lib/demo/http.ts` answers the 403 from the catch block of the
      18 routes that store a file, should one be reached anyway
- [ ] Move the four Telegram-package senders onto `lib/telegram-send.ts`. Left as they are: each
      has its own demo guard since Phase 0, and the boundary test keeps the list closed
- [x] `lib/demo/reset.ts`, `POST /api/demo/reset` (service key), reset-on-entry, the table-list
      test (`lib/demo/resetPlan.ts`, `resetPlan.test.ts`). The same call seeds an empty database
      for the first time. A reset with nothing to undo is skipped (Flows, Reset)
- [x] `demo` field in `/api/org/profile`; `POST /api/demo/session`; NextAuth "demo" provider in
      `lib/auth.ts`; rate limit (20 entries a minute per address)
- [x] Policy enforced in `apps/web/proxy.ts`; `noindex` header. The proxy runs on the Node.js
      runtime and reads the marker through the app's own database pool; proven on the standalone
      production build (testing checklist)
- [x] **Enter the demo** card on `app/auth/login`; banner in `app/ClientLayout.tsx`; "Not
      available in the demo" note in the blocked admin sections (`components/adminDashboard`),
      driven by `lib/demo/adminSections.ts`
- [x] Simulated Telegram send (D9): the Phase 0 sender guard does it; the thread shows the message
- [x] Organization "Firstline Demo Clinic" with its own colours, written by the seed through
      `lib/org`. No logo and no seeded images yet: they need a way to put files into storage
      that visitors can't use (Phase 4)
- [x] Reviewer account (Q5): with `DEMO_REVIEWER_PASSWORD` set, every reset also creates the
      admin `reviewer@demo.firstline.local` with that password
- [x] Q13 and Q14 defaults: feedback as text; denying only people who wait for approval
- [x] Browser pass over every admin section as the demo admin (26 sections, light and dark)
- [ ] Deploy. **Not done**: nothing was merged, deployed or changed on any server. Steps below

**Done when:** in a private browser window, `demo.firstline.care` leads to the patient dashboard
in one click; each blocked action shows the note and changes nothing; after a visitor's change,
`POST /api/demo/reset` puts a deleted patient back and the session still works.

#### Deploy (done 15 Dec 2026)

Carried out as written below, with step 5B, and these differences found on the server:

- **Step 2:** each address in the Coolify domain field needs the container port
  (`https://demo.firstline.care:3000`). Without it the proxy sends that address to port 80 and it
  answers 502. Coolify shows the address without the port afterwards.
- **Step 3:** `FIRSTLINE_SETUP_CODE` was not set. Step 5B leaves no moment with an empty database,
  so the first-run page never opens.
- **Step 7:** Coolify stores a scheduled command in 255 characters, and the command below is
  longer (the API answers 500). The task `demo-nightly-reset` runs the same request written
  shorter: `bun -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/demo/reset',{method:'POST',headers:{authorization:'Bearer '+process.env.FIRSTLINE_SERVICE_KEY}}).then(async r=>{console.log(r.status,await r.text());process.exit(r.ok?0:1)})"`.
  Run by hand once: `200 {"ok":true,"reset":false,"reason":"clean"}`. 03:00 is UTC.
- A dump of the old database was taken first and left on the server. Delete it when nobody
  misses anything.
- Checked from outside afterwards: every line of step 6, the reviewer account through the phone's
  sign-in route, and **Enter the demo** in a browser. `app.firstline.care` answers the same server.

For the Coolify server, where the web app builds from `docker-compose.web.yml` (`env_file:
./.env`, and a one-shot `migrate` service that must finish before `web` starts). Settings are
named, never shown. Step 5, both ways, the health checks and the scheduled command were rehearsed
on a local database (testing checklist, Phase 1). Nothing here was run against a server.

1. **Merge** `feat/demo-mode` into `main`. Before deploying, check that `apps/web/Dockerfile` on
   `main` has the line `COPY apps/web/proxy.ts ./` (this branch carries the commit "include
   proxy.ts in the web image"). Without it the image has no proxy, and the demo blocks nothing.
2. **Address.** DNS record for `demo.firstline.care` pointing at the server. Add the domain to the
   web app in Coolify next to `app.firstline.care`; both keep answering (D12).
3. **Settings** of the web app in Coolify:
   - change to the `demo.` address: `NEXTAUTH_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SITE_URL`,
     `WEBAUTHN_ORIGIN`, `WEBAUTHN_RP_ID`, `OIDC_ISSUER_URL` (F16). `NEXT_PUBLIC_*` are fixed at
     build time, so this needs the rebuild in step 4
   - add `DEMO_MODE` with the value `true`
   - add `DEMO_REVIEWER_PASSWORD`: a new generated password, kept where the review notes are
     kept, never in the repository
   - check `FIRSTLINE_SERVICE_KEY` is set (without it the reset answers 401 to everyone)
   - set `FIRSTLINE_SETUP_CODE` if it isn't (it closes the first-run page during step 5A)
4. **Deploy** (a full rebuild). The `migrate` service applies `0053_demo_state` and
   `0054_demo_state_last_write`; both only add, so the gate reports no risky statements. The
   server now runs the new code with `DEMO_MODE` on and no marker, which means it behaves exactly
   as before: the old seeded accounts still sign in and nothing is blocked. Check before going on:
   - `https://demo.firstline.care/api/health` answers 200
   - `https://demo.firstline.care/api/org/profile` has no `demo` key yet
   - `curl -s -o /dev/null -w '%{http_code}' https://demo.firstline.care/admin` prints `307` (the
     proxy is in the image)
5. **Make the database a clean demo.** The first seed refuses a database that holds data (it
   answers 409 and names the tables), and the server's database holds the 10 users of the old
   seeder under other ids. Two ways; each was rehearsed and both end with the same ids.

   **5A. Empty it, then seed.** On the server, in one line so the two run back to back:

   ```
   docker exec -i <postgres container> psql -U <user> -d <database> -v ON_ERROR_STOP=1 \
     < empty-database.sql \
   && curl -fsS -X POST -H "Authorization: Bearer <FIRSTLINE_SERVICE_KEY>" \
     https://demo.firstline.care/api/demo/reset
   ```

   Expected: `0 | 0 | 0` from the SQL, then `{"ok":true,"reset":true}`. `empty-database.sql` is
   the block below: one transaction that deletes the rows of the 70 tables a reset empties,
   children before parents, the same list and order the reset uses. It drops nothing.

   ```sql
   BEGIN;
   DO $$
   DECLARE t text;
   BEGIN
     FOREACH t IN ARRAY ARRAY[
       'admin_notifications', 'admin_setup_checklist', 'admins', 'backup_restores',
       'call_participants', 'care_team_conflicts', 'internal_message_thread_participants',
       'internal_messages', 'med_orders', 'mission_attachments', 'mission_requests',
       'note_edits', 'notification_deliveries', 'notification_recipients',
       'oidc_access_tokens', 'oidc_authorization_codes', 'oidc_backchannel_auth_requests',
       'oidc_client_credentials', 'oidc_device_codes', 'oidc_grants', 'oidc_interactions',
       'oidc_pushed_authorization_requests', 'oidc_refresh_tokens', 'oidc_replay_detection',
       'oidc_sessions', 'organization_profile', 'passkey_credentials', 'patient_care_team',
       'patient_consents', 'patient_drafts', 'patient_follow_ups', 'patient_intakes',
       'patient_media', 'patient_message_notices', 'pending_link_attempts', 'push_devices',
       'rx_order_access', 'rx_order_access_attempts', 'security_questions',
       'staff_bot_link_tokens', 'staff_bot_links', 'staff_bot_settings', 'staff_confirmations',
       'telegram_link_codes', 'telegram_messages', 'telegram_thread_participants',
       'totp_credentials', 'user_agreements', 'user_feedback', 'user_follow_up_emails',
       'user_messages', 'user_notifications', 'user_profile_logs',
       'user_profile_update_requests', 'user_settings', 'visits', 'backups', 'calls', 'notes',
       'telegram_intake_tokens', 'video_call_sessions', 'rx_orders', 'telegram_threads',
       'legal_document_versions', 'notifications', 'legal_documents', 'patients', 'missions',
       'internal_message_threads', 'users'
     ] LOOP
       EXECUTE format('DELETE FROM %I', t);
     END LOOP;
   END $$;
   SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM patients) AS patients,
          (SELECT count(*) FROM demo_state) AS marker;  -- expect 0, 0, 0
   COMMIT;
   ```

   What must stay, and does: the schema `drizzle` (the migration bookkeeping: with it gone the
   next deploy's `migrate` service would try to install the whole schema over the existing tables
   and fail the deploy), every table itself, and the rows of `icd10_codes` and `cpt_codes`. So
   no `DROP SCHEMA`, no `DROP DATABASE`, no recreating the database in Coolify, no `TRUNCATE`.
   If the list has gone stale (a table added since), the delete stops on a foreign key, the
   transaction rolls back and nothing is changed: regenerate the list from `WIPE_TABLES` and
   `planWipeOrder` in `apps/web/lib/demo/resetPlan.ts`.

   The window: between the `COMMIT` and the seed call the database is empty and the server is
   not a demo yet, so the first-run `/setup` page is public. An account created there in that
   moment would be an admin, and the seed call would then refuse. Running the two as one line
   keeps it to about a second, and with `FIRSTLINE_SETUP_CODE` set the page asks for the code as
   well. If the seed call answers 409, run the line again.

   **5B. No empty database at all.** Write the marker by hand, then make the ordinary call:

   ```
   docker exec -i <postgres container> psql -U <user> -d <database> -v ON_ERROR_STOP=1 \
     -c "INSERT INTO demo_state (id, seed_version) VALUES (1, 'before-the-demo')" \
   && curl -fsS -X POST -H "Authorization: Bearer <FIRSTLINE_SERVICE_KEY>" \
     https://demo.firstline.care/api/demo/reset
   ```

   The marker makes the server a demo, and the seed version that doesn't match makes the call
   empty and seed the database in its own single transaction. One statement, no table list, no
   window. It is a person saying by hand "this database may be wiped": only ever on this server.
6. **Check it.**
   - `https://demo.firstline.care/api/org/profile` has `"demo":{"roles":["admin"],"notice":…}`
     and the name "Firstline Demo Clinic"
   - `curl -s -X POST https://demo.firstline.care/api/demo/session` answers 200 with
     `"success":true`
   - `curl -s -i -X POST https://demo.firstline.care/api/admin/POST/create-user` answers 403 with
     `{"error":"Not available in the demo","demo":true,"code":"demo_blocked"}` and the header
     `X-Robots-Tag: noindex, nofollow`
   - in a private window, **Enter the demo** opens the patient dashboard, and the reviewer account
     signs in through the password form
7. **Nightly call.** A scheduled task on the web app in Coolify, container `web`, at `0 3 * * *`.
   The image has no curl, so Bun makes the request, and the key comes from the container's own
   settings:

   ```
   bun -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/demo/reset', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.FIRSTLINE_SERVICE_KEY } }).then(async (r) => { console.log(r.status, await r.text()); process.exit(r.ok ? 0 : 1); }, (e) => { console.error(String(e)); process.exit(1); })"
   ```

   It prints `200 {"ok":true,"reset":true}` after a day with changes, or after 20 hours without,
   and `200 {"ok":true,"reset":false,"reason":"clean"}` when there is nothing to do; it exits 1 on
   anything else. The same as a cron line on the server, with the key in a root-only file:
   `0 3 * * * curl -fsS -X POST -H "Authorization: Bearer $(cat /root/.firstline-demo-key)" https://demo.firstline.care/api/demo/reset`
8. **Afterwards.** Tell Kyle the database was replaced (F17). `app.firstline.care` keeps answering
   until a phone build with the new address is out (Phase 3). Passkeys and web sessions made on
   the old address stop working; only seeded accounts existed.

### Phase 2: sync on the server (shared with the on-demand admin tools plan)

- [x] `wal_level = logical` on the Coolify postgres (done 15 Dec 2026: the restart took a few
      seconds and the web app carried on without a restart of its own)
- [x] Deploy `docker-compose.powersync.yml`; DNS for the sync address; `PUBLIC_POWERSYNC_URL` so
      `/api/org/profile` advertises it (done 15 Dec 2026 by [the sync steps](./demo-mode-sync-steps.md):
      its own Coolify application `powersync` at `sync.firstline.care`)
- [x] A reset replicates as delete and insert (measured locally, in the sync steps). On the server
      a stream read with the demo's own sync token returned four buckets and 152 operations,
      about 154 kB; the sync container used about 110 MiB idle and the server had 2.2 GiB available
- [ ] Measure RAM with a phone syncing, and run compaction after resets if first downloads grow
      (sync steps, "What a reset does to phones")

**Done when:** a development build pointed at the demo address shows the seeded patients, and
`free -h` on the server still shows headroom.

### Phase 3: phone app (needs an app release)

- [x] **Try the demo** link and demo confirm note on `ServerChoiceScreen.tsx`
- [x] `demoSession()` in `AuthService.ts` feeding the existing sign-in path in `AuthContext.tsx`
- [x] Demo banner and **Leave the demo**; hide sign-up, forgot password, 2FA and passkey entry
      points; skip push registration; show the server's 403 note for blocked actions
- [ ] `pnpm --filter mobile check-types` and `test`; run on a simulator and on a real iPhone
- [ ] Built-in address becomes `demo.firstline.care` (`PRODUCTION_URLS`); once that build is out,
      remove the `app.firstline.care` proxy rule and DNS record (D12)
- [x] Check translation on the phone in the demo (F18); if the models aren't in storage, show
      "Not set up on the demo" there too. Checked 15 Dec 2026: they aren't, and the phone now
      says "Translation models are not set up on the demo."
- [ ] A private reviewer account on the demo server, password kept out of the repository
- [ ] Update `store-review.mdx` with a review-notes template ("tap Try the demo", plus the
      reviewer account as a fallback)

Phase 3 status, 15 Dec 2026 (branch `feat/demo-mode-mobile`, code only, built against the
contract with no demo server to call):

- The three ticked boxes are written and unit-tested. Nothing has run on a simulator or a phone,
  and nothing has talked to a real demo server.
- Box 4: the type check and tests pass (numbers in the
  [testing checklist](./demo-mode-testing.md), "Phase 3 (phone, code only)"). The simulator and
  real-iPhone runs are still to do.
- Box 5: `PRODUCTION_URLS` now points at `demo.firstline.care` (one constant,
  `DEMO_SERVER_URL`). The proxy rule and DNS record for `app.` stay until that build is out.
- Also in this branch: in the demo, file uploads say "Not available in the demo" and send
  nothing (the stopgap before Phase 3B), blocked admin sections show the note, and the
  data-preferences sheet is skipped so sync starts right after entering.
- Still to do: simulator and real-iPhone run, translation check (F18), the reviewer account,
  the store-review page. The phone has no translation system, so the demo wording is English
  only.
- Cases found while building, for the edge-case tables when the branches meet: an install
  signed in to the built-in server moves from `app.` to `demo.` with the update and re-downloads
  its data; a demo server typed in by hand gets the same card and entry as the link; a plain
  sign-out in the demo keeps the demo's data on the phone until **Leave the demo** or the next
  sign-in elsewhere.

Simulator run, 15 Dec 2026 (branch `fix/demo-phone-checks`, against the live demo): entering,
the banner, a note, a chat message, blocked actions, **Leave the demo** and a restart were seen
working on an iPhone 18 Pro simulator, after four small fixes. Two taps reach the Home screen;
the patient dashboard is a third. Results, what is left for a real iPhone, and older faults
found on the way (the chat's message box hides under the keyboard) are in the
[testing checklist](./demo-mode-testing.md), "Phone on a simulator against the live demo".

**Done when:** a fresh install reaches the patient dashboard with data in two taps, airplane mode
still shows the synced patients, and Leave the demo returns to the first screen with an empty
local database.

### Phase 3B: try a photo or voice note without uploading (D10)

Two halves, built at the same time on two branches and merged into `feat/demo-mode`. A ticked
phone box means code and unit tests: nothing has run on a simulator or a phone yet.

- [x] Phone: in demo, the capture paths (chart media camera and gallery, patient chat camera,
      gallery and recorder) keep the file on the device and show it with the "kept on this
      device" label; nothing is queued for upload (`apps/mobile/src/services/demoMedia.ts`)
- [x] Web: the same for the photo picker in chart media and for the photo picker and voice
      recorder in the patient chat, held in the page until reload
      (`lib/demo/tryMedia.ts`, `components/demo/demoMedia.ts`,
      `components/patient-chart/media-gallery/chartPhotoCapture.ts`,
      `components/patient-chart/telegram-messages/view-model/chatMediaSend.ts`)
- [x] Web: **Use a sample** next to those pickers and the recorder, on a demo only
      (`components/demo/DemoSampleRow.tsx`; the two files are in `apps/web/public/assets/demo/`)
- [x] Phone: **Use a sample**, with the same two files bundled in the app
      (`apps/mobile/src/assets/demo/`); it asks for no camera or microphone access
- [x] Web: cleared on reload, on leaving the page and on sign-out. The web has no **Leave the
      demo** button; signing out is leaving. A reset does not clear a visitor's page (D10)
- [x] Phone: cleared on **Leave the demo**, on sign-out and on app restart. A reset does not
      clear a visitor's phone
- [x] Web: a check that no request carrying a file leaves the web app in demo (unit tests on the
      capture paths, a test that keeps the file routes in two files behind the refusal, and a
      recorded browser run), and that the server still refuses one sent by hand
- [x] Phone: the same check for the phone's capture paths, by unit tests only (the upload
      function, `fetch` and the offline queue are not called, online or offline)
- [x] Server: a message saved from JSON on a demo is text only
      (`apps/web/lib/demo/mediaMessages.ts`): staff messages and the patient chat's save route
      refuse a message that names a file, by type or by address
- [ ] Run it on a simulator and on a real iPhone (steps in the testing checklist, "Phase 3B
      (phone, code only)"), and on the web with a real microphone

Phase 3B status, 15 Dec 2026 (both halves merged into `feat/demo-mode`):

- What a visitor sees on the web, and what was checked, is in the
  [testing checklist](./demo-mode-testing.md), "Phase 3B (web)".
- The server gained one thing: the chat's `send-photo` and `send-audio` requests are refused on a
  demo, like the uploads before them. No shape in the contract changed.
- Not done on the web: nothing ran in a Docker-built image or on a real server, and no real
  microphone or camera was used (the testing checklist says what stood in for them).
- The phone keeps the items in memory and captured files in the app's cache folder
  (`Caches/demo-media/`), not in the `media_cache` table (F19): that table lasts across restarts
  and lives in the synced database file. The chart on the phone has no voice recorder, so the
  chart gets a photo only; staff chat voice notes and chart documents stay blocked.
- On the phone, a simulator run on 15 Dec 2026 covered the samples, the photo library, the
  label and playing the bundled voice note (testing checklist, "Phone on a simulator against the
  live demo"). Still unverified: a real camera, the recorder (it could not run on the
  simulator), airplane mode, an iPhone SE, and the Android release path for the sample.

**Done when:** a visitor takes a photo and records a voice note on a real iPhone, sees both in the
chart, and the server's storage holds no new file afterwards. With camera and microphone access
refused, **Use a sample** shows a photo and a voice note the same way.

### Phase 4: for clinicians looking around

- [ ] A few made-up images and one voice note in the seed, stored in object storage
- [ ] Canned patient replies in the simulated chat
- [ ] Enter as **doctor** or **triage nurse** as well as admin
- [ ] A short "things to try" card after entering (dismissable)
- [ ] **Try the demo** on firstline.care (`apps/site`) and a docs page that says what the demo is
      and isn't

**Done when:** a clinician who has never seen Firstline can follow the card through triage, a
note, a prescription and a message without help.

### Later

- Offline demo inside the phone app (option B), if the hosted demo proves fragile in review.
- A bigger server so the demo shows video calls and web translation (Kyle, Q8: not now).
- Video calls and translation on the demo (needs a bigger server).

## Decisions from Kyle

Answered on the question page (board `demo-mode`), 14 Dec 2026.

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Which address is the demo? | `demo.firstline.care`. He plans to retire `app.firstline.care` and wasn't sure what still uses it: see F16 and D12. |
| Q2 | How often to reset? | Every night, and when someone enters after 30 quiet minutes. |
| Q3 | File uploads in the demo? | No uploads. He'd like visitors to be able to try a voice note or see what a photo would look like, without people sharing content or talking to each other: D10, D11, Phase 3B. |
| Q4 | Which roles? | Admin first. Doctor and triage nurse in Phase 4. |
| Q5 | How do reviewers get in? | **Try the demo** in the app, plus a private reviewer account in the review notes. |
| Q6 | An offline demo inside the phone app? | Not now. Look again after the first App Store review. |
| Q7 | Whose name and logo? | A made-up clinic, "Firstline Demo Clinic", with its own logo and colours. |
| Q8 | Video calls and translation in the demo? | Not yet, and no bigger server for it. Translation on the phone itself could be enough (F18). |
| Q9 | When to restart the database for sync? | Any time: there is no live data anywhere (F17). |
| Q10 | Plan in-app account deletion now? | Yes, now, alongside the demo. Its own plan: `account-deletion-plan.md`. |
| Q11 | Two visitors at the same moment can read each other's text until the reset. Close that too? | No, accept it (15 Dec). |
| Q12 | How should trying a photo or voice note work? | Both: the real camera and microphone, kept on the device, plus a **Use a sample** button (15 Dec). |
| Q13 | Sending feedback in the demo? | Default carried out in Phase 1 (not answered by Kyle): feedback as text works; a request that carries a file is refused whole with the demo's 403, in the route, before anything is saved. |
| Q14 | Denying a new signup in the demo? | Default carried out in Phase 1 (not answered by Kyle): it works for people waiting for approval; the route refuses any other account with the demo's 403. Outside a demo the route is unchanged. |

## Open questions

Raised while building Phase 0 (15 Dec 2026). Not on the question page (board `demo-mode`) yet.
Each has a default, so nothing waits. Q13 and Q14 moved to the table above when Phase 1 carried
out their defaults.

| # | Question | Default |
| --- | --- | --- |
| Q15 | Sending a photo to a patient always uses Telegram's own servers, even when `TELEGRAM_BOT_API_URL` names another one (text and audio follow the setting). Kept as it was in Phase 0. Make it follow the setting? | Yes, as its own small fix, not part of the demo. |
| Q16 | `pnpm db:seed-demo` now also writes the `demo_state` row, so any database it filled becomes a demo once `DEMO_MODE=true` is set. Is that the intended second key (D2)? | Yes. Without `DEMO_MODE` the row does nothing. |

## Rules for agents working on this

- pnpm only. Conventional Commits. One phase per branch.
- Migrations are generated (`pnpm db:generate`), listed in `_journal.json`, and the baseline is
  regenerated.
- Nothing about the demo goes into PowerSync sync rules or the mobile schema.
- Every demo check goes through `isDemo()`. No hostname checks, no `NODE_ENV` checks.
- New admin routes must be classified in `lib/demo/policy.ts` in the same PR, and so must any
  route that stores a file (`lib/demo/policy.test.ts` fails otherwise).
- Messages to Telegram go through `callTelegramBotApi()` in `lib/telegram-send.ts`. Nothing else
  names the Bot API or imports the Telegram package.
- An admin section whose routes are all blocked goes into `lib/demo/adminSections.ts` (the
  dashboard shows the note instead of mounting it). A new table goes into `WIPE_TABLES` or
  `KEEP_TABLES` in `lib/demo/resetPlan.ts`. A lookup that uses POST and runs while someone only
  looks around goes into `POSTS_THAT_ONLY_READ` there.
- Change the seed data in `lib/demo/seed.ts`, give each new row an `id: id("<table>", "<key>")`,
  and bump `SEED_VERSION`.
- On the web, a screen that sends a patient photo or a voice note goes through
  `chartPhotoCapture.ts` or `chatMediaSend.ts`, which refuse on a demo before any request
  (`lib/demo/tryMediaBoundary.test.ts` fails otherwise). What a visitor tries is kept with
  `keepDemoMedia()` and shown with `DEMO_MEDIA_LABEL`; it never goes into a request, a cache that
  outlives the page, or browser storage.
- User-facing docs for the demo ship in the phase that makes it live, not before. After moving
  `seed-demo.ts` content, run `node apps/docs/scripts/code-refs.mjs`.
- No credentials for the demo or the reviewer account in the repository.
- Add new edge cases to the tables above in the same PR.
- Rebase on `main` before each phase.

## Coordinating with

- **On-demand admin tools** (`docs/features/on-demand-admin-tools/`): its prerequisite is this
  plan's Phase 2. Whichever starts first does it once. Its tool sections are blocked in demo.
- **Organization sign-in / app invite links**: the first screen and the confirm card are theirs.
  Phase 3 adds a link to that screen and nothing else.
- **Account deletion** (`docs/features/account-deletion-plan.md`, draft): needed for the
  same App Store submission (F15, F20). The demo's accounts are shared, so deletion is blocked in
  demo; classify its routes in `lib/demo/policy.ts` when they exist.
- **Sign-in hardening** (`fix-mobile-auth`): every demo visitor is the same seeded account.
  Anything that ends an account's other sessions (password change, "sign out everywhere") must
  be blocked in demo when that branch merges, or one visitor signs all the others out.
- **`fix-web-image-and-logs`**: carries the same "include proxy.ts in the web image" commit this
  branch cherry-picked. Identical change, so the two merge cleanly.
- **`fix-proxy-static-files`**: merged with this work. `m4a` is in `STATIC_FILE_EXTENSIONS`
  (`lib/publicFiles.ts`) for the sample voice note, and the upload routes it keeps out of the
  proxy's matcher ask the demo policy themselves (`lib/demo/uploadGate.ts`).
- **Branches that carry `app.firstline.care`** (F16): `feat/app-invite-links` and `feat/staff-bot`
  use it in `apps/site`. Whichever merges after Phase 1 points those links at the new address.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Groundwork | Built on `feat/demo-mode` (15 Dec 2026), not merged |
| 1 Web demo | Live at `demo.firstline.care` (15 Dec 2026) |
| 2 Sync on the server | Live at `sync.firstline.care` (15 Dec 2026); no phone has synced against it yet |
| 3 Phone app | Code built on `feat/demo-mode-mobile` and merged into `feat/demo-mode` (15 Dec 2026); not run on a simulator or a phone |
| 3B Try a photo or voice note | Both halves built and merged into `feat/demo-mode` (15 Dec 2026). Web: run in a browser on a local server. Phone: code and unit tests only |
| 4 For clinicians | Not started |

Next task: a phone build for the simulator and real-iPhone checks against the live demo (testing
checklist, "Phase 3" and "Phase 3B (phone, code only)"), then TestFlight. After a build with the
new address is out, remove `app.firstline.care` from the web app's domains and from DNS (D12).
Q15 and Q16 keep their defaults. For a person: try the web demo's photo and voice note
with a real microphone, and read the wording listed in the testing checklist.
