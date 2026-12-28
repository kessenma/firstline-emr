# Sessions and real sign-out: plan

Status: Phase 0 merged into `main` (PR 73). Phase 1 built on branch `feat/sessions-p1` (PR 92);
Kyle approved its merge once its checks pass (Q30). Phases 2 to 5 not started. Kyle answered the
plan's questions on 24 Dec 2026, Q24 and Q25 on 27 Dec 2026, and Q30 and Q31 on 28 Dec 2026
(Decisions, below).
Code facts were read on `main` at `55398347` (23 Dec 2026); the limits on sign-in tries (F14) at
`a053e121` (24 Dec 2026). Standards and vendor facts were checked on 23 Dec 2026; sources are at
the end.

## Goal

Staff stay signed in for a length the organization chooses, are signed out after a quiet spell in
the browser, and signing out (or being signed out by an admin) ends the session on the server for
the browser and the phone alike. Kyle's answer to compliance Q20: "A server setting, starting at:
browser 12 hours with 30 minutes idle, phone 30 days".

## Why this is needed

- The compliance plan lists it publicly as F6: web sessions set no lifetime of their own
  (`session: { strategy: "jwt" }` in `apps/web/lib/auth.ts`, so NextAuth's default of 30 days
  applies), phone session tokens last 30 days (`AUTH_TOKEN_EXPIRY` in `apps/web/lib/jwt-config.ts`),
  and nothing signs anyone out when idle. HIPAA lists automatic logoff as an addressable
  specification (45 CFR 164.312(a)(2)(iii)); ASVS 5.0 asks for an inactivity timeout and an
  absolute lifetime (V7.3.1, V7.3.2).
- Sessions are not records anywhere. What ends sessions today are two numbers per account
  (`users.web_session_version` and `users.token_version`, see `apps/web/lib/webSessions.ts` and
  `apps/web/lib/sessionToken.ts`): raising one ends every session of that kind for the account.
  There is no way to end one browser or one phone, or to list where someone is signed in. ASVS
  V7.4.1, V7.4.5 and V7.5.2 ask for these.
- The phone app is offline-first (`apps/mobile/src/services/powersync/CLAUDE.md`): it reads its
  own encrypted database and syncs with a 24-hour sync token. Any lifetime rule has to say what a
  phone does after days without a connection.

## Outcome we want

- One sessions table on the server. Every web or phone sign-in makes a row; every token names its
  row; every request checks the row.
- Sign out ends the row. "Sign out everywhere" ends all of a person's rows. An admin can end one
  person's web sessions, phone sessions or both.
- Browser: an absolute lifetime (12 hours to start) and an idle limit (30 minutes to start), with
  a warning before the idle sign-out and a way back to the same page after signing in again.
- Phone: a 30-day session, with an honest rule for phones that are offline.
- The organization changes the three numbers in the admin dashboard, within fixed bounds.
- Each person sees where they are signed in; admins see it per person.

## Non-goals

- The patient portal's sessions. They have their own table (`portal_sessions`) and rules
  (`docs/features/patient-portal/`). This plan reuses their shape and words where it can.
- Command-line keys paired with an admin-made code. They have short tokens, expiry and revoking
  already. A command line signed in through the browser is a session of kind `cli` here (D1), but
  its sign-in flow and commands are in `docs/features/cli-sign-in/plan.md`.
- The admin single sign-on consoles behind Zitadel (`apps/auth`): Zitadel keeps those sessions.
  The docs page names them (ASVS V7.1.3) and nothing more.
- Binding a session to a device (a copied cookie still works until it ends by any rule). Ending
  it on the server is what this plan adds.
- Locking the phone app behind Face ID or a code after time in the background. Not in these
  phases; a plan of its own if Kyle wants it.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Every Bearer request already reads the account row to compare the token version | `apps/web/lib/sessionTokenAccount.ts` (`accountFromSessionToken`), `apps/web/lib/dal.ts` | Checking a session row costs one more indexed read in the same place, not a new round trip pattern. A refresh-token scheme is not needed for revocation (D2) |
