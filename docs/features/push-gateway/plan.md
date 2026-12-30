# Central push gateway and a bots-only container: plan

Status: Phases 0-4 built and the docs written on branch `feat/push-gateway` (25 Dec 2026); not
merged, not deployed. See Tracking at the end. Code facts read on `main` at `18a28cf2` (24 Dec 2026). Live servers read the
same day (read-only). Kyle answered all 13 questions on 25 Dec 2026 (Decisions from Kyle, below).
No open questions. Routes and shapes: [contract.md](./contract.md).

Kyle, 25 Dec 2026, overnight: "put it on a branch, update the docs, and then add it to the roadmap on
main with the corresponding branch name" and "I give you permission to complete all the phases
tonight". So every phase is built on `feat/push-gateway` (Phase 4 too: the branch merges after
`patient-portal` and `feat/storage-p2`, which keeps Q11's order), and the roadmap entry is on `main`.
The live part of Phase 5 (DNS, the Coolify app, the Apple key) waits: Q10 says ask right before, and
nothing can be tested until the app is on the App Store.

## Goal

Kyle, 24 Dec 2026: the push-notification logic becomes one central server, run as its own
container on the server that hosts the marketing site. A client install runs Telegram bots (staff
bot, patient intake bot) without any push code tied to them.

So, two images where there is one today:

- **`push-gateway`** (central, one copy, run by Kyle): holds the App Store app's Apple key and
  sends pushes and call rings for every self-hosted install that registers with it. No Telegram, no
  access to any install's database. It is the only push server for the App Store app (Q1).
- **The bots container** (one per install, optional): patient bot, staff bot, their send queue,
  follow-up messages and the OpenEMR sending ticker. No Apple key, no Gorush, no push routes.

The install's **web app** talks to the gateway itself, so push works on an install that runs no
bots, and bots work on an install that has no push.

## Why this is needed

- `apps/notifications-server` is one Go binary with five jobs: patient bot (`main.go`,
  `handlers.go`), staff bot and its queue (`staffbot.go`, `outbox.go`), follow-ups (`cron.go`), the
  OpenEMR ticker (`autosend.go`), and push (`push.go`, `pusher.go`, `voip.go`, routes
  `/api/push/send`, `/api/push/send-batch`, `/api/push/voip`, `/api/push/stats` in `main.go`).
- Push needs the install's database: `push.go` reads `push_devices` at send time, and `voip.go`
  writes `is_active = false` for dead tokens. So the push code can't move to a central server
  as it is; the device lookup has to stay on the install.
- `docker-compose.notifications.yml` puts `gorush-init`, `gorush`, `gorush-sandbox` and
  `notifications-server` in one resource. The starter stack (`docker-compose.yaml`) already runs
  `notifications-server` without Gorush, which is how self-hosted installs run today.
- The docs and installer say a self-hosted server can't push to the App Store app, because the
  publisher's key stays on Firstline's servers (`services/telegram-bot.mdx`,
  `leadership/data-and-privacy.mdx`, `self-hosting/quick-install.mdx`, the
  `push` feature text in `packages/shared/src/server-config/registry.ts`, `scripts/install/install.sh`
  around line 634). A central gateway is what lets them push without the key leaving Firstline.

## How other self-hosted projects do it (checked 24 Dec 2026)

| Project | Store apps push through | Who may use it | What the relay sees |
| --- | --- | --- | --- |
| Mattermost | Hosted push proxy run by Mattermost (HPNS paid, TPNS free for non-commercial). Own builds need their own proxy | Paid plans; TPNS anyone, no SLA | Message text by default; "ID-only" option (phone fetches text from its server) on paid plans |
| Rocket.Chat | `gateway.rocket.chat`, run by Rocket.Chat | Registered workspaces that accept the cloud privacy terms; free plan 10,000 pushes a month | Text unless a premium plan hides it |
| Matrix (Sygnal) | The app publisher's push gateway; the homeserver calls `POST /_matrix/push/v1/notify` | Set by the app's publisher | `event_id_only` format sends IDs only; the gateway answers which push keys Apple rejected so the homeserver drops them |

