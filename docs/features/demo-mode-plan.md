# Demo: plan

Status: Phase 0 (groundwork) is built on branch `feat/demo-mode`, not merged; nothing a visitor
can see yet. Kyle answered Q1-Q12 on 14 and 15 Dec 2026 (see Decisions). Q13-Q16 are new, each
with a default (Open questions).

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
  `403 { error, demo: true }` both clients can show.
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
| `demo_state` | `id` (always 1), `seed_version`, `seeded_at`, `last_reset_at`, `last_activity_at`, `entries_today`, `entries_day` | Its existence is the marker in D2. |

Checklist for the new table:

- [x] Drizzle schema + generated migration, listed in `_journal.json` (Phase 0; the migration
      number is in the testing checklist, renumber at merge)
- [x] Baseline (`pnpm db:baseline`, `pnpm db:baseline:check`)
- [x] Not in PowerSync sync rules or the mobile schema
- [x] Excluded from admin backups and restore previews (the backup lists are allow-lists; a test
      fails if `demo_state` appears in one)
- [x] "Clear Test Data" doesn't touch it (no foreign keys)
- [ ] Reset leaves it in place (Phase 1, with the reset)

Who writes the row: `pnpm db:seed-demo`, in the same transaction as the data, and only because the
script has just checked the database was empty. The reset will update it.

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
  → one transaction: empty the "wipe" tables, seed again with the same ids
  → update demo_state
Phones pick the change up through sync. Web pages get it on next load.
```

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
| Photos, voice notes, documents | Try it, kept on the device, never uploaded (Phase 3B). Until then: "Not available in the demo" | D10 |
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
| `DEMO_MODE=true` set on a real server | No `demo_state` row: every demo feature stays off, a warning is logged, the setup checklist shows it | 1 |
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
| Camera or microphone permission refused | Same message as outside the demo | 3B |
| Visitor is signed in to their organization and taps Try the demo | Not offered: the link shows only on the first screen, and the existing "unsent changes" guard runs on any switch | 3 |
| Push permission prompt in the demo | Not asked; device registration is skipped in demo | 3 |
| Passkey button | Hidden in demo. `isFirstlineCloud()` in `LoginScreen.tsx` would otherwise show it on a `firstline.care` address | 3 |
| Deep links (`firstline://connect`, `/go/<id>`) pointing at the demo | Work as for any server; `/go` ids survive resets only for seeded records | 3 |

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

- [ ] Turn `DemoBlockedError` (thrown by `storageService.upload()`) into the contract's 403 where
      routes catch upload errors; move the four Telegram-package senders onto `lib/telegram-send.ts`
- [ ] `lib/demo/reset.ts`, `POST /api/demo/reset` (service key), reset-on-entry, the table-list test
- [ ] `demo` field in `/api/org/profile`; `POST /api/demo/session`; NextAuth "demo" provider in
      `lib/auth.ts`; rate limit
- [ ] Policy enforced in `apps/web/proxy.ts`; `noindex` header
- [ ] **Enter the demo** card on `app/auth/login`; banner in `app/ClientLayout.tsx`; "Not
      available in the demo" note in the blocked admin sections (`components/adminDashboard`)
- [ ] Simulated Telegram send (D9)
- [ ] Deploy: DNS for `demo.firstline.care`; the web app answers on `demo.` and `app.`; its
      settings move to `demo.` (F16) and it is rebuilt; `DEMO_MODE=true`; the database is emptied
      and seeded fresh (F17); made-up organization "Firstline Demo Clinic" with logo and colours;
      nightly scheduled task in Coolify
- [ ] Browser pass over every admin section as the demo admin

**Done when:** in a private browser window, `demo.firstline.care` leads to the admin dashboard in
one click; each blocked action shows the note and changes nothing; after `POST /api/demo/reset` a
deleted patient is back and the session still works.

### Phase 2: sync on the server (shared with the on-demand admin tools plan)

