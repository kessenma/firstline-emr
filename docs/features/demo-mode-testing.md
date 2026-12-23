# Demo: testing checklist

Kept next to [the plan](./demo-mode-plan.md). Each phase appends to it in its docs commit.

## Baseline before any change (15 Dec 2026, `main` at 72f3303)

| Check | Result |
| --- | --- |
| `pnpm check-types` in `apps/web` | 1 error, already there (`scripts/migrate-license-keys.ts`) |
| `pnpm test` in `apps/web` | 119 pass, 0 fail |
| `pnpm test` in `packages/shared` | 42 pass, 0 fail |

## Checked automatically

(each phase adds a table: what, how, result)

### Phase 0 (15 Dec 2026, branch `feat/demo-mode`)

Phase 0 changes nothing for a server without `DEMO_MODE`. The checks below are about that, and
about the seed writing the same ids every time.

| What | How | Result |
| --- | --- | --- |
| Types | `pnpm check-types` in `apps/web`, before every commit | 1 error, the one from the baseline |
| Unit tests, web | `pnpm test` in `apps/web` | 178 pass, 0 fail, 22 files (119 before; 59 new) |
| Unit tests, shared | `pnpm test` in `packages/shared` | 47 pass, 0 fail |
| Migration is only the new table | Read `0053_demo_state.sql`; `drizzle-kit generate` again | One `CREATE TABLE`; "No schema changes" |
| Baseline | `pnpm db:baseline:check` | Current, covers `0053_demo_state` |
| Migration on an existing database | Deploy gate (`check-migrations.ts --apply`) on a database seeded at 0052 | "No risky statements", applied, data untouched |
| Migration on an empty database | Same gate on an empty database | Baseline installed through 0053; a second row in `demo_state` is refused |
| Seed gives the same data as before | Old script on a fresh database first (the reference), then the new one; exact row count per table | Equal in all 72 tables (136 rows in 24 of them) |
| Same rows, not just counts | Data dumps of both, with ids, times and password hashes masked, sorted and diffed | 136 rows, 0 differing lines |
| Same ids on every seed | Two fresh databases; primary keys of every table dumped in order and diffed | 73 tables, 137 rows, 0 differences. Control against the old seeder: 271 differing lines |
| Ids match wherever they are used | Full data dumps of the two, ids kept, times and hashes masked | 136 rows, 0 differing lines |
| Script output | Console output of old and new script diffed | Identical |
| Seeding a database with data is refused | Script run again on a seeded database | "Database isn't empty", exit 1, row count unchanged |
| The other refusals | `NODE_ENV=production`; a non-local host in `DATABASE_URL` | Both refused, nothing written |
| Script password still signs in | `bcryptjs` compare against the stored hashes | 10 of 10 accounts accept `firstline-demo`, 10 of 10 refuse a wrong one |
| `DEMO_PASSWORD` | Seed with it set | Used for all 10 accounts, printed as `$DEMO_PASSWORD`, the default no longer works |
| Random password mode | `seedDemo(tx, { password: { mode: "random" } })` on a fresh database | 10 different hashes, none accepts `firstline-demo`, nothing logged or returned, ids equal to the other databases |
| `isDemo()` without the switch | Real run with the database unreachable | `false` in 0 ms, no query, no warning |
| Switch on, no marker | Real run on a migrated, unseeded database, called 3 times | `false` each time, one warning |
| Switch on, marker added, then removed | Same database, cache cleared between | `true`, then `false` |
| Switch on, database unreachable | Real run | `false`, no throw |
| Switch on, database filled by the seed script | Real run | `true`; with the switch unset again: `false` |
| Senders unchanged without the switch | `lib/demo/senders.test.ts`: email, Telegram, push, VoIP push and storage run with the network replaced by a recorder | Same requests as before the guards, and the marker is never looked up |
| Senders silent on a demo | Same file, switch on and marker present | No request leaves; email and Telegram report success, an upload is refused with the contract's 403 body |
| Switch alone changes no sender | Same file, switch on, no marker | Requests leave as on a real server, one warning |
| Classification test bites | A throwaway admin route, and a throwaway route that stores a file, added and removed | 2 tests fail with them, 15 pass without |
| Telegram boundary test bites | A stray Bot API address, a fifth file importing the Telegram package, a listed file without its guard | 1 test fails each time, 4 pass after |
| Other branches' seeder edits survive the move | `git merge-tree`: a branch that edits the old script merges the rename commit, then the tip | No conflicts, both edits arrive in `lib/demo/seed.ts`. Merging the tip directly conflicts |
| Docs references | `node apps/docs/scripts/code-refs.mjs` | 109 references in 26 pages resolve |
| Commit messages | `commitlint --from origin/main --to HEAD` | Clean |

### Phase 1 (15 Dec 2026, branch `feat/demo-mode`)

Phase 1 makes a server with both keys a demo. The checks are about three things: a demo refuses
what it should and nothing leaves it; a reset puts back exactly the seed; and a server without
`DEMO_MODE` is the server it was. Nothing was deployed: every run below is local.

| What | How | Result |
| --- | --- | --- |
| Types | `pnpm check-types` in `apps/web`, before every commit | 1 error, the one from the baseline |
| Unit tests, web | `pnpm test` in `apps/web` | 265 pass, 0 fail, 30 files (178 before; 87 new) |
| Unit tests, shared | `pnpm test` in `packages/shared` | 47 pass, 0 fail |
| Every table is emptied or kept on purpose | `lib/demo/resetPlan.test.ts` against the Drizzle schema | 73 tables: 70 emptied, 3 kept (`demo_state`, `icd10_codes`, `cpt_codes`), none in both, none in neither |
| No kept table points at an emptied one | Same file, foreign keys read from the baseline (93) | None. The reset checks again against the live database before it deletes |
| Delete order | `planWipeOrder` on the baseline's foreign keys | Children first for all 93; a cycle is refused by name |
| Phone sign-in answer unchanged | The route before and after the shared builder, same requests, bodies compared byte for byte | 6 of 6 equal (2 accounts: signed in, wrong password, missing field) |
| Migration is only the new column | Read `0054_demo_state_last_write.sql`; `drizzle-kit generate` again | One `ALTER TABLE … ADD COLUMN`; "No schema changes" |
| Baseline | `pnpm db:baseline:check` | Current, covers `0054_demo_state_last_write` |
| Migration on a database that is already a demo | Deploy gate (`check-migrations.ts --apply`) on a seeded demo database at 0053 | "No risky statements", applied, marker and data untouched |
| End to end, dev server | A script against a fresh database and `next dev`: 11 steps (below), run twice in a row on two fresh databases | 153 of 153 checks, 11 of 11 steps, both runs |
| Production build | `next build` as the Dockerfile runs it, then `bun server.js` on the standalone output, `DEMO_MODE` on and then unset on the same database | 32 of 32 checks in 4 steps. The proxy is built for the Node.js runtime (`functions-config-manifest.json`), reads the marker, blocks straight after the first seed, and records changes |
| Deploy steps | A database like the server's (old seed data, no marker, ids the seed doesn't know); both ways of step 5, the health list, the scheduled command | 23 of 23 checks. Both ways end with the same ids in every table; migration bookkeeping and code lists untouched |
| Browser, every admin section | Local browser on the dev server, entered through the card; each of the 26 sections opened in light and in dark | 10 show the note and send no request; 16 load with no failed request and no error message |
| Browser, the rest | Sign-in page, one-click entry, banner, a chart, a chat message, refused actions | Listed under "Browser pass" below |
| Docs references | `node apps/docs/scripts/code-refs.mjs` | 109 references in 26 pages resolve |
| Commit messages | `commitlint --from origin/main --to HEAD` | Clean |