| F2 | Every web session read already reads the account (`currentWebSessionRights` in the NextAuth `jwt` callback) | `apps/web/lib/webSessions.ts`, `apps/web/lib/auth.ts` | The web check goes in the same callback. `getServerSession` callers (9 files outside `lib/`) are covered because it runs the callback |
| F3 | The web session carries a second token (`user.token`, the same kind as the phone's) that web code sends as Bearer | `apps/web/lib/auth.ts` (`accessToken = signSessionToken(...)`) | Both tokens of one browser sign-in carry the same session id |
| F4 | NextAuth's `maxAge` is a sliding idle window (default 30 days) and the cookie is re-issued on session reads | NextAuth options docs | The absolute limit and the real idle rule must live in the session row, not in NextAuth's numbers |
| F5 | The browser reads the session in the background (session refetch, unread counts, server-sent events) | `apps/web` providers and `useRealtimeMessages`, `useUnreadNotificationCount` on the phone | Background requests must not count as activity, or nobody is ever idle (D4) |
| F6 | The phone signs itself out when its token's `exp` passes, online or not | `apps/mobile/src/services/TokenStorage.ts` (`isTokenExpired`), `AuthService.restoreSession` | Today a phone offline on day 30 loses access to its charts until it can reach the server. The phone rule must be stated for offline days (D6, Q1) |
| F7 | When a session ends, the phone closes its local database and keeps it and its unsent changes for the next sign-in by the same person | `apps/mobile/src/contexts/AuthContext.tsx` (`logout`, `closeForSignOut`), `services/LocalDataGuard.ts` | An admin sign-out does not remove patient data from the phone unless this plan adds that (Q2) |
| F8 | Phone sign-out clears the tokens on the phone and removes its push registration | `AuthService.logout`, `AuthContext.logout` | Phase 3 adds a call that ends the session row on the server |
| F9 | The sync token lasts 24 hours and PowerSync checks only its signature; PowerSync documents 24 hours as the maximum and recommends 60 minutes or less | `apps/web/lib/jwt-config.ts`, PowerSync auth docs | Shorter sync tokens bound how long an ended session can still sync (D8) |
| F10 | An admin can already end every phone session of one account | `apps/web/app/api/admin/POST/sign-out-phones/route.ts` | Phase 1 widens this route's idea (web, phone, both) instead of adding a parallel one |
| F11 | The patient portal branch already built server-side sessions with idle and absolute ends, a sweep, and a page timer that asks the server at the idle limit | `origin/pp-p2-sign-in`: `apps/web/lib/portal/session/` | Same shape here: lengths stored on the row, ending is one `UPDATE ... where ended_at is null`, first reason wins |
| F12 | The replication publication is created `FOR ALL TABLES` | `apps/powersync-server/setup-database.sh` | The new table is published the moment it exists: it needs a primary key, and frequent writes cost WAL the sync service reads and drops. Writes to `last_active_at` are throttled (D4) |
| F13 | Organization settings live in `organization_profile` (e.g. `two_factor_reset_policy`) | `apps/web/db/schema/organization.ts` | The three numbers go there, edited in the admin dashboard |
| F14 | Since PR 60 every check of a password or second step ends in one function, `noteSignIn(attempt, outcome, note)`, with the door (`web`, `phone`, `admin`, ...), the factor and the outcome (`success`, `next-step`, `refused`, `failure`, ...). Today it feeds only the limits on tries. 15 files call it on 24 Dec 2026 | `apps/web/lib/signInLimits.ts` | The sign-in record (Phase 5) is written there, so no sign-in path can be missed. A guard test already lists its callers |

## Architecture decisions

- **D1. One `staff_sessions` table for web, phone and command-line sign-ins.** Each sign-in path
  makes one row and puts its id (`sid`) in every token it issues. A command line signed in through
  the browser (CLI plan, Kyle on Q8) is a row of kind `cli` with the browser's limits. Rejected: a
  table per kind (several readers, several lists to show).
- **D2. Tokens stay as they are, plus `sid`; the server checks the row on each request.** Because
  every request already reads the account (F1, F2), a row read gives immediate revocation.
  Rejected: short access tokens with rotating refresh tokens (RFC 9700 §2.2.2). That is the right
  shape when the server does not look anything up per request; here it would add a second token,
  new offline cases and a break for released phone builds, for no gain in revocation.
- **D3. Browser lifetimes live on the row.** `expires_at` is fixed at sign-in (absolute);
  `idle_minutes` is copied from the setting at sign-in. NextAuth's cookie `maxAge` is set to the
  absolute length so the cookie itself goes away too.
- **D4. Only a person's own input counts as activity.** The page listens for key, pointer, touch
  and scroll input and, while there is input, calls `POST /api/auth/session/activity` at most once
  a minute. Open tabs share it (BroadcastChannel), so typing in one tab keeps the others. Session
  reads, polling and event streams never move `last_active_at`. The server is the judge: each
  check compares `last_active_at + idle_minutes` with its own clock.
- **D5. A warning, then a clean sign-out.** Two minutes before the idle end the page shows "You
  will be signed out in 2:00" with **Stay signed in**. At the end it goes to the sign-in page with
  "Signed out after 30 minutes without activity" and comes back to the same page after sign-in.
  The page also asks the server when it wakes from sleep, since timers stop on a sleeping laptop.
- **D6. Phone sessions count from the last time the phone reached the server (decided, Q1).**
  A phone that is used stays signed in; a phone that has not reached the server for 30 days signs
  out, also offline, as today. An absolute cap (90 days) still makes everyone sign in again
  sometimes (ASVS V7.3.2). The token's `exp` becomes the cap; the server checks the 30 days on
  the row; the phone keeps its own "last reached the server" time and applies the same rule
  offline.
- **D7. Revoking a phone takes effect at its next contact.** Offline-first means a phone that
  never reaches the server keeps showing what it already has. The docs say so plainly. An admin
  can also ask that the phone remove its local data when it next connects (Q2).
- **D8. Sync tokens last 1 hour instead of 24.** The refresh route
  (`apps/web/app/api/auth/refresh-powersync/route.ts`) checks the session row, so an ended
  session stops syncing within the hour. The phone build must refresh earlier than its current
  "4 hours before expiry" rule, so the server keeps 24-hour sync tokens for builds that do not
  say they refresh early (Phase 3).
- **D9. Ending is one statement.** `UPDATE staff_sessions SET ended_at, end_reason WHERE id = ?
  AND ended_at IS NULL`: the first reason wins and an ended row never comes back (as F11).
- **D10. The two version numbers stay as a backstop.** Password change or reset, denial, removal
  and an admin's two-step reset end the rows and still raise the numbers, so a token from before
  this plan (no `sid`) is also refused.
- **D11. Settings in the admin dashboard.** `organization_profile` gets
  `web_session_max_hours` (12), `web_session_idle_minutes` (30) and `phone_session_days` (30),
  clamped to bounds (Q3). A shorter value applies to existing sessions at their next check; a
  longer one applies to new sessions. Each change is written to the admin's record, like the
  two-step reset setting.
- **D12. Each end has a reason the person is told.** New codes beside today's
  `SESSION_END_CODES` (`packages/shared/src/user/sessionEnd.ts`): `signed_out` (this device),
  `ended_by_you` (from another device), `ended_by_admin`, `idle`, `max_age`. Phones built before
  a code exists read it as a session that ended, as they do today.
- **D13. The sign-in record is written in `noteSignIn` (decided, Q5).** Every password and
  second-step check already reports there how it ended (F14). Phase 5 adds one insert in that
  function, plus session ends from D9, so the record covers every door without touching the routes.
  The sessions list gives the device label and address of the session a sign-in made.

## Data model

`staff_sessions` (new, server only):

| Column | Type | Note |
| --- | --- | --- |
| `id` | uuid, primary key | The `sid` claim. Random, never reused |
| `user_id` | uuid, references `users`, on delete cascade | |
| `kind` | varchar(8) | `web`, `phone` or `cli` (CLI plan, Phase 3) |
| `created_at` | timestamptz | Sign-in time |
| `last_active_at` | timestamptz | Web: last activity call (D4). Phone: last request. Written at most once a minute per row |
| `expires_at` | timestamptz | Absolute end: web max hours, phone cap (D6) |
| `idle_minutes` | integer, null | Web only, copied from the setting at sign-in |
| `ended_at`, `end_reason` | timestamptz, varchar(24), null | Set once (D9) |
| `device_label` | varchar(80) | From the browser or app ("Safari on Mac", "Firstline 1.0.141 on iPhone") |
| `last_ip` | varchar(45) | As the reverse proxy reports it |
| `app_version`, `data_shape` | varchar(50), integer, null | Phone only, as stated at sign-in |

Index on `user_id` where `ended_at is null`. A daily sweep deletes rows that ended more than 30
days ago.

`organization_profile`: the three columns in D11, with defaults, so the migration only adds.

Side lists a new table must be considered for:

- [x] Sync rules: none (server only). The publication publishes it anyway (F12): primary key is
      there, and `last_active_at` writes are throttled.
- [x] Backups: left out of every backup mode (`apps/web/lib/backup/tables.ts`). A restore starts
      with no sessions, so everyone signs in again.
- [x] Demo reset: `WIPE_TABLES` in `apps/web/lib/demo/resetPlan.ts` (its test fails otherwise),
      keeping the rows of visitors still using their account (`visitorAwareDeletes`).
- [x] Account deletion: cascades with the account.
- [x] The deploy check (`apps/web/scripts/check-migrations.ts`): a new table and columns with
      defaults only, so it applies without stopping the deploy. Phase 0 adds the table only; the
      `organization_profile` columns come with Phase 2.

## Flows

Each request with a web cookie or a Bearer token:

```
token valid (signature, purpose, data shape, token version)   as today
  -> sid present?            no  -> a phone's token issued before Phase 0 went live: its row is
                                    written now, once (Q31), and the checks below go on;
                                    any other token or cookie: 401 SESSION_EXPIRED (Q6)
  -> row found, not ended?   no  -> 401 with the row's end reason
  -> now > expires_at?       yes -> end(max_age), 401
  -> web and now > last_active_at + min(idle_minutes, setting)?  yes -> end(idle), 401
  -> phone and now > last_active_at + phone_session_days?        yes -> end(max_age), 401
  -> phone: touch last_active_at (at most once a minute)
  -> answer
```

Browser idle:

```
input in any tab --(at most 1/min)--> POST /api/auth/session/activity -> last_active_at = now
page timer at idle - 2 min --> warning dialog; any input or "Stay signed in" -> activity call
page timer at idle end, or page wakes --> GET session --> ended? -> /auth/login?reason=idle&callbackUrl=<page>
```

Phone offline for days:

```
day 0..29 without contact: reads and writes locally; unsent changes queue as today
day 30 without contact:   signs out locally (D6); database closed, kept; queue kept
next contact after sign-in by the same person: queue goes up, as today
```

Sign-out:

```
web  Sign out  -> NextAuth signOut -> events.signOut ends the row (signed_out)
phone Sign out -> POST /api/auth/sign-out (Bearer, bounded wait) -> ends the row; then today's steps
offline phone  -> today's steps only; the row ends at its expiry, or from the sessions list
```

## Admin and user experience

- **Profile → Where you're signed in** (web and phone): one line per open session: device label,
  web or phone, signed in, last active, "This device". **Sign out** per line and **Sign out
  everywhere else**. Asks for the password or second step first (ASVS V7.5.2).
- **Admin dashboard → Users → a person → Sessions**: the same list, **End web sessions**, **End
  phone sessions**, and on phone lines **Also remove patient data from this phone** (Q2). The
  person is told by notification. Ending is written to the person's record
  (`user_profile_logs`), as the phone sign-out route does today.
- **Admin dashboard → Organization → Sign-in**: the three numbers with their bounds and one line
  each saying what staff will see. Nothing else.
- Command-line sessions signed in through the browser show as "Command line on <machine>" and
  end like any other line (Kyle on Q8: ending a CLI session from the sessions list).
- What these screens deliberately cannot do: show another person's IP address to anyone but
  admins; end keys paired with an admin-made code (they have their own list); end patient portal
  sessions.

## Edge cases

### Browser

| Case | Handling | Phase |
| --- | --- | --- |
| Laptop asleep past the idle time | Page asks the server on wake (`visibilitychange`, focus); the server decides | 2 |
| Several tabs | Activity is shared across tabs (D4); the sign-out reaches all tabs through the same channel | 2 |
| Background polling, event streams, session refetch | Never move `last_active_at` (D4); a test lists the routes that may (the activity route and sign-in only) | 2 |
| The web's own API token (`user.token`) sent as Bearer | It names the browser's row, and Bearer requests move only phone rows, so it never counts as browser activity | 0 |
| An open event stream when the session ends | The stream's 30 s heartbeat checks the row and closes | 1 |
| Typing a long note | Key input counts as activity, so only a form untouched for the whole idle time is lost; the warning says so | 2 |
| A long upload in progress at the idle end | The upload was started by the person: its start calls the activity route; the server refuses the next request after it, not the upload in flight | 2 |
| Wrong clock on the laptop | Only server times are compared; the page timer is a hint | 2 |
| Setting lowered while people are signed in | Applies at their next check (D11) | 2 |
| Return after sign-in | `callbackUrl` brings the person back; only paths inside the app are accepted | 2 |

### Phone

| Case | Handling | Phase |
| --- | --- | --- |
| Offline for days | D6: works locally; signs out after 30 days without contact; data and queue kept | 3 |
| Ended by an admin while offline | Takes effect at next contact (D7); docs say so | 1, 3 |
| Ended by an admin with "remove patient data" | At next contact the phone deletes its local database after the sign-out; unsent changes are lost and the admin's dialog says so | 3 |
| Push notifications after the session ends | The push device registration names the session; ending the row deactivates it | 3 |
| Sync after the session ends | Stops within an hour (D8) | 3 |
| Builds from before Phase 3 | Get `sid` in their tokens automatically (the server mints them); their sign-out does not call the server; they keep 24-hour sync tokens (D8). The app reads only `exp` and the account id from its token, so the new claim changes nothing for it | 0, 1, 3 |
| A phone signed in before Phase 0 went live (token without `sid`) | Keeps going (Q31): at its next request the server writes one phone row for the token, with the token's sign-in and end times, and treats the token as that session from then on (sign-out, admin end, password change end it). The row's id is made from a hash of the token, so first requests arriving together write one row. A password change gives a new token naming the row. If the row can't be written the request fails with the generic server error, which released builds show as any server error, without signing out. Only tokens issued before 27 Dec 2026 20:30 UTC (Phase 0 was live on the Firstline servers by 20:24) are adopted; they last 30 days, so none is left after 26 Jan 2027 | 1 |
| The phone's stated data shape on its row | Kept from mobile-login and its second step; the phone's demo entry stores none (the route hands the body to the demo code whole) | 0 |
| Two accounts on one phone (account switcher) | Each account has its own token and row | 1 |
| Sign-out while offline | Tokens leave the phone as today; the row ends at its limit or from the list | 3 |

### Lifecycle and operations

| Case | Handling | Phase |
| --- | --- | --- |
| Rollout: sessions without `sid` | Browser cookies and the browser's API token are refused once the check is on, so browsers sign in once (Q6). Phone tokens from before Phase 0 are adopted (Q31, Phone table); phone tokens without `sid` issued later are refused | 1 |
| A sign-in whose row cannot be written (database error, table missing) | Decided (Q25): the sign-in fails and no token is signed. The web sign-in form shows "Something went wrong. Try again."; phone sign-in, its second step and the phone's demo entry answer 500 with `success: false` and that sentence, which every released build shows as it shows any server error (the demo entry shows its own "could not open" words for a 500). Only the kind of error is logged | 0 |
| A second step whose code was right but whose row cannot be written | The code is used up like any right code (a backup code counts as spent); the person signs in again with a new code once the database is back | 0 |
| Lengths written before Phase 2 | Every row gets `expires_at` = sign-in + 30 days (the session token's own life) and no `idle_minutes`. Phase 2 writes the organization's browser lengths for new rows and applies the shorter ones to these at their next check (D11) | 0, 2 |
| Rows that ended or expired | Nothing ends or sweeps rows in Phase 0; the daily sweep comes with the first ends | 1 |
| A password change from a browser or phone signed in before Phase 0 | The change starts a row for it, and the renewed cookie or new token names it. When that row can't be written, the change answers "Could not change the password. Try again." and changes nothing (Q25) | 0 |
| Demo visitor still using their account at the nightly reset | Their rows stay, like their account (the reset's visitor-aware deletes) | 0 |
| Local before/after scripts that sign tokens (`apps/web/scripts/specialty-answers.ts`, `specialty-writes.ts`) | They sign as existing accounts without a row (listed in the guard test). Once Phase 1 refuses tokens without `sid`, they must start a row first | 1 |
| Restore from a backup | No sessions in backups: everyone signs in again | 0 |
| Demo server | Rows wiped with the nightly reset; demo entry makes rows like any sign-in | 0 |
| Account removed or denied | Cascade, and the version numbers still move (D10) | 1 |
| Password change in this browser | This row stays (the browser gets a renewed cookie, as today); every other row ends | 1 |
| The last admin ends their own sessions | Allowed; they sign in again | 1 |
| Database unreachable during a check | Fail closed: a session row that cannot be read is not accepted. Routes already need the database to read rights (`lib/dal.ts`), so nothing that worked before starts failing for this reason alone | 1 |

## Phases

Order: server and web first (0, 1, 2, 4), then the phone release (3), then records (5).

### Phase 0: sessions are written (no behaviour change)

- [x] Table and migration (generated with Drizzle, in `_journal.json`), demo `WIPE_TABLES`,
      backups left out.
- [x] `apps/web/lib/sessions/` with `startStaffSession`, `readStaffSession`, `endStaffSession`
      and the end reasons. Every place that signs a session token starts or carries a session:
      the web sign-in (`createSessionUser` in `apps/web/lib/auth.ts`, where the credentials and
      demo providers end; the NextAuth `jwt` callback signs its id into the cookie),
      `mobileSessionBody` in `apps/web/lib/mobileSession.ts` (called by
      `app/api/auth/mobile-login/route.ts`, `app/api/auth/mobile-login/verify-2fa/route.ts` and
      `app/api/demo/session/route.ts`), and `app/api/user/change-password/route.ts`, which
      re-issues the changing browser's cookie and keeps its `sid`. These are the callers of
      `signSessionToken` on 23 Dec 2026; Phase 0 greps again before starting.
      (Grep on 24 Dec, after PR 60 and PR 71: the same three files, plus two local scripts that
      sign nobody in. The phone routes call `startPhoneSession` in `lib/mobileSession.ts`.)
- [x] Readers note `last_active_at` for phones but refuse nothing (`lib/dal.ts` and
      `lib/sessionTokenAccount.ts`, not awaited, at most once a minute per row).
- [x] A sign-in whose row can't be written fails with the generic answer and signs nothing
      (Q25): `createSessionUser` (web), `startPhoneSession` and the routes that call it,
      and a password change that would start a row.
- **Done when:** a test signs in through each path and finds one row with the right kind; the
  answers of every route in the existing suites are unchanged; a guard test fails when a new
  `signSessionToken` caller does not start a session.

### Phase 1: real sign-out and revocation

- [x] The checks in the request flow above, in the NextAuth `jwt` callback, `accountFromSessionToken`,
      the Bearer branch of `dal.ts` and the sync-token refresh route.
- [x] Web sign-out ends the row (`events.signOut`; confirm the event's arguments for the JWT
      strategy in this phase). `POST /api/auth/sign-out` for phones (built now, used in Phase 3).
      (NextAuth v4 with JWT sessions passes the decoded cookie as `token`; an error in the event
      is logged and the cookie is still cleared.)
- [x] Admin: end web, phone or both for one person (widen `sign-out-phones`, keep its path
      working). Password change or reset, denial and two-step reset end rows (D10).
      (Without `kind` the route still ends the phones. It ends rows only: the version numbers no
      longer move, so the person's other kind of session stays.)
- [x] New end codes in `packages/shared/src/user/sessionEnd.ts`; the web sign-in page shows the
      reason. (A table of their own, `STAFF_SESSION_END_CODES`: released phones read an unknown
      code as an ended session and show their plain message.)
- [x] Docs: `developers/auth-and-sessions` (the "Two version numbers" table gains a sessions
      column), `admin/users`.
- [x] Phones signed in before Phase 0 keep going (Q31): their token gets one row at the next
      request (`apps/web/lib/sessions/adoption.ts`, cutoff 27 Dec 2026 20:30 UTC); browsers and
      later phone tokens without `sid` stay refused.
- Built on `feat/sessions-p1` (27 Dec 2026, Q31 on 28 Dec); the daily sweep of rows ended 30
  days ago runs from sign-ins, at most once a day per server process.
- **Done when:** on a local stack, after sign-out the session's cookie and token are refused
  (401 with the code) at the next request; an admin's end works for each kind; a browser's token
  without `sid` and a phone token without `sid` issued after the cutoff are refused; a phone
  token from before the cutoff is adopted once and its admin end holds.

### Phase 2: lifetimes in the browser

- [ ] Settings columns, admin section, bounds, the admin's record.
- [ ] Absolute and idle checks; activity route; page tracker shared across tabs; warning dialog;
      wake check; return to the page.
- [ ] Docs: `admin/organization`, `self-hosting/security-checklist` (sign-in settings),
      `clinicians/getting-started` (the idle sign-out, in plain words).
- **Done when:** in a browser on a local stack with the idle set to 2 minutes, an untouched tab
  warns at 0:00 left minus 2, signs out at the limit and returns to its page after sign-in; a tab
  with only polling running signs out; typing in a second tab keeps the first.

### Phase 3: phone (app release)

- [ ] Sign-out calls the server; the "last reached the server" rule (D6) offline and online;
      sync tokens of 1 hour for builds that state they refresh early, 24 hours for others; push
      device tied to the session; "remove patient data" handled at next contact; messages for the
      new end codes.
- [ ] Docs: `clinicians/mobile-app/index` (offline and sign-out), `self-hosting/mobile-app`.
- **Done when:** on a simulator and the Android phone: admin end reaches an online phone within
  one sync cycle; an offline phone keeps working, then ends at next contact; the wipe choice
  removes the local database; an older build still signs in and syncs.

### Phase 4: where you're signed in

- [ ] Profile list on web and phone, admin per-person list (screens above).
- [ ] Docs: `clinicians/getting-started`, `admin/users`, with screenshots from the local demo.
- **Done when:** a person signed in on two browsers and a phone sees three lines and ends one;
  the admin view shows the same.

### Phase 5: sign-in records (decided, Q5)

- [ ] `sign_in_events` table (server only, left out of backups, in `WIPE_TABLES`), written from
      `noteSignIn` in `apps/web/lib/signInLimits.ts` for every outcome, before its early return,
      and from `endStaffSession` for session ends. The `note` already carries door and factor;
      add the session id when the try made one. A failed try for an address with no account
      stores no email (as the appendix says).
- [ ] "Recent sign-ins" for the person and per person for admins, with a failures filter; a daily
      sweep deletes rows older than 12 months.
- [ ] Docs: `clinicians/getting-started`, `admin/users`, `developers/auth-and-sessions`.
- **Done when:** a test signs in through each door that calls `noteSignIn` (right, wrong, second
  step) and finds one event per try with the right door, factor and outcome; the existing
  limits-on-tries tests pass unchanged.

## Coordinating with

- **Two-factor recovery** (on `main` since PR 54): its admin reset already signs a person out
  everywhere; Phase 1 makes that end rows too.
- **Limits on sign-in tries** (on `main` since PR 60, `apps/web/lib/signInLimits.ts`): Phase 5
  hooks into its `noteSignIn`; do not add a second way of reporting sign-ins. Rebase on `main`
  before each phase.
- **CLI plan** (`docs/features/cli-sign-in/plan.md`): its Phase 3 adds sessions of kind `cli`
  and uses this plan's browser limits and sessions list; it waits for Phases 1 and 2 here.
- **Patient portal** (`origin/pp-p2-sign-in`, not merged): reuse its words for end reasons and
  its page-timer approach; do not share its table.
- **Versions plan** (`docs/features/versions-and-whats-new/plan.md`): Phase 3's "builds that
  refresh early" is told by the app's stated version or data shape from that plan.
- Do not hard-code migration numbers; generate them when the phase is built.

## Decisions

Kyle answered Q1 to Q6 on the "security-plans" board on 24 Dec 2026 (P1 to P6 in earlier
drafts of this plan). Each took the recommended choice. No questions are open.

| # | Question | Decided (Kyle, 24 Dec) |
| --- | --- | --- |
| Q1 | Phone 30 days: from the last time the phone reached the server, or from sign-in? | From the last contact, with a 90-day cap (D6) |
| Q2 | Admin ends a phone session: also remove patient data from that phone? | The admin chooses each time, off by default |
| Q3 | Bounds for the three settings | Browser idle 5 min to 8 h, browser total 1 to 24 h, phone 1 to 90 days |
| Q4 | Who sees and ends sessions | Each person their own; admins anyone's |
| Q5 | Sign-in records (appendix) | Build the small version, written in `noteSignIn` (D13, Phase 5) |
| Q6 | Sessions from before the change | Everyone signs in once after the update. Narrowed by Q31: browsers sign in once, phones keep going |

Kyle answered Q24 and Q25 on the same board on 27 Dec 2026:

| # | Question | Decided (Kyle, 27 Dec) |
| --- | --- | --- |
| Q24 | Merge Phase 0 into `main`? | Yes, once its checks pass on the current `main` |
| Q25 | A sign-in whose session row can't be written: sign in without a session, or fail? | Fail, with "Something went wrong. Try again." It only happens when the database is in trouble |

Kyle answered Q30 and Q31 on the same board on 28 Dec 2026:

| # | Question | Decided (Kyle, 28 Dec) |
| --- | --- | --- |
| Q30 | Merge Phase 1 (PR 92) into `main`? | Yes, when its checks pass |
| Q31 | Phones signed in before sessions: sign in again, or keep going? | Phones keep going and get a session at next contact; browsers sign in once. A row that can't be written fails the request, as in Q25 |

## Rules for agents working on this

- One phase per branch off `origin/main`. Sign-in and session changes wait for Kyle before
  `main`, however well they test.
- pnpm workspaces; migrations generated with Drizzle and listed in `_journal.json`; additive only.
- A new route under `/api/admin` needs a rule in `apps/web/lib/demo/policy.ts`; a new route needs
  its caller check or a line in `apps/web/lib/routeCallers.allow.ts`.
- No emails, codes or tokens in logs (`apps/web/lib/authLogs.test.ts`). No 32+ character
  random-looking literals in tests.
- Docs pages travel with the phase that changes what people see.
- Add new edge cases to the tables above in the same pull request.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Sessions written | Merged into `main` (PR 73) |
| 1 Real sign-out | Built on `feat/sessions-p1` (PR 92), with Q31; merge approved once its checks pass (Q30) |
| 2 Browser lifetimes | Not started |
| 3 Phone | Not started |
| 4 Where you're signed in | Not started |
| 5 Sign-in records | Not started (decided, Q5) |

Next task: Phase 2, once Phase 1 is on `main`.

## Appendix: sign-in records (Kyle's question on Q32)

Kyle asked: "is this a normal feature other SAAS products have? ... if you think this is overkill
I am ok with not building it out". Short answer: yes, it is normal, and a small version is worth
building.

### What large services show (checked 23 Dec 2026)

| Service | What a person sees | What an admin sees |
| --- | --- | --- |
| Google | "See devices with account access": each session, last activity, sign out of it | Workspace admins: a login audit log with event, success or failure, IP address; repeated failures within a short time may be folded into one entry |
| Microsoft 365 / Entra ID | "My Sign-ins": recent activity, searchable for unsuccessful sign-ins | Entra sign-in logs; kept 7 days on the free tier, 30 days on P1 and P2 |
| GitHub | Security log of the last 90 days; a sessions page to revoke sessions | Organization owners: an audit log of the last 180 days |
| Slack | "Sign out of all sessions" in account settings | On Pro, Business+ and Enterprise plans, owners and admins see access logs with sign-in details for all members |
| Facebook (Kyle's example) | "Where you're logged in": date, time, location and device type per login, with log out | (no organization admin) |

So yes: services keep a record of every sign-in for every user, and most show the person a list
of their own sessions. The admin view is a paid or organization feature.

### What the rules ask

- HIPAA audit controls (45 CFR 164.312(b)): "record and examine activity in information systems
  that contain or use electronic protected health information". Log-in monitoring (164.308(a)(5)
  (ii)(C), addressable): "Procedures for monitoring log-in attempts and reporting discrepancies."
- ASVS 5.0 V16.3.1 (level 2): "all authentication operations are logged, including successful and
  unsuccessful attempts", with the type of authentication or factors used. V7.5.2: people can view
  and end their active sessions.

### Recommendation for Firstline

Not overkill, if kept small. Firstline already records who opened which chart; a sign-in record is
the piece that tells an organization who was signed in at the time.

1. **Phase 4 of this plan** (the sessions list) covers the "where am I signed in" part that Google,
   GitHub and Facebook show.
2. **A sign-in record** (Phase 5, written in `noteSignIn`): one row per sign-in event: when, which account, web or phone,
   which method (password, passkey, authenticator code, staff bot approval, single sign-on), whether
   it worked, the device label and address, and session ends with their reason. Kept 12 months, then
   deleted. Shown to the person ("Recent sign-ins" under Where you're signed in) and to admins per
   person, with a filter for failures. No email address is stored for an address that has no
   account.
3. **Not built:** location lookups, unusual-sign-in alerts and risk scores (ASVS puts alerts at level
   3), and export to an outside log system. Each can come later on top of the same table.

## Sources

- OWASP ASVS 5.0.0, chapters V7 (session management) and V16 (security logging):
  https://github.com/OWASP/ASVS/tree/v5.0.0
- NIST SP 800-63B-4, reauthentication (AAL2: overall timeout no more than 24 hours, inactivity no
  more than 1 hour; AAL3: 12 hours and 15 minutes): https://pages.nist.gov/800-63-4/sp800-63b.html
- HIPAA Security Rule, 45 CFR 164.312: https://www.law.cornell.edu/cfr/text/45/164.312 and
  164.308: https://www.law.cornell.edu/cfr/text/45/164.308
- RFC 9700, OAuth 2.0 Security Best Current Practice, §2.2.2 (refresh tokens for public clients):
  https://www.rfc-editor.org/rfc/rfc9700
- NextAuth.js options (`session.maxAge`: "How long until an idle session expires"):
  https://next-auth.js.org/configuration/options
- PowerSync custom authentication (sync tokens: 24 hours at most, 60 minutes or less recommended;
  no way to revoke an issued token): https://docs.powersync.com/installation/authentication-setup/custom
- Google: https://support.google.com/accounts/answer/3067630 and
  https://support.google.com/a/answer/4580120
- Microsoft: https://learn.microsoft.com/en-us/entra/identity/monitoring-health/concept-sign-ins,
  https://learn.microsoft.com/en-us/entra/identity/monitoring-health/reference-reports-data-retention,
  https://support.microsoft.com/en-us/account-billing/view-and-search-your-work-or-school-account-sign-in-activity-from-my-sign-ins-9e7d108c-8e3f-42aa-ac3a-bca892898972
- GitHub: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/reviewing-your-security-log,
  https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/viewing-and-managing-your-sessions,
  https://docs.github.com/en/organizations/keeping-your-organization-secure/managing-security-settings-for-your-organization/reviewing-the-audit-log-for-your-organization
- Slack: https://slack.com/help/articles/360002084807-View-access-logs-for-your-workspace and
  https://slack.com/help/articles/214613347-Sign-out-of-Slack
- Facebook: https://www.facebook.com/help/211990645501187