- [ ] `wal_level = logical` on the Coolify postgres (about a minute of downtime; no need to ask
      first, F17; tell Kyle when it's done)
- [ ] Deploy `docker-compose.powersync.yml`; DNS for the sync address; `PUBLIC_POWERSYNC_URL` so
      `/api/org/profile` advertises it
- [ ] Measure RAM with one phone syncing; confirm how a reset replicates (delete vs truncate)

**Done when:** a development build pointed at the demo address shows the seeded patients, and
`free -h` on the server still shows headroom.

### Phase 3: phone app (needs an app release)

- [ ] **Try the demo** link and demo confirm note on `ServerChoiceScreen.tsx`
- [ ] `demoSession()` in `AuthService.ts` feeding the existing sign-in path in `AuthContext.tsx`
- [ ] Demo banner and **Leave the demo**; hide sign-up, forgot password, 2FA and passkey entry
      points; skip push registration; show the server's 403 note for blocked actions
- [ ] `pnpm --filter mobile check-types` and `test`; run on a simulator and on a real iPhone
- [ ] Built-in address becomes `demo.firstline.care` (`PRODUCTION_URLS`); once that build is out,
      remove the `app.firstline.care` proxy rule and DNS record (D12)
- [ ] Check translation on the phone in the demo (F18); if the models aren't in storage, show
      "Not set up on the demo" there too
- [ ] A private reviewer account on the demo server, password kept out of the repository
- [ ] Update `store-review.mdx` with a review-notes template ("tap Try the demo", plus the
      reviewer account as a fallback)

**Done when:** a fresh install reaches the patient dashboard with data in two taps, airplane mode
still shows the synced patients, and Leave the demo returns to the first screen with an empty
local database.

### Phase 3B: try a photo or voice note without uploading (D10)

- [ ] Phone: in demo, the capture paths (`PatientMediaService.ts`, `MediaService.ts`, the chat
      media hooks under `components/patient-chart/messaging/hooks`) keep the file on the device
      and show it with the "kept on this device" label; nothing is queued for upload
- [ ] Web: the same for the photo and voice-note pickers, held in the page until reload
- [ ] **Use a sample** on both clients: one made-up photo and one made-up voice note bundled with
      each app, small, with nothing that looks like a real patient
- [ ] Cleared on **Leave the demo** and on reset
- [ ] A check that no request carrying a file leaves either client in demo, and that the server
      still refuses one sent by hand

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

## Open questions

Raised while building Phase 0 (15 Dec 2026). Not on the question page (board `demo-mode`) yet.
Each has a default, so nothing waits.

| # | Question | Default |
| --- | --- | --- |
| Q13 | Sending feedback is blocked in the demo, because the same request can carry attached files. D11 expects feedback to work. Allow it? | Yes, in Phase 1: let the text through and refuse only the file. Blocked until then. |
| Q14 | Denying a new signup is blocked in the demo: the route accepts any user id, so a visitor could deny the demo's own accounts. Allow it for people waiting for approval only? | Yes, in Phase 1, with that check in the route. Blocked until then. |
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
- Change the seed data in `lib/demo/seed.ts`, give each new row an `id: id("<table>", "<key>")`,
  and bump `SEED_VERSION`.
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
- **Branches that carry `app.firstline.care`** (F16): `feat/app-invite-links` and `feat/staff-bot`
  use it in `apps/site`. Whichever merges after Phase 1 points those links at the new address.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Groundwork | Built on `feat/demo-mode` (15 Dec 2026), not merged |
| 1 Web demo | Not started |
| 2 Sync on the server | Not started |
| 3 Phone app | Not started |
| 3B Try a photo or voice note | Not started |
| 4 For clinicians | Not started |

Next task: Phase 1 (web demo), starting with `lib/demo/reset.ts` and the policy in `proxy.ts`.
No open question blocks it; Q13 and Q14 have defaults that Phase 1 carries out.