The 11 steps of the end-to-end run, `DEMO_MODE=true` unless said:

| Step | Checks |
| --- | --- |
| Switch on, no marker: nothing about the demo is on | 4 |
| First seed refused when users exist and there is no marker (409, tables named, nothing changed); 401 without the key | 7 |
| Empty database + reset call = first seed; profile has `demo`; "Firstline Demo Clinic"; `noindex` | 9 |
| `/api/demo/session` answers what `/api/auth/mobile-login` answers (keys and their order); the token works; web sign-in through the "demo" provider; entering is not a change | 20 |
| 23 blocked requests answer the contract's 403 with `noindex`: create user, admin add and remove, backups, server setup and report, organization save, three uploads, sign-up, password reset, authenticator and passkey setup, an unknown admin route, feedback with a file, denying anyone but a waiting signup. Row counts equal in all 73 tables before and after | 52 |
| Allowed things work: create a patient, write a note, approve a waiting signup, feedback as text, a chat message (stored, shown in the thread), an announcement, Clear Test Data | 9 |
| Nothing left the server: mail, Telegram and push addresses point at a local stand-in that logs requests | 2 (0 requests) |
| Reset: the deleted patient is back with its id, the visitor's rows are gone, primary keys equal the first seed in all 72 tables (140 rows), old token and old web session still work, reviewer account recreated; a second call answers `clean` and writes nothing | 17 |
| Two resets at once | 3 (one ran, one `locked`) |
| Reset on entry: after 31 quiet minutes with a change; not twice in 30 minutes; not while someone is active; forced by a different seed version; not when nothing was changed; after 21 hours even when nothing was changed | 16 |
| `DEMO_MODE` unset, same database with its marker: session and reset 404, no `demo` key, no `noindex`, the "demo" sign-in gone, blocked routes reach their own checks. Control: the same chat message now reaches the Telegram stand-in | 14 |

One reset, measured with Postgres's row counters on a database with 167 rows (the seed's 140 plus
a visitor's): 166 deleted, 140 inserted, 8 updated. With nothing to undo: 0.

Browser pass (screenshots were kept outside the repository; the list went to the lead):

- Sign-in page: the card above the form, no sign-up and no forgot-password link, banner on top.
  Light and dark.
- **Enter the demo**: one click, lands on the patient dashboard as the seeded admin, banner on.
- A visit that only looks (home, dashboard, a chart, messages, notifications, profile, admin):
  `last_write_at` stays unset, so the next reset call answers `clean`.
- A chart, and a message typed into the patient chat: shown as sent in the thread, stored, and
  no request reached the Telegram stand-in.
- Refused actions: **Set Up Authenticator**, **Add Passkey** and a profile photo each show
  "Not available in the demo" (the banner turns dark with the server's message for six seconds;
  the photo dialog also shows it in place). No sign-out, no crash.
- Admin, Notifications: the two push parts show the note instead of a raw "403 Forbidden".

Not checked in Phase 1:

- Anything on a real server: no DNS, no deploy, no Coolify scheduled task, no image built by
  Docker. The standalone build was run with `bun server.js` on a Mac, not inside the image; the
  deploy steps include the one-line check that the proxy is in the image.
- The sync service. The reset was written for it (DELETE, one transaction, no dropped tables,
  skipped when there is nothing to undo), and the lead's measurements with the real service were
  made on a seeded database from this branch, not by these runs.
- The docs site build (`pnpm build` in `apps/docs`). One table row was added; the reference check
  ran.
- Feedback with a file from the feedback form in the browser (checked by request only).
- Two server processes sharing one database. The change mark repeats at most once a minute for
  that case; only one process was ever run.

To run it again: `~/.hermes/cache/scratch/demo-w2/` on the build machine holds `e2e.py` (the
end-to-end run), `standalone-proof.py`, `deploy-rehearsal.py` and the scripts they call. They
need a throwaway Postgres and made-up settings, and take about four minutes each.

Notes for the merge:

- Phase 1 added **0054** (`0054_demo_state_last_write`): same renumbering as 0053 below.
- The migration got number **0053** (`0053_demo_state`). Other open branches also hold 0053 and
  0054: renumber at merge by regenerating, not by hand.
- Bring another branch's edits to the seeder across in two steps: merge the commit "move the demo
  seed data into lib/demo/seed.ts" first, then the rest of this branch. Then bump `SEED_VERSION`.

Not checked in Phase 0:

- A production build. `lib/demo/seed.ts` imports only what the app already uses (`bcryptjs`,
  `drizzle-orm`, `@/db/schema`, `@/data`), but no standalone image was built to confirm it.
- The three moved Telegram routes over HTTP with a signed-in session. The sender they now call is
  tested; the routes themselves were read and type-checked.
- Any real email, Telegram message, push or upload. Nothing was sent anywhere.

To run the database checks again: an empty throwaway Postgres, `bun scripts/check-migrations.ts
--apply` and `bun scripts/seed-demo.ts` in `apps/web` (twice, into two databases), then compare
`select id from <table> order by 1` for every table.

### Phase 3B (web) (15 Dec 2026, branch `feat/demo-try-media-web`)

On a demo, a visitor can try a patient photo or a voice note on the web. It is shown in the page
with the words "Demo: kept on this device, not uploaded" and no file is sent. The checks are about
three things: nothing carrying a file leaves the browser on a demo; the items are gone after a
reload or a sign-out; and a server without `DEMO_MODE` makes the requests it made before. Every
run below is local: a dev server (`next dev`) on a throwaway Postgres, with a small local stand-in
for file storage that logs each request. Nothing was deployed and no image was built.

| What | How | Result |
| --- | --- | --- |
| Types | `pnpm check-types` in `apps/web` | 1 error, the one from the baseline |
| Unit tests, web | `pnpm test` in `apps/web` | 336 pass, 0 fail, 40 files (294 in 34 files before; 42 new in 6 files) |
| Unit tests, shared | `pnpm test` in `packages/shared` | 47 pass, 0 fail (nothing in `packages/shared` changed) |
| Commit messages | `commitlint --from 6eeafcdc --to HEAD` | Passes |
| No request on a demo, chart photo | `chartPhotoCapture.test.ts`: `fetch` replaced by a recorder | A picture is kept, 0 requests. A PDF is refused in place, 0 requests. The upload function refuses on its own when told it is a demo |
| No request on a demo, chat photo and voice note | `chatMediaSend.test.ts`, same recorder | Kept, 0 requests, nothing added to the server's message list. The functions that post a file or a media message each refuse on their own |
| Same requests on an organization's server | The same two files | Chart: one `POST …/upload-photo`, a form with one part `file`. Chat: `upload-photo` or `upload-audio` (form parts `file`, `telegramChatId`, and `duration` for audio), then `send-photo` or `send-audio` with the same JSON as before |
| File routes stay behind the refusal | `lib/demo/tryMediaBoundary.test.ts` reads the client sources | Only the two sender files name those routes, and each `fetch` in them comes after the refusal. A throwaway file that posted to `upload-photo` from elsewhere made the test fail; it was removed |
| The store | `lib/demo/tryMedia.test.ts` | Items are kept per chart or chat as object URLs; removing or clearing frees them; the newest 24 are kept; an item for a patient that no longer exists breaks nothing |
| **Use a sample** exists only on a demo | `DemoSampleRow.test.ts`, rendered with and without a demo profile | Renders nothing without one |
| The sample files | `tryMedia.test.ts` | Both are in `public/assets/demo/`, under 80 kB, a JPEG and an MP4 audio file |
| The demo refuses `send-photo` and `send-audio` | `lib/demo/policy.test.ts`, and both requests by hand with a demo session | 403 with the contract's body; a text message still goes through |