The shape here follows all three: the install keeps the device list and decides who gets what; the
publisher's gateway holds the key, signs and forwards, and answers per token.

## Outcome we want

- One `apps/push-gateway` service, its own compose file, deployed as its own Coolify app on the
  site server (`178.104.93.199`, which serves firstline.care, docs and the demo) at
  `push.firstline.care`.
- The web app sends pushes and call rings to `PUSH_GATEWAY_URL` with its own install key, reads
  `push_devices` itself, and turns off tokens the gateway reports as dead.
- The bots container has no push code, no Apple settings and no Gorush. It can be left out of an
  install entirely.
- An organization that publishes its own copy of the app runs the same `push-gateway` image with
  its own key, pointed to by the same `PUSH_GATEWAY_URL` (Q13: kept).
- The installer walks a new admin through notifications: the staff bot and the central push
  gateway, both off unless the admin says yes (Q3).
- When push stops working, admins see it in their in-app notifications, and people linked to the
  staff bot get their notices there (Q9).
- The phone app needs no new build: it already asks `/api/server-info` whether Apple push is there
  (`apps/mobile/src/hooks/useServerInfo.ts`) and registers its token with the install.

## Non-goals

- Android push (needs a Firebase setup in the app; the gateway's request leaves room for it).
- "ID-only" pushes where the phone fetches the text (needs a notification service extension and an
  app release). Listed as a later phase only.
- Moving the OpenEMR ticker out of the bots container. It stays there (the web app has no
  scheduler); without bots it runs while an admin has Data Exchange open, as today.
- Changing how Telegram bots work, link people or queue messages.

## Decisions from Kyle (25 Dec 2026)

| Q | Question | Decision |
| --- | --- | --- |
| Q1 | Who may use the central gateway | Kyle, in his words: "I'd have the sole control of the self hosted notification server and then others could send their requests to it. And my server would process all requests to the corresponding mobile apps connecting to their self hosted instance." Read as: Kyle's gateway is the one push server for the App Store app; every self-hosted install registers and sends to it; no third-party push service is involved |
| Q2 | How an install gets its key | Both: self-service from the admin dashboard with the address check, and a command on the gateway for special cases |
| Q3 | Push on a new install | Off until an admin turns it on. The installer gets a notifications step that guides the admin through the staff bot and the central gateway |
| Q4 | Notice detail through the gateway | Keep the organization's setting now; ID-only pushes are a later phase (needs the app on the store; DUNS number pending) and go on the docs roadmap |
| Q5 | Gorush | Drop it from the default path; keep its code to come back to if the direct path doesn't work (D2) |
| Q6 | Name of the per-install container | `telegram-bots` |
| Q7 | One bots container or one per bot | One container, each bot on when its token is set |
| Q8 | Limits on the gateway | No limits, and no central telemetry or tracking for now. Revisit if abuse shows up |
| Q9 | Gateway can't be reached | Keep the push and retry for a few minutes; report the error to admins in their notifications; the staff bot takes over for people linked to it |
| Q10 | DNS and first deploy | Ask right before. Address: `push.firstline.care`, set up with the Namecheap tools and the Coolify CLI |
| Q11 | Order against the portal and storage branches | Gateway and web phases now; take push out of the bots server after both merge. Kyle: "if those branches are ready to merge we can" (their state on 25 Dec: see Coordinating with) |
| Q12 | The old Fajr Mission EMR app | Only `care.firstline` gets pushes |
| Q13 | Own-copy publishers run their own gateway | Keep it (25 Dec 2026): same image in static-key mode, one env setting (D4) |

## Coordinating with

- `feat/storage-p2` (PR 89, draft, compliance lead, thread 7909): 5 commits on top of `main`, merges
  cleanly on 25 Dec. Waiting for Kyle.
- `patient-portal` (patient-portal lead, thread 8377, no PR yet): 84 commits ahead and 228 behind
  `main`, conflicts with `main`. Its lead lists "your OK on R2-Q19, then the merge to main and a deploy
  check" as next.
- Phases 0 to 3 and 5 don't touch `apps/notifications-server`, so neither branch blocks them. Phase 4
  rebases on `main` after both have landed.
- Dependabot PRs 43 and 75 change `apps/notifications-server/go.mod`; merge them before Phase 4 or
  let Phase 4 take their versions.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Push code reads and writes the install's database | `push.go` (`GetUserDeviceTokens`), `voip.go` (`deactivateDeviceToken`) | The device lookup moves to the web app; the gateway gets tokens, never a database |
| F2 | Ordinary pushes go through Gorush with `GORUSH_CORE_SYNC: "false"`: the answer comes before Apple's, so dead tokens are never turned off. Call rings skip Gorush for exactly this reason and use `apns2` | `docker-compose.notifications.yml`, `voip.go` header comment, `apps/web/lib/voipPush.ts` | The gateway can use `apns2` for both kinds and drop Gorush (three containers). Per-token answers come back to the install |
| F3 | The web app already has one door for notices: `deliver()` picks push or staff bot per person and shapes the text with the organization's push detail level (default `minimal`: no patient name, no message text) | `apps/web/lib/delivery/index.ts`, `packages/shared/src/org/privacySettings.ts` | The new send path plugs in behind `deliver()`; the privacy rule needs no change |
| F4 | Push callers in the web app: `deliver()` via `lib/pushNotifications.ts`, call rings via `lib/voipPush.ts` (3 routes under `app/api/calls/`), plus 8 status or test callers of the notifications server or Gorush: `app/api/admin/push-devices/[id]/test/route.ts`, `app/api/notifications/health/route.ts`, `app/api/notifications/stats/route.ts`, `app/api/notifications/gorush-health/route.ts`, `app/api/admin/notifications/validate-apns/route.ts`, `lib/admin/setupChecklist.ts`, `lib/server-config/checks.ts`, `components/adminDashboard/sections/notifications/PushNotificationsMonitorViewModel.ts` | grep of `NOTIFICATIONS_SERVER_URL`, `GORUSH_URL` | Each one is classified in Phase 0: push (moves to the gateway) or bots (stays) |
| F5 | "Does this server have Apple push" is written by the **staff bot**: `apns_configured` in `staff_bot_settings`, set on each staff-bot heartbeat. Without a staff bot running, the app is told there is no push | `staffbot.go` (`apnsConfigured()`), `app/api/server-info/route.ts` | The web app answers this itself from the gateway setting and a cached check; the column goes |
| F6 | The default APNs topic in code is `com.fajr.emr` (the older "Fajr Mission EMR" listing, live on the App Store). The current app is `care.firstline` (TestFlight only, 1.0.141). `push_devices` has no bundle column | `pusher.go` (`defaultBundleTopic`), `apps/mobile/ios/FajrEMR.xcodeproj`, `asc status` | The gateway signs for an allow-list of topics; the default becomes `care.firstline` |
| F7 | Nothing on the site server runs push or bots today. The demo web app there sends no push (`isDemo()` in both senders) | `docker ps` on `178.104.93.199`; `lib/pushNotifications.ts`, `lib/voipPush.ts` | The gateway is a new app with nothing to migrate. The demo stays push-free |
| F8 | Site server headroom on 24 Dec 2026: 3.8 GB RAM, 2 vCPUs, about 2.0 GB available, 866 MB of swap in use. Coolify builds images on the server | `free -m`, `docker ps` | A Go gateway is tens of MB at run time; the build is the peak. Deploy when nothing else is building |
| F9 | Two unmerged branches change the Go server heavily: `patient-portal` (portal ticks, about 1,750 lines in 9 Go files) and `feat/storage-p2` (file encryption, about 760 lines in 10 files, held by the compliance lead) | `git diff --stat origin/main...<branch> -- apps/notifications-server` | The gateway lives in a new folder. Taking push out of the bots binary and any rename wait for both merges |
| F10 | The dev compose file carries a Caddy label for `notifications.dev.firstline.care`, which has no DNS record | `docker-compose.notifications.yml` | Dropped in the bots-side phase |
| F11 | `push_devices` is in no sync rule; tokens live only on the install's server | grep of sync rules | Moving the lookup to the web app touches no phone schema |
| F12 | The installer text still says the central push server "only serves organizations Firstline hosts"; the docs dropped that wording for Compliance Q48 ("Firstline doesn't host organizations' data") | `scripts/install/install.sh` around line 634 | Rewritten with the new wording in the docs phase |

## Architecture decisions

**D1. The install keeps the device list; the gateway is a signer and forwarder.** The web app reads
`push_devices`, builds the text at the organization's detail
level, and sends `{topic, items: [{token, environment, kind, payload}]}` to the gateway. The gateway
signs with the Apple key, sends, and answers per token (`sent`, `dead`, `retry`, `refused` with
Apple's reason). Rejected: a central device registry. It would put staff device lists of every
organization on Firstline's server, against Compliance Q48.

**D2. The gateway talks to Apple directly with `apns2`, for alerts and call rings** (already a
dependency, already used for rings). One client per gateway (production and sandbox), synchronous
answers. Gorush is off the default path: its async mode hides dead tokens (F2) and it needs one
container per Apple environment. Kyle (Q5) wants its code kept to come back to, so the gateway has a
small sender interface with two implementations: `apns2` (default) and the Gorush client moved over
from `pusher.go` (`GATEWAY_SENDER=gorush`), with the Gorush containers in an optional
`docker-compose.push-gateway.gorush.yml`. The Gorush sender is compile-checked and unit-tested
against a fake Gorush; it is not deployed. With it, dead tokens are not reported (Gorush answers
before Apple).

**D3. The web app sends; the bots container is not on the push path.** Both senders (`deliver()`
and `sendVoipCallPush`) call one new module, `apps/web/lib/push/gateway.ts`. Rejected: keeping a
push client inside the bots container, which is the coupling Kyle wants gone.

**D4. One image, two ways to run it.** `push-gateway` reads either static keys from env
(`GATEWAY_INSTALL_KEYS`, for a publisher's own copy with one install) or its registry of installs
(Firstline's central copy). Same API either way, versioned under `/v1/`, and old versions kept
answering: installs update on their own schedule.

**D5. Each install has its own key.** Sent as `Authorization: Bearer`, stored hashed on the gateway,
revocable one at a time. The install keeps it in its own settings (encrypted like other server-side
secrets) or as `PUSH_GATEWAY_KEY` in env. Keys come from self-service registration or a command on the gateway (Q2).

**D6. The gateway keeps no message content and no usage records (Q8).** It never logs or stores
payloads, tokens or anything about people. Per install it keeps only: id, address, key hash,
created, revoked, and whether sandbox tokens are allowed. No counts, no last-used times, no
per-request log lines (errors only, with a token's last 6 characters). No usage limits (Q8); the only
caps are on outside input: 500 items per request and a rate limit on the open registration route.
Storage: one small JSON file on a volume, written atomically (installs are few), so it shares no
database with the demo on the same server and adds no dependency. Shapes: [contract.md](./contract.md).

**D7. Push is something the admin turns on (Q3).** The Notifications section shows what leaves the
server (token, notice text at the chosen detail level, call ringer's name) beside the switch.
`/api/server-info` says `apns: true` only when it is on and the last gateway check passed (F5).

**D7b. The installer has a notifications step (Q3).** In `scripts/install/install.sh`, after the
patient bot: it explains the two ways staff get notices (staff Telegram bot, iPhone push through
Firstline's gateway), asks about each, and shows what leaves the server for push. A yes to push sets
`PUSH_GATEWAY_ENABLED=true` on the web app; the web app registers itself on first start, once its
address answers (the address check needs a live server, which the installer doesn't have yet). The
setup checklist in the admin dashboard repeats the step for installs made without the installer.

**D7c. Failed pushes are retried, then reported (Q9).** A push the gateway couldn't take (`retry`, a
timeout, the gateway down) stays in a small queue in the web process and is tried again after 15 s,
30 s, 60 s and 120 s (about 4 minutes). In-memory is enough: the web app runs as one long-lived
process, and a redeploy dropping a few minutes of retries is accepted. After the last try:
people linked to the staff bot get the notice there (when the staff bot is on), and admins get one
in-app notification per problem per hour ("iPhone push isn't reaching phones: the push gateway
can't be reached", "...: this server's gateway key was refused"). While the gateway is known to be
down, new notices for linked people go to the staff bot at once instead of waiting. Dead tokens and
`refused` answers are not retried.

**D8. The bots container keeps every bot and background job that needs the install's database.** It
becomes optional in the full sense: none of its parts are needed for push, sign-in or sync.

**D9. The gateway API leaves room for Android** (`kind` and `platform` per item). Not built (non-goal).

**D10. Topic allow-list is `care.firstline` only (Q12).** The built-in `com.fajr.emr` default goes.

## The gateway API (v1, sketch)

| Route | Who | Does |
| --- | --- | --- |
| `GET /health` | anyone | `ok` plus whether the Apple key loaded; no counts, no install list |
| `POST /v1/push` | install key | Up to 500 items. Answer: one result per item in order (`sent` / `dead` / `retry` / `refused` + reason) |
| `POST /v1/installs` | open, rate-limited | Self-service registration (Q2): install address, proof of control, returns the key once |
| `POST /v1/installs/rotate` | install key | New key, old one ends |
| `GET /v1/whoami` | install key | The install's own status (active, sandbox allowed, allowed topics): used by the admin card |

Admin on the gateway is a small CLI inside the container (`push-gateway installs
list|add|revoke|allow-sandbox`), not a web page. `add` is the by-hand path of Q2: it prints a key
once, for an organization to put in Coolify as `PUSH_GATEWAY_KEY`.

## Flows

**A notice (message, new patient, task):**

```
web: deliver()  -> preferences, staff-bot routing (unchanged)
     push part  -> lib/push/gateway.ts: read push_devices (alert kinds, active)
                -> POST PUSH_GATEWAY_URL/v1/push  (install key)
gateway         -> check key, topic allow-list -> apns2 -> Apple
                <- per-item results
web             -> results 'dead': push_devices.is_active = false
```

**A call ring:** the same path with `kind: voip`; the call routes keep their "not reachable" logic
from the per-item answer (today's `delivered/failed` counts).

**Gateway down or refusing (D7c):**

```
web: gateway timeout / 5xx / retry   -> in-memory queue: 15 s, 30 s, 60 s, 120 s
     still failing                   -> staff bot for linked people (if on)
                                     -> admins: one in-app notice per problem per hour
     key refused (401/403)           -> no retry; admins told at once
```

## Admin experience

- **Notifications → Push** card: switch (off by default), "what leaves this server" text that
  follows the detail level picked in Privacy Settings, gateway status (last check, last send, counts
  today, kept on the install), the install's registration state, and the last problem (D7c) with its time.
- The setup checklist and server-config checks report **push** and **bots** as two items.
- The admin cannot see or change the key (Kyle's rule: secrets only as a hint, first and last two
  characters). Rotate is a button that asks first.
- The Push Notifications Monitoring page loses its Gorush checks and shows the gateway's answer instead.
- The gateway shows nothing about installs' traffic (D6): Kyle sees registered installs with the CLI, not counts.

## Edge cases

**Identity and keys**

| Case | Handling | Phase |
| --- | --- | --- |
| Two installs register the same address | Second one is refused; the CLI can move the address to a new key | 3 |
| An install is restored from backup on a new server | The push settings table isn't in backups, so push starts off; when the admin turns it on, registration proves the address again and the gateway gives the same install a new key | 3 |
| A key leaks | Rotate from the admin card; Kyle can revoke on the gateway | 3 |
| A key from a test server is used on production | Separate keys per install; nothing stops it and nothing records it (D6) | 3 |
| Self-service registration before the address answers | The web app tries again on each start and from the admin card; the installer never registers (D7b) | 3 |

**Delivery**

| Case | Handling | Phase |
| --- | --- | --- |
| Apple says `Unregistered` or `BadDeviceToken` | `dead` → install turns the token off (today only call rings do this, F2) | 1, 2 |
| A debug build's sandbox token | `environment: dev` goes to Apple's sandbox. Central gateway accepts sandbox only for installs marked as test (CLI flag), to stop debug builds of others riding on it | 1, 3 |
| A token from the old `com.fajr.emr` app | `refused: topic`: only `care.firstline` is allowed (Q12, D10) | 1 |
| Gateway slow | 5 s timeout on the web side; a notice never holds a request open longer; then the retry queue (D7c) | 2 |
| A big announcement to everyone | Batches of 500. No per-install pacing (Q8): one install's flood can slow the others; revisit if it happens | 1 |
| Web app redeploys with pushes waiting to retry | Dropped (in-memory, D7c); the in-app notices are unaffected | 2 |
| Gateway down for an hour | Each notice tries for about 4 minutes; admins get one notice per hour, not one per push | 2 |
| Gorush sender switched on (D2) | Works without dead-token reports; the admin card says so | 1 |

**Privacy and data leaving the server**

| Case | Handling | Phase |
| --- | --- | --- |
| Detail level `full` through Firstline's gateway | Allowed: the organization's setting stays (Q4). The data-and-privacy page names the gateway as a hop; ID-only is Phase 6 | 2, 5 |
| A call ring carries the caller's display name | Disclosed on the card; same as today towards Apple | 2 |
| Gateway logs | Errors only, with token tails (D6); a test greps the log output of the suite for payload text | 1 |

**Operations**

| Case | Handling | Phase |
| --- | --- | --- |
| Gateway redeploy | Requests during the gap fail; the retry queue catches them (D7c) | 2 |
| Apple key replaced | New env value, redeploy; `GET /health` says whether it loaded | 5 |
| Old install still sending to `notifications-server` push routes | Pre-production: no compatibility layer; the release notes say to set the gateway | 4 |
| Bots container missing | Push, sign-in and sync unaffected; Data Exchange's "background sender isn't running" stays | 4 |

## Phases

**Phase 0: one push door in the web app (no behaviour change).**
- [ ] `apps/web/lib/push/gateway.ts` with `sendAlerts()` and `sendRing()`, for now calling the
      notifications server exactly as `lib/pushNotifications.ts` and `lib/voipPush.ts` do.
- [ ] Both files and the 8 callers in F4 go through it or through a `lib/push/status.ts`; a guard
      test fails on `NOTIFICATIONS_SERVER_URL` or `GORUSH_URL` outside those two files.
- [ ] `push.apns` in `server-info` read through one function (still the staff-bot column).
- Done when: web tests and type check pass unchanged, the guard test exists and bites.

**Phase 1: `apps/push-gateway` (new folder, nothing deployed).**
- [ ] Go service: `/health`, `/v1/push` with per-item results, `apns2` prod and sandbox clients,
      topic allow-list (`care.firstline`), static-key mode (`GATEWAY_INSTALL_KEYS`), log redaction
      (reuse the idea of `logsafe.go`), errors-only logging (D6).
- [ ] Sender interface; the Gorush client copied from `apps/notifications-server/pusher.go` as the
      second sender behind `GATEWAY_SENDER=gorush` (D2), plus
      `docker-compose.push-gateway.gorush.yml` with `gorush-init`, `gorush`, `gorush-sandbox`
      (internal only, no published port).
- [ ] Tests against a fake APNs (`httptest` server behind `apns2`) and a fake Gorush: sent, dead,
      retry, refused topic, bad key, oversize batch, no payload text or token in logs.
- [ ] `docker-compose.push-gateway.yml`, Dockerfile (non-root, read-only root, no published port).
- Done when: `go vet` and `go test` pass, and a local run answers a curl table.

**Phase 2: the web app sends to the gateway.**
- [ ] `lib/push/gateway.ts` reads `push_devices` (alert kinds without `ios_voip`, active, as
      `push.go` does today; its per-person switch is hard-coded on there, so none is added) and posts to `PUSH_GATEWAY_URL`; turns off `dead`
      tokens; the retry queue, staff-bot fallback and admin notices of D7c.
- [ ] Without `PUSH_GATEWAY_URL` it keeps the old path through the notifications server, until Phase 4.
- [ ] `server-info` `push.apns` from the gateway setting plus a cached `whoami`/`health` check.
- [ ] e2e on a scratch database: web + local gateway + fake APNs; a dead token gets turned off; with
      the gateway stopped, a notice is retried, then reaches a fake staff bot and one admin notice
      appears (and only one for a second failure within the hour).
- Done when: a notice and a ring reach the fake APNs through the gateway on a local stack, and the
  gateway-down case behaves as above.

**Phase 3: keys, the admin card, the installer step (central mode).**
- [ ] Gateway registry (JSON file, D6 fields only), self-service registration with the address check
      and a rate limit on that route, rotate, CLI `list|add|revoke|allow-sandbox` (Q2).
- [ ] Admin Notifications → Push card (D7), key storage, setup checklist split, register on start
      when `PUSH_GATEWAY_ENABLED` is set (D7b).
- [ ] Installer notifications step (D7b) in `scripts/install/install.sh`, and the site's install
      transcript (`apps/site/components/install/transcript.ts`) to match.
- Done when: a fresh local install turns push on from the dashboard and sends one notice; a second
  one with `PUSH_GATEWAY_ENABLED=true` in its env registers itself on its first start.

**Phase 4: push leaves the bots container** (after `patient-portal` and `feat/storage-p2` merge, F9).
- [ ] Remove `push.go`, `pusher.go`, `voip.go`, `gorush-config.yml`, `fcm-key.json.example`, the
      `/api/push/*` routes, the `apns` health part and `apns_configured` writes. The column stays
      (the deploy gate refuses a drop while the running release reads it); a later release drops it. (The Gorush code lives on in the gateway, D2.)
- [ ] Compose: Gorush services out of `docker-compose.notifications.yml` and the local file; the
      Caddy label (F10) out.
- [ ] Rename to `telegram-bots` (Q6): folder `apps/telegram-bots`, compose file
      `docker-compose.telegram-bots.yml`, service name, `NOTIFICATIONS_SERVER_URL` →
      `TELEGRAM_BOTS_URL`, CI paths, docs code references. No old-name fallback (pre-production).
- [ ] Old path in `lib/push/gateway.ts` removed; env registry (`registry.ts`) updated.
- Done when: `go test` passes in `apps/telegram-bots`, `grep -ri apns apps/telegram-bots` finds nothing, web e2e green.

**Phase 5: deploy on the site server, docs.**
- [ ] Ask Kyle right before (Q10). Then: A record `push.firstline.care` → `178.104.93.199` with the
      Namecheap tools, Coolify app on that server from `docker-compose.push-gateway.yml` with the
      Coolify CLI (`--context firstline`), Apple key in its env, volume for the registry file. Deploy when
      nothing else is building there (F8).
- [ ] Check from outside: `/health`, a test send to Kyle's TestFlight phone from the test install.
- [ ] Docs (inventory below), installer text (F12), site install page, and two roadmap entries on
      `about/roadmap.mdx`: ID-only pushes (Q4) and Android push.
- Done when: Kyle's iPhone gets a push from the test install with no Apple key on that server.

**Phase 6 (later, needs the app on the store): ID-only pushes (Q4).** A notification service
extension in the iPhone app fetches the text from the install with an opaque id; the gateway and
Apple see only the id. Waits for the App Store listing (DUNS number pending).

## Docs inventory

Must change (owner: the phase that ships the behaviour, shared pages in Phase 5):
`publishing/push.mdx`, `services/telegram-bot.mdx`, `services/staff-bot.mdx`,
`leadership/data-and-privacy.mdx`, `self-hosting/quick-install.mdx`, `self-hosting/mobile-app.mdx`,
`clinicians/mobile-app/notifications-calls-dictation.mdx`, `publishing/index.mdx`,
`about/how-it-works.mdx`, `admin/notifications.mdx`, `self-hosting/security-checklist.mdx`,
`developers/local-development.mdx`, `self-hosting/overview.mdx`; the site's
`components/install/InstallPageView.tsx` and `components/install/transcript.ts`; the `push` text in
`packages/shared/src/server-config/registry.ts`; `scripts/install/install.sh`. A new page
`services/push-gateway.mdx`.

Check, likely link only: the other 19 pages that name the notifications server (count-mode grep
of `apps/docs/content`).

## Open questions

None. New ones go on the survey board `push-gateway` with a default.

## Rules for agents working on this

- Read `CLAUDE.md`, `AGENTS.md` and `apps/notifications-server/CLAUDE.md` first.
- One phase per branch. Phase 4 starts only after `patient-portal` and `feat/storage-p2` are on
  `main`; run `./sync.py holds apps/notifications-server` in `~/ws/oe-survey` before it.
- Never print the Apple key, install keys or tokens; tests use short obviously fake values (no
  32+ character literals: secret scanners flag them).
- Docs travel with the phase that ships the behaviour. Add new edge cases to the table in the same PR.
- No change on a live server or DNS without Kyle's go in the topic.

## Tracking

All built on `feat/push-gateway` on 25 Dec 2026 overnight (Kyle's clearance in the status line at
the top). Not merged to `main`; not deployed.

| Phase | Status |
| --- | --- |
| 0 | built: `lib/push` is the one push door; guard test |
| 1 | built: `apps/push-gateway` (apns2 and the kept Gorush sender), Dockerfile, compose files, CI job |
| 2 | built: web sends to the gateway; retry, staff-bot fallback, admin notices |
| 3 | built: `push_gateway_settings` (migration 0108; 0100 before main took that number), registration, admin iPhone Push card, installer step |
| 4 | built on the branch: `apps/telegram-bots` (no push), env and compose renames. Main merged in on `merge/push-gateway` (30 Dec 2026), before `patient-portal`: Kyle's call (notification-taps survey Q1) |
| 5 | docs written (marked not live). Live part waits: DNS, Coolify app, Apple key (Q10: ask Kyle right before) |
| 6 | later, needs the App Store listing |

Checked locally: the web app's real `lib/push` against the real gateway binary and a fake Apple
service on a scratch database (register, alerts, a dead token turned off, sandbox refused, rings
with push type voip and expiration 0, rotate, re-register after a restore, gateway down).

Before merging to `main`:

1. `feat/storage-p2` and `patient-portal` are on `main`; merge `main` into this branch. Their
   changes to `apps/notifications-server` land in `apps/telegram-bots` (the rename commit is a pure
   `git mv`, so git follows it). Renumber migration 0100 if `main` has taken that number.
2. Rerun: Go tests in both Go folders, web types and tests, code-refs, docs build.
3. The env renames need the live web app's Coolify env updated in the same deploy:
   `NOTIFICATIONS_SERVER_URL` → `TELEGRAM_BOTS_URL` (only if a bots container runs), and drop
   `GORUSH_*`, `APNS_*`, `NEXT_PUBLIC_NOTIFICATIONS_SERVER_URL` from the web app.

When the app is on the App Store (Phase 5 live):

1. Kyle's go. A record `push.firstline.care` → `178.104.93.199`; Coolify app from
   `docker-compose.push-gateway.yml` with `APNS_KEY_BASE64`, `APNS_KEY_ID`, `APNS_TEAM_ID`.
2. `curl https://push.firstline.care/health` says `apple_key: true`.
3. On the demo/test install: turn on Admin → Notifications → iPhone Push; it registers. Send the
   test push to a phone with the App Store build; ring a call; check the dead-token path by
   deleting the app and sending again (the device row turns inactive).
4. TestFlight builds use the production environment too; debug builds need
   `installs allow-sandbox <id> on`.

## Sources

- Mattermost, push notification server settings:
  https://docs.mattermost.com/administration-guide/configure/push-notification-server-configuration-settings
- Rocket.Chat, push settings and gateway: https://docs.rocket.chat/docs/push
- Matrix push gateway API: https://spec.matrix.org/v1.19/push-gateway-api/
- Sygnal, applications guide: https://github.com/matrix-org/sygnal/blob/main/docs/applications.md