In a browser (Chromium, driven by a script; every `fetch`, `XMLHttpRequest`, `sendBeacon` and
WebSocket in the page was recorded with a description of its body), demo on, signed in through
**Enter the demo**, in light and in dark:

| Path | What was done | Seen |
| --- | --- | --- |
| Chart, Media, Patient Media | **Use a sample** | The made-up photo in the grid with the label |
| Same box | The sample JPEG and a PDF picked through the file input, then **Upload All** | The photo in the grid with the label; the PDF stays in the queue with "Not available in the demo" |
| Same box | Opened a kept photo | The viewer shows it (1200 px wide, "2 of 2") with the label |
| Chart, Messaging | **Use a sample photo**, **Use a sample voice note** | Both in the thread with the label |
| Same thread | Played the sample voice note | The button turns to Pause, the position moves, it ends, the length reads 0:08 |
| Same thread | The sample JPEG picked through the photo input | In the thread with the label |
| Same thread | A recording, with a stand-in microphone (see below) | In the thread with the label |
| Same thread | Recording with the microphone refused | Nothing is recorded, as outside the demo; **Use a sample voice note** then adds one |
| Chart, Media, Telegram Media | Looked for the chat's kept photos, opened one | Shown with the label, in the grid and in the viewer |
| Messages page, the same chat (`/messages/<chat>`), reached without a page load | Looked at the thread | The same kept items, with the label |

Across those runs: 0 requests with a file, a binary body, a `data:` or a `blob:` address in the
body, and 0 requests to an upload or send route. The server's log for the light run shows three
POST requests: `/api/auth/callback/demo`, `/api/demo/reset` and
`/api/telegram/unread-messages/batch`. The storage stand-in received 0 requests, nothing left the machine, and `patient_media`,
`telegram_messages` (all, and those with a file) and `internal_messages` held the same counts
before and after (0, 13, 0, 0).

Cleared:

- After a reload: no kept item in the chart, the chat or the gallery; the media box reads "No
  files uploaded yet".
- After **Sign Out** from the menu and **Enter the demo** again: none (signing out loads a new
  page).
- Not seen in a browser, and not tested as a whole: clearing when the session ends without a page
  load (`DemoMediaSession`), and a page the browser keeps for its Back button (the `pagehide`
  listener in `components/demo/demoMedia.ts`). Both call the store's `clear()`, which is tested.

By hand, with a demo session: a file posted to the chart's `upload-photo` and to the chat's
`upload-photo` and `upload-audio` each got `403 {"error":"Not available in the demo","demo":true,
"code":"demo_blocked"}`.

With `DEMO_MODE` unset, same database, server restarted:

| What | How | Result |
| --- | --- | --- |
| No **Use a sample**, no label, no banner | Chart with every section open and the chat's options open, and Telegram Media (light and dark); the Messages page's patient chat with its options open (light) | None found: no button, no "kept on this device" text, no demo element |
| Same requests as before the change | The same three actions (chart photo, chat photo, chat recording) recorded on the commit before this branch and on this branch, then compared by a script | Identical: 1 write for the chart, 4 for the chat, same addresses, form parts, JSON and answers; the reads are the same set. Only the time in the stored file's name and the recording's size (51,025 and 51,992 bytes) differ |
| Files reach storage as before | The storage stand-in's log | The photo and its thumbnail for the chart; the photo, its thumbnail and the recording for the chat |

In both off runs `send-photo` and `send-audio` answered 500: the test setup has no Telegram token,
so the server stops before calling Telegram. The request the browser makes is what was compared.

Not checked in Phase 3B (web):

- A real microphone. The browser had none; `getUserMedia` was replaced in the page by a generated
  tone, so the recorder, its conversion and what happens to the result ran, but no browser
  permission prompt was shown or refused. "Refused" was the stand-in rejecting the request.
- A real camera. The web app has no camera screen for patient photos: both entry points are file
  inputs. They were filled by the script; the system file picker was not opened.
- The chat window that opens from the Patient Dashboard's chat column. It mounts the same thread
  component as the Messages page; it was read, not opened.
- Safari and Firefox. Chromium only.
- A production build or a Docker image. `apps/web/Dockerfile` copies `apps/web/public` as a whole
  into the build and then into the final image, which is how the two sample files get there; no
  image was built to confirm it.

For a person to check on the web (after the items under "For a person to check" below):

1. Enter the demo, open a patient's chart, Media, Patient Media. **Use a sample** shows a photo
   marked "Demo: kept on this device, not uploaded". Pick a photo of your own: the same.
2. Messaging: record a few seconds with a real microphone. It appears in the thread, marked, and
   plays. Refuse the microphone in the browser and try **Use a sample voice note**.
3. Reload the page: all of them are gone.
4. Read the wording once: the label, "Use a sample", "Use a sample photo", "Use a sample voice
   note", and "The sample could not be loaded. Try again."

## For a person to check

(only what an agent can't: a real third-party account, wording, how it feels)

- [ ] Wording of the new `DEMO_MODE` line where server settings are listed (the admin dashboard's
      Server setup section reads this list): "Only for a public demo server that holds made-up patients. Leave it unset
      on your server; on its own it changes nothing." Text in
      `packages/shared/src/server-config/registry.ts`.
- [ ] Wording on the sign-in page of a demo: "Look around the demo", "No account needed. You come
      in as an admin of a made-up clinic and can open everything.", button **Enter the demo**.
      `apps/web/components/demo/EnterDemoCard.tsx`
- [ ] Wording of the note in a section the demo doesn't run, and the one line on what each of the
      10 sections and 2 parts does. `apps/web/lib/demo/adminSections.ts`,
      `components/adminDashboard/shared/DemoBlockedSection.tsx`
- [ ] The banner: thin, grey, on every page, and dark for six seconds with "Not available in the
      demo. Nothing was changed." when something is refused. Is it visible enough, or too much?
- [ ] Colours of "Firstline Demo Clinic" (teal `#0f766e`, amber `#b45309`) and the short name
      "Demo Clinic". `DEMO_ORGANIZATION` in `apps/web/lib/demo/seed.ts`
- [ ] Twenty hours before untouched data is reset anyway, and 30 quiet minutes before a visitor
      gets fresh data: right for how the demo will be shown?
- [ ] After the deploy: the reviewer account signs in on the real address, and the nightly task
      shows up in Coolify's task log with `200`.
- [x] The agent notes are in the CLAUDE.md files (15 Dec 2026).

## Found along the way (not fixed)

(one line each, with the path)

- Sending a photo to a patient ignores `TELEGRAM_BOT_API_URL` and always uses Telegram's own
  servers; text and audio follow the setting. Kept as it was (plan Q15).
  `apps/web/app/api/telegram-thread/[telegramChatId]/send-photo/route.ts`
- Four places still send through the `node-telegram-bot-api` package rather than
  `lib/telegram-send.ts`. Each has a demo guard; they were left as they are in Phase 1.
  `apps/web/utils/telegram/signupConfirmation.ts`, `utils/telegram/sendPatientDeletionMessage.ts`,
  `app/api/telegram-thread/new-thread/route.ts`,
  `app/api/telegram-thread/[telegramChatId]/new-patient/route.ts`
- Under `bun test`, importing `node-telegram-bot-api` makes later imports load fresh copies of
  every module. Tests that need those helpers run them in a child process.
  `apps/web/lib/demo/senders.test.ts`
- The notifications server (Go) has no demo check. The demo doesn't run it today.
  `apps/notifications-server/`
- The plan counts 302 API routes; the walk in `lib/demo/policy.test.ts` finds 304 (81 under
  `/api/admin`, as planned).
- `main`'s web image doesn't copy `proxy.ts`, so its redirects (and, with this branch, the demo
  policy) don't run in the image. The fix is on `fix-web-image-and-logs`; this branch
  cherry-picked it. `apps/web/Dockerfile`
- 72 of the 190 route files that change data don't use the session check in `lib/dal.ts` (their
  own check, `getServerSession`, `requireAdmin`, or none because they are public). A demo's
  "someone is active" time is recorded only by the ones that do; the "something changed" time is
  recorded in the proxy for that reason. `apps/web/lib/dal.ts`, `apps/web/app/api/`
- **Set Up Authenticator** and **Add Passkey** sit inside the profile form without
  `type="button"`, so a click also submits the form and logs "Validation failed".
  `apps/web/components/user-profile/UserProfileView.tsx`
- With no translation service (the demo server runs none), `/api/translate` answers 500 and the
  chat's "Translate to Arabic?" dialog shows the untranslated text as the translation.
  `apps/web/app/api/translate/route.ts`
- The chat shows large empty circles where sender pictures would be; no pictures are seeded.
- A chart's top buttons (Care Team, Send to Chat, Export PDF) slide under the fixed header
  icons when the page is scrolled. `apps/web/components/patient-chart/`
- The demo's entry limit and the forgot-password limit count per address in memory, in one
  process: a restart clears them. `apps/web/lib/auth-db-helpers.ts`

## Phase 3 (phone, code only)

Branch `feat/demo-mode-mobile`, 15 Dec 2026. Built against [the contract](./demo-mode-contract.md)
with unit tests and fakes. No demo server existed, so nothing here was checked against one, and
nothing ran on a simulator or a phone.

| Check | Before (2c691b4) | After |
| --- | --- | --- |
| `pnpm check-types` in `apps/mobile` | 0 errors | 0 errors, also at each of the 10 commits |
| `pnpm test` in `apps/mobile` | 17 suites: 13 pass, 4 fail. 211 tests: 207 pass, 4 fail | 28 suites: 24 pass, 4 fail. 276 tests: 272 pass, 4 fail |
| The 4 failing suites | `App`, `AdminContext`, `SharedComponents`, `adminApi` (old mock problems) | The same 4, same failures |
| `eslint` on the 57 files touched | 2 errors (`LoginScreen.tsx`, already there) | The same 2 errors. 5 more `no-void` warnings, in the style the files already use |
| `pnpm test` in `packages/shared` | 47 pass | 47 pass |
| `commitlint --from 2c691b48 --to HEAD` | | Passes |

What the 65 new tests cover (11 new files, all next to the code):

| Area | File | Checks |
| --- | --- | --- |
| Profile to "is a demo" | `utils/__tests__/orgProfile.test.ts`, `services/__tests__/OrgProfileService.demo.test.ts` | A missing, null or malformed `demo` is not a demo (older servers); the flag belongs to the active server, survives the cache, follows the next fetch, and stays when the server can't be reached |
| Built-in address | `config/__tests__/demoServer.test.ts` | One constant; new installs point at it; forgetting the active server asks for an address again and keeps the other recent servers |
| Entering | `services/__tests__/AuthService.demo.test.ts` | Success stores exactly what a password sign-in stores; 404, 429, network error, the 20 s limit, a refused role, an answer that isn't a full sign-in |
| Leaving | `services/__tests__/DemoService.test.ts` | Forget the server, sign out, then the `LocalDataGuard` clearing step; still clears when sign-out fails |
| The 403 is not a sign-out | `services/__tests__/api.demo.test.ts`, `services/api/__tests__/BaseApiService.demo.test.ts`, `utils/admin/__tests__/adminApi.demo.test.ts`, `utils/__tests__/demoBlocked.test.ts` | Each client passes on the server's text and clears nothing; an ordinary 403 and a 401 behave as before |
| Push | `services/__tests__/PushNotificationService.demo.test.ts` | No permission prompt, no token request, no registration in the demo; unchanged elsewhere |
| Uploads | `services/__tests__/demoUploads.test.ts` | A request carrying a file is never sent in the demo and is answered with the demo's 403; text-only forms and every other server pass through |
| Admin note | `utils/__tests__/demoAdminSections.test.ts` | Every blocked id is a real dashboard section |

### Still needs a simulator or a phone

Run on a simulator on 15 Dec 2026: see
[Phone on a simulator against the live demo](#phone-on-a-simulator-against-the-live-demo-15-dec-2026)
for how and for what was seen. A ticked box was seen working there (after the fixes that
section lists); the rest is still to do.

- [x] Fresh install: **Try the demo**, **Continue**, and the patient dashboard shows the seeded
      patients. Two taps reach the signed-in Home screen; the patient dashboard is a third tap.
- [ ] The banner on every tab, on an iPhone with a notch and on an iPhone SE, light and dark, large
      text: nothing hidden under it, no doubled gap at the top, bottom sheets and full-screen
      viewers still usable. Done on an iPhone 18 Pro simulator (light, dark, large text; bottom
      sheets needed a fix). **Still to do: an iPhone SE.**
- [x] **Leave the demo**: back on "Your organization's address", the demo gone from Recent, the
      local database empty.
- [ ] After leaving, an organization's address still works. Not tried: no other server was used.
- [ ] **Sign in with an account instead** with the reviewer account, then sign out: the demo's
      sign-in screen offers **Enter the demo** and doesn't enter by itself. The reviewer account
      was not used. Seen without it: the form, a wrong password, and **Back to the demo**.
- [ ] The demo server switched off: **Try the demo** shows "The demo is unavailable right now. Try
      again later." and the address form is unchanged. (Needs the server off; not tried on the
      live demo.)
- [ ] A server that isn't a demo, and one without `demo` in its profile (an older build): no
      banner, sign-up, forgot password, push prompt and uploads as today.
- [x] No push permission prompt after entering the demo. (The Settings device registration row
      was not looked at.)
- [x] Picking a document says "Not available in the demo"; the server's storage holds no new
      file. Photos and voice notes are tried on the phone since Phase 3B (below).
- [x] A blocked admin section shows the note (one opened: Create New User); a blocked action in an
      open section (deny a user) shows the server's message and the visitor stays signed in.
      Deleting a stored file was not tried.
- [ ] An install signed in to the built-in server before this build, updated in place: it now
      talks to `demo.firstline.care`, shows the banner, and re-downloads its data once.
- [ ] Airplane mode in the demo still shows the synced patients (the plan's "Done when"). **Needs
      a real iPhone:** the simulator uses the Mac's network.
- [ ] Android: the banner clears the status bar.

### Found on the phone side (not fixed)

- `apps/mobile/src/services/powersync/PowerSyncService.ts` (`uploadData`): when every change in a
  batch is refused, the batch is retried without end; when some succeed, the refused ones are
  dropped. After a demo reset, an edit to a record that no longer exists could hold up later
  uploads until the visitor leaves the demo. The plan's reset table asks to confirm this; it
  isn't confirmed.
- `apps/mobile/src/services/GoLinkService.ts`: any 403 for a notice link reads "This notice was
  sent to a different account", a demo block included.
- `apps/mobile/src/utils/serverAddress.ts` (`isFirstlineCloud`): matches `https://firstline.care`
  only, so the passkey button never showed on `demo.firstline.care`. The demo check was added
  anyway.
- `apps/mobile/src/components/patient-chart/media-gallery/hooks/useMediaUpload.ts`: a chart photo
  taken offline is queued as `upload_patient_photo`; no code that sends that queue entry was
  found. Not checked on a device.
- `apps/mobile/src/components/admin/AdminDashboardView.tsx`: the section titled "Telegram Bot
  Settings" (`patientIntake`) is left open in the demo, because the plan lists patient intake
  settings as allowed. If the server blocks it, it shows the server's message.
- `apps/mobile/src/utils/admin/__tests__/adminApi.test.ts` and three other old suites fail for
  mock reasons unrelated to the demo.
- The admin sections' own forms are not unit-tested with a 403; only the clients under them are.

## Phase 3B (phone, code only)

Branch `feat/demo-try-media-mobile`, 15 Dec 2026, from `feat/demo-mode` at 6eeafcdc. Trying a
photo or a voice note in the demo without uploading it (plan D10), and **Use a sample** (Q12).
Unit tests and the JavaScript bundler only: nothing here ran on a simulator or a phone, and
nothing talked to a demo server.

| Check | Before (6eeafcdc) | After |
| --- | --- | --- |
| `pnpm check-types` in `apps/mobile` | 0 errors | 0 errors, also at each of the commits |
| `pnpm test` in `apps/mobile` | 28 suites: 24 pass, 4 fail. 276 tests: 272 pass, 4 fail | 39 suites: 35 pass, 4 fail. 366 tests: 362 pass, 4 fail |
| The 4 failing suites | `App`, `AdminContext`, `SharedComponents`, `adminApi` (old mock problems) | The same 4, the same failing tests |
| `eslint` on the 33 code files touched | 1 error (`ExpandableFAB.tsx`, already there), 3 warnings | The same error and warnings, none added |
| Release bundle (`rock bundle`, iOS and Android, into a scratch folder) | | Builds; both sample files are in the output (below) |
| `commitlint --from 6eeafcdc` | | Passes |

What the visitor gets, path by path:

| Where | In the demo | Every other server |
| --- | --- | --- |
| Chart, Media, **Camera** and **Gallery** (`media-gallery/hooks/useMediaUpload.ts`) | Opens as usual. The photo is first in the grid with the label on its tile, and opens in the viewer with the label as its caption | Unchanged |
| Chart, Media, **Use a sample** (a fourth option on the add button) | The bundled photo, same place, same label. No camera, no gallery | Not shown |
| Chart, Media, **Document** | Still "Not available in the demo" | Unchanged |
| Patient chat, **Camera**, **Gallery**, **Audio** (`messaging/components/TelegramMessageInput.tsx`, `hooks/useTelegramMediaHandling.ts`) | Opens as usual. The photo or voice note is a bubble in the thread with the label under it; the voice note plays in the usual player | Unchanged |
| Patient chat, **Use a sample**: **Photo**, **Voice note** (a row under the three buttons) | The bundled photo or voice note (8 s), same place, same label. No camera, gallery or microphone | Not shown |
| Chart, Media, **Telegram Media** | What was tried in that patient's chat is listed first, with the label | Unchanged |
| Staff chat voice notes, profile photo, licence, feedback files, mission files, backups, call recordings | Still "Not available in the demo" (call recordings: skipped silently, as before) | Unchanged |

The label is exactly "Demo: kept on this device, not uploaded" (`DEMO_MEDIA_LABEL` in
`services/demoMedia.ts`).

Where the items live, and when they go:

- The list is in memory (`services/demoMedia.ts`). A file the visitor took or recorded is moved
  into `demo-media/` in the app's cache directory. A sample stays inside the app.
- Cleared on **Leave the demo** (first step, before sign-out), on sign-out, when the local
  database is cleared for another organization or person, when the app points at a server that
  isn't a demo, and at app start (the folder is emptied; the list starts empty anyway).
- A plain sign-out in the demo clears them too, although the demo's patients stay on the phone
  until **Leave the demo** (Phase 3 behaviour).
- After a server reset, an item attached to a seeded patient stays on that visitor's phone until
  one of the events above: the seeded ids don't change. An item attached to a patient or chat a
  visitor created is simply never shown again once that record is gone; nothing looks it up.
- Nothing is written to the local database, so nothing about these items can sync.

What the 90 new tests cover (11 new files, one extended):

| Area | File | Checks |
| --- | --- | --- |
| Outside the demo, unchanged | `messaging/hooks/__tests__/useTelegramMediaHandling.test.ts`, `media-gallery/hooks/__tests__/useMediaUpload.test.ts`, `services/__tests__/PatientMediaService.upload.test.ts` | Written first, against the code as it was (commit f8c222e6), and still passing with no assertion changed: the exact request each path makes online (address, headers, form parts) and the exact queue row each writes offline |
| In the demo, nothing sent | the same three files, `messaging/hooks/__tests__/useTelegramMessagesViewModel.test.ts` | Camera, gallery, recorder and sample each keep a local item; the upload function, `fetch` and the queue insert are not called, online or offline; the thread's own list is not written to |
| Second line | `services/__tests__/PatientMediaService.upload.test.ts`, `messaging/hooks/__tests__/useTelegramMessagesViewModel.test.ts` | `uploadPatientPhoto` refuses on a demo before building a request. A photo and a voice note already in the offline queue are not sent on a demo (the app's fetch guard answers), and are sent on any other server |
| Kept and cleared | `services/__tests__/demoMedia.test.ts`, `services/__tests__/DemoService.test.ts` | Moved into the folder; listed for one chart or one chat only; nothing kept outside the demo; cleared on Leave the demo, sign-out, local data cleared, a server that isn't a demo, app start; a file still being moved when the visitor leaves is dropped; samples are never moved or deleted |
| Samples | `services/__tests__/demoSamples.test.ts` | The two bundled files, under 80 kB each; what each becomes on a development build, an iOS release build and an Android release build |
| On screen | `messaging/components/__tests__/TelegramMessageInput.test.tsx`, `components/demo/__tests__/DemoMediaLabel.test.tsx`, `media-gallery/hooks/__tests__/usePatientPhotosViewModel.test.ts`, `media-gallery/hooks/__tests__/useTelegramMediaViewModel.test.ts`, `messaging/utils/__tests__/demoMessages.test.ts` | **Use a sample** only in the demo, and it calls neither the camera, the gallery nor the recorder; with camera or microphone access refused the usual message shows and the sample still works; the label on tiles and bubbles; a demo photo's path is never put into a request |

The sample files: `apps/mobile/src/assets/demo/demo-sample-photo.jpg` (39 kB) and
`demo-sample-voice-note.m4a` (39 kB, AAC, 8.4 s), copied unchanged; the voice note was not
transcoded, the chat's player reads m4a. They are loaded with `require`, like the app's logo.
Sound files are new to the app, but Re.Pack's asset rules already cover `.m4a`: no change to
`rspack.config.mjs`, the Xcode project or Gradle. Jest got one line (`jest.config.js`). Checked
with the release bundler: iOS writes both under `assets/src/assets/demo/`; Android writes
`res/drawable-mdpi/src_assets_demo_demosamplephoto.jpg` and
`res/raw/src_assets_demo_demosamplevoicenote.m4a`, the names the code expects.

### Still needs a simulator or a phone

Enter the demo first (**Try the demo**, **Continue**). For the chat steps use a seeded patient
that has a Telegram chat (not all do; one without shows the link-code screen instead). Watch the
server's storage, or its log, for uploads while doing this: there should be none.

On a simulator (no camera, usually no microphone). Run on 15 Dec 2026, results in
[Phone on a simulator against the live demo](#phone-on-a-simulator-against-the-live-demo-15-dec-2026):

- [x] Chart, Media, the add button: four options, **Use a sample** on top. Tap it: the sample
      photo is the first tile, with the label readable on the tile, light and dark. No
      permission prompt. (iPhone 18 Pro only; the tile needed a fix. **iPhone SE still to do.**)
- [x] Tap the tile: the viewer opens the photo, the label is its caption.
- [ ] The same from the dashboard view of the chart (Media opens in a sheet). Not tried: the
      Tabs / Dashboard choice is saved to the account, and the demo's account is shared.
- [x] Patient chat, the camera button: under Camera / Gallery / Audio there is a row "Use a
      sample" with **Photo** and **Voice note**. (**Still to do:** an iPhone SE, and large text.)
- [x] **Photo**: a bubble with the sample photo and the label under it. **Voice note**: a
      bubble with the player; it plays, and the label is under it. No permission prompt for
      either. The length (0:08) shows once it has been played, not before.
- [x] Chart, Media, **Telegram Media**: the chat items are listed first with the label; the
      voice note plays in the viewer (by itself, in a player that shows as a black box).
- [x] **Camera** in the chart and in the chat on the simulator: the usual "Failed to take
      photo" message, and the sample still works afterwards.
- [x] Chart, Media, **Document**: "Not available in the demo".
- [ ] Do this on a Release build as well as a Debug build: the sample files come from the dev
      server in one and from inside the app in the other. Done on a Release build only.

On a real iPhone (all still to do; the simulator has no camera, and its recorder could not be
used, see the simulator run):

- [ ] Chart, Media, **Camera**: the permission prompt, then the camera. Take a photo: it is the
      first tile with the label, and opens in the viewer. **Gallery**: pick two photos; both
      appear.
- [ ] Patient chat, **Camera** and **Gallery**: the photo is a bubble with the label.
- [ ] Patient chat, **Audio**: the microphone prompt, record a few seconds, stop: a bubble with
      the player and the label; it plays back what was said.
- [ ] Permissions refused. In Settings, turn Camera and Microphone off for Firstline. **Camera**:
      the usual "Failed to take photo. Please try again." **Audio**: "Microphone permission
      denied" above the input. Then **Use a sample** (photo and voice note) works with both
      still off, and no prompt appears.
- [ ] Airplane mode. Take a photo in the chart and in the chat, and record a voice note: each
      shows with the label, exactly as online. There is no "Queued" message and the chat's
      "items queued" count stays as it was. Turn airplane mode off and wait a minute: still
      nothing is uploaded, and the items are unchanged.
- [ ] Close the chart and open it again, and switch tabs: the items are still there.
- [ ] **Leave the demo**: back on "Your organization's address". Enter the demo again: none of
      the items are there. Then sign in to an ordinary test server instead and check its
      storage and its patient chat: nothing from the demo arrived.
- [ ] Sign out (without leaving the demo) and enter again: the items are gone.
- [ ] Force-quit the app and open it: the items are gone.
- [ ] After a server reset (or after 30 quiet minutes and a new entry on another device): an
      item on a seeded patient is still there on this phone only; nothing crashes when a
      patient a visitor created has gone.
- [ ] An ordinary server (not a demo): no **Use a sample** anywhere, and a photo in the chart
      and in the chat uploads as before.

On an Android phone, a release build:

- [ ] **Use a sample**, photo and voice note. This is the one case where the voice note is
      copied out of the app's resources before it plays; only a release build exercises it.

### For a person to check (wording)

- [ ] "Use a sample" on the chart's add button, and "Use a sample" with **Photo** / **Voice
      note** in the chat. `ExpandableFAB.tsx`, `TelegramMessageInput.tsx`
- [ ] "The sample couldn't be opened." when a bundled file can't be found. `demoSamples.ts`
- [ ] The label across the lower edge of a tile (three short lines on a small phone): readable,
      or better as a small "Demo" mark with the full words in the viewer? `DemoMediaLabel.tsx`

### Found on the phone side (not fixed)

Read in the code, not seen on a device:

- `apps/mobile/src/components/patient-chart/media-gallery/hooks/useMediaUpload.ts`: after a
  real upload the new photo is put into a local list that then replaces the whole grid, so
  only the new photo would show until the chart is reopened. Demo photos don't use that list.
- The same file: a chart photo taken offline is still queued as `upload_patient_photo` with
  nothing that sends it (listed under Phase 3). The demo no longer reaches that code.
- `apps/mobile/src/components/patient-chart/messaging/hooks/useTelegramMessageLoading.ts`: the
  thread is rebuilt from the local table whenever that table's rows change, so a photo just
  sent on an ordinary server may drop out of the thread until its row syncs back. Demo items
  are added after that step, so they stay.
- The same file reads message times with `new Date(...)`; synced times with a space instead of
  `T` don't parse on the phone. Demo items are placed after any message whose time can't be read.
- `apps/mobile/ios/FajrEMR/Info.plist`: the camera and photo library permission texts name
  profile photos and licence documents, not patient photos.
- The chart dashboard's Media card counts stored photos only; demo photos aren't counted.
- The staff chat's voice note (`components/messages/MessageInput.tsx`) stays "Not available in
  the demo": it is staff to staff, outside what Phase 3B covers.

### Running the phone checks again

In `apps/mobile`: `pnpm check-types`, `pnpm test` (expect the 4 old suites to fail). The bundle
check: `pnpm exec rock bundle --platform ios --dev false --entry-file index.js --bundle-output
<folder>/main.jsbundle --assets-dest <folder>`, then look for `demo-sample-*` under
`<folder>/assets`; the same with `--platform android` and `--assets-dest <folder>/res`.

## Phone on a simulator against the live demo (15 Dec 2026)

Branch `fix/demo-phone-checks`, from `main` at a4cfb37e. The first time the phone's demo code ran
outside unit tests. The server was the live demo, `https://demo.firstline.care`, with sync on
`https://sync.firstline.care`.

How it was run:

- A Release build for the simulator (`xcodebuild -configuration Release -sdk iphonesimulator`,
  `ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGN_IDENTITY=- IPHONEOS_DEPLOYMENT_TARGET=16.0`), app
  1.0.133 (134). Its JavaScript holds one server address, `https://demo.firstline.care`.
- iPhone 18 Pro simulator, iOS 27.2, with background services trimmed; switched back to the
  stock services for the recorder. Fresh install, driven with `idb`, checked from screenshots,
  the app's own log lines in the simulator log, and the app's files on disk.
- The four fixes below are JavaScript only. Each was checked by building the bundle again
  (`rock bundle`, as under "Running the phone checks again") and putting it into a copy of the
  same app.
- The server was asked, with a demo session of its own (`POST /api/demo/session`), what it
  held: image storage through `/api/admin/GET/image-storage/stats`, the chat through
  `/api/telegram-thread/<chat>/get`, notes through `/api/patient/<id>/notes/doctor-notes`.
- Written to the live demo, for its nightly reset to clear: one note and one chat message on the
  seeded patient Mahmoud Qasem, both starting "Demo phone check". Nothing was deleted.

| Check | After the fixes |
| --- | --- |
| `pnpm check-types` in `apps/mobile` | 0 errors |
| `pnpm test` in `apps/mobile` | 42 suites: 38 pass, 4 fail. 377 tests: 373 pass, 4 fail (before: 39 suites, 366 tests, the same 4 failing) |
| The 4 failing suites | `App`, `AdminContext`, `SharedComponents`, `adminApi`, as before |
| `eslint` on the 14 files touched | The same as on `main`, file by file |

### What was seen

| What | How | Result |
| --- | --- | --- |
| First screen | Fresh install, first open | "Your organization's address", **Continue**, and a small underlined **Try the demo** under it |
| Confirm note | Tap **Try the demo** | A card after 0.3 s: "Try the demo", Firstline Demo Clinic, `demo.firstline.care`, the server's notice, **Continue**, **Change**, and **Sign in with an account instead** below |
| Entering | Tap **Continue** | Signed in as the demo's admin on the Home screen after 1.6 s and 1.8 s (two entries). No "Save Password", no data-preferences sheet. That is two taps to Home; the patient dashboard is a third tap (**Patient Dashboard**), not two as the plan says |
| First sync | The app's log lines | Complete 4.0 s after sign-in on the fresh install and 3.3 s after leaving and entering again (2.9 s and 2.2 s after sync started) |
| Patients | Patient Dashboard | "14 of 16", 1 in surgery, 5 urgent, seeded cards. On screen 4.0 s after **Continue** when tapped at once |
| Banner | Home, Patient Dashboard, Messages, Notifications, Profile, Admin, a chart; light and dark; text size "accessibility large" | The server's notice and **Leave the demo** under the status bar, no doubled gap. With large text it wraps to three lines. iPhone 18 Pro only |
| Bottom sheets under the banner | Chart, Notes, **Add Note** | **Failed, fixed.** The sheet began 10 pt from the top of the screen: "New Note" sat on the clock, the close button under the battery. After the fix it starts under the status bar, as on other servers |
| Hidden in the demo | Profile; the password form | Profile has no Security section (no 2FA, no passkeys). The password form has no sign-up, no "Forgot password" and no passkey button |
| Push | Log and the simulator's notification settings | "Server has no Apple push; skipping permission and token registration". No prompt; the app has no entry in the notification settings |
| A note | Chart, Notes, **Add Note**, Brief Note, **Publish** | Listed as the third published note; the log shows it sent (`PATCH .../notes/doctor-notes`); the server lists it |
| A chat message | Chart, Messages, type, send, **Send in English** | A bubble on the right with the time and "-- Amira Haddad"; the server's thread holds it as text |
| Typing in the chat | Same screen, keyboard open | **Fails, not fixed (older than the demo).** The message box stays under the keyboard, so the text and **Send** can't be seen until the keyboard is closed by tapping the messages. See "Found on the simulator" |
| Chart media, **Use a sample** | Chart, Media, add button | Four options, **Use a sample** on top. **Failed, fixed:** the tile stayed a spinner with the label under it. After the fix the sample photo shows, label "Demo: kept on this device, not uploaded" in two lines across its lower edge. Light and dark |
| Viewer | Tap the tile | **Failed, fixed:** the photo opened with a spinner on top that never left. After the fix: the photo, its file name, the label as caption |
| Chart media, **Gallery** | Pick two photos in the system picker (up to 5 allowed) | Two tiles with the label, first in the grid. No permission prompt. Files in `Caches/demo-media/` |
| Chart media, **Camera** | On the simulator | "Failed to take photo. Please try again."; the sample works afterwards |
| Chart media, **Document** | Tap it | "Not available in the demo" |
| Chat, sample row | Chart, Messages, camera button | Camera / Gallery / Audio, and under them "Use a sample" with **Photo** and **Voice note**. Light and dark |
| Chat, sample **Photo** | Tap it | A bubble with the photo and the label under it, no prompt |
| Chat, sample **Voice note** | Tap it, then play | A bubble with the player and the label. It plays: the marker moves, 0:02, 0:06, back to the start at the end. The length (0:08) shows only once it has been played |
| Chat, **Gallery** | Pick one photo | A bubble with the photo and the label |
| Chat, **Camera** | On the simulator | "Failed to take photo. Please try again." |
| Chat, **Audio**, microphone refused | **Don't Allow** at the prompt | "Microphone permission denied" above the message box. The sample voice note still works |
| Chat, **Audio**, microphone allowed | Allowed through `simctl privacy`, trimmed and stock simulator | **Could not be checked.** The simulator had no sound input; about 11 s after the recorder starts the app is ended from inside Apple's audio code (`AURemoteIO::Initialize`, a timeout). Needs a real iPhone |
| Chart, Media, **Telegram Media** | After the chat items | All four chat items first, each with the label. The voice note opens in the viewer and plays by itself; the player there is a black box with no controls to see |
| Nothing stored | The server, before the first item and after the last (9 photos and 3 voice notes tried in between) | Image storage 8 files and 275,445 bytes both times; patient photos 3, chat photos 0, chat audio 0. The chat thread holds 6 messages, all text |
| Profile photo | Profile, tap the picture | "Not available in the demo" |
| A blocked admin section | Admin, **Create New User** | "Not available in the demo" and "This works on an organization's own server." in place of the form |
| A blocked action in an open section | Admin, Existing Users, **Move to Denied** on a seeded doctor | **Failed, fixed.** The server refused it (403, "Not available in the demo") and the phone showed "Failed to deny user. Please try again." After the fix it shows the server's words. Still signed in, the doctor still listed as authorized |
| Translation: the models | The server; then Profile, AI Model Downloads, **Download** | The server signs an address for both models, and its storage answers 404 for both: they are not there. **Failed, fixed:** the phone said "Download failed with status 404"; it now says "Translation models are not set up on the demo." |
| Translation: before sending | Chat, send English to an Arabic-speaking patient, **Translate & Review** | "Translation Failed. Could not translate the message. You can still send it in English." (the server's translation route answers 500). **Send in English** then sends |
| Translation: a patient's message | **Translate** under a seeded Arabic message | Shows the English that is seeded with the message, and **Original** switches back |
| **Leave the demo** | Banner, confirm "Leave the demo?" | Back on "Your organization's address" with no Recent list. The three database files are gone from the app's folder (log: "Cleared the local database for a new account (3 file(s))"), and so is `Caches/demo-media/` |
| Entering again | **Try the demo**, **Continue** | The patients are back (14 of 16), with the note written earlier. The chart's media and the chat show none of the tried items |
| Closing the app | End the app while in the demo, open it | Still signed in, banner shown. `Caches/demo-media/` (3 files before) is gone; chart and chat show no tried items |
| A wrong password | **Sign in with an account instead**, a made-up address and password | "Invalid email or password". **Back to the demo** shows **Enter the demo** and does not enter by itself. The reviewer account was not used |

### Fixed on this branch

| Commit | Before | After |
| --- | --- | --- |
| 1d2dd40a | In the demo a full-height bottom sheet began at the very top of the screen, its title on the clock | Starts under the status bar. Sheets take the window's insets from `components/demo/windowInsets.ts`; other servers are unchanged |
| 12688344 | The sample photo was a spinner in the chart's grid, and had a spinner on top in the viewer | Shown at once. A file already on the phone gets no spinner (`utils/localFileUri.ts`, used by `MediaThumbnail` and the viewer) |
| 2a6ec191 | "Download failed with status 404" for a translation model | "Translation models are not set up on the demo." on a demo whose storage has none (`utils/translationModelError.ts`); other failures and other servers as before |
| c2c1ea61 | "Failed to deny user. Please try again." when the demo refused | "Not available in the demo" (`failedActionAlert` in `utils/demoBlocked.ts`) |

### Found on the simulator (not fixed)

Older than the demo, or not in the demo's code. Seen on the iPhone 18 Pro simulator, iOS 27.2.

- **The chat's message box hides under the keyboard.** Open a chart, Messages, tap "Type a
  message...". The keyboard covers the box and **Send**. The same happens with the demo banner
  taken out, so it is not the banner. `messaging/TelegramMessagingView.tsx` gives
  `KeyboardAvoidingView` a fixed `keyboardVerticalOffset` of 90, and in the demo the view starts
  about 257 pt down the screen. Tried and not committed: measuring where the view
  starts (`measureInWindow`) and passing that; the box then sits on the keyboard. Check on a real
  iPhone first.
- **The app's tab bar comes back over the chart's own bar.** Open a chart (its bar: back,
  refresh, layout, team, send), Notes, **Add Note**, close the sheet. The app's tab bar is now
  drawn over the chart's bar and over the lower edge of the chat's message box, for the rest of
  that visit to the chart. `contexts/TabBarVisibilityContext.tsx` is one shared on/off switch;
  the sheet turns it back on when it closes (`components/BottomSheet.tsx`).
- **The recorder ends the app on a simulator with no sound input.** Chat, Audio, with the
  microphone allowed. `currentInputs: []` in the log, then the app is ended inside
  `AURemoteIO::Initialize`. A real iPhone always has an input; the recorder does not check for one.
- The viewer's voice-note player is a black box: `ui/FullScreenMediaViewer.tsx` gives
  `react-native-video` 60 pt for its controls. The sound plays by itself.
- In dark mode the time inside your own chat bubbles is white on the cream bubble and can't be
  read. `messaging/components/MessageBubble.tsx`
- A colleague's message in the patient chat is drawn on the left with the patient's "P".
  `messaging/components/MessageBubble.tsx`
- Admin, New Signups: the row's count says 0 while the open section lists two people, one of
  them (Tom Becker) also on the server's denied list. `viewModels/admin/useNewSignupsViewModel.ts`
- After a refused **Move to Denied** the confirm dialog stays open; **Cancel** closes it.
- Other admin screens also replace a failure with their own words ("Failed to send
  notification. Please try again.", "Failed to remove member"): `NotificationsView.tsx`,
  `MissionsView.tsx`, `PasswordResetView.tsx`. Only the deny path was seen and fixed.
- Leaving the password form after a failed sign-in, iOS offers "Save Password?" for the password
  that was just refused.
- A Release build shows "Developer Tools: Audio Recorder Test" in the profile and "Test
  Connection" on the password form.
- With the largest text the start-up screen's organization name touches the left edge, and the
  Patient Dashboard's three header buttons are pushed off the right edge.

### For a person to check (from this run)

- [ ] Two taps reach Home, not the patient dashboard. Is Home the right first screen for a
      visitor, or should the demo open on the patients?
- [ ] "Translation models are not set up on the demo." under the title "Download Error". And
      should the demo offer the download at all while its storage has no models?
- [ ] The confirm card shows a dark diagonal stroke as the demo clinic's logo.
- [ ] The label covers the lower quarter of a tile (two lines on an iPhone 18 Pro).
- [ ] The sample row's **Photo** and **Voice note** buttons are 32 pt high (Apple asks for 44).

### Still to do on a real iPhone

Everything under "On a real iPhone" in the Phase 3B list above, and from Phase 3: airplane mode,
an iPhone SE, an update in place over an install signed in to the old built-in server, the
reviewer account, and a server that is not a demo. On Android nothing has run.

## An account of one's own (21 Dec 2026, branch `feat/demo-per-visitor`)

Step A of [demo-per-visitor](./demo-per-visitor.md). The live demo runs `main`, so everything
below was checked against a local demo: the branch's `next dev` with `DEMO_MODE=true` on a
scratch Postgres seeded by the demo reset.

### Checked automatically

- Web: `lib/demo/visitorRules.test.ts` (id, hashes, demo day, limits, the cookie the proxy sets),
  `lib/demo/visitorLists.test.ts`, `components/demo/EnterDemoCard.test.ts` (entry note),
  `lib/demo/resetPlan.test.ts` (reason "visitors").
- Web against Postgres: `DEMO_VISITORS_TEST_DATABASE_URL=<scratch db> bun test
  lib/demo/visitors.db.test.ts` (11 tests: copy, find again, doctor copy, no address stored,
  limits, reset keeps and relinks, lists, use noted, cleanup, leave, no dangling rows).
- Shared: `src/demo/demo.test.ts`. Phone: `demoVisitor.test.ts`, `AuthService.demo.test.ts`,
  `DemoService.test.ts`, `orgProfile.test.ts`, `ServerConfirmCard.demo.test.tsx`,
  `LoginScreen.demoEntry.test.tsx`, `useCareTeam.demoVisitors.test.ts`.

### Seen on the local demo

- Web: the entry card shows the note; the browser gets an httpOnly `fl_demo_visitor` cookie;
  entering again after dropping only the session cookie gives the same account; a new cookie a
  new one. The admin's Existing Doctors & Triage list shows the seeded staff and the visitor's
  own account, not amira and not other visitors.
- API: same id from another address finds the same account; the doctor role gets its own copy;
  a profile change stays on that visitor's copy; lists leave other visitors out; only 32-character
  hashes are stored; leaving answers `{ ok: true, left: 2 }`, the old token then answers 401 and
  the same id gets a new account.
- Pixel (release build of the branch, cleartext copy, `adb reverse` to the dev server): the
  "Try the demo" confirm card and the demo sign-in panel show the note; entering gives an
  `admin-…@visitor.demo.firstline.local` account; Logout then Enter the demo gives the same one;
  Leave the demo marks it left on the server and the next entry gets a new account.

### Not seen

- Anything on `demo.firstline.care` until the branch is merged and deployed.
- The 03:00 UTC cleanup run by the scheduled task (covered by the database test only).
- Sync on the phone: the local demo ran without PowerSync, so screens that read synced tables
  (the phone's admin user list, care teams) were checked by tests only.
