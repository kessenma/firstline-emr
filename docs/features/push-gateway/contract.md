# Push gateway: contract (v1)

Pinned before the build so the Go gateway (`apps/push-gateway`) and the web app
(`apps/web/lib/push/`) are built in parallel against the same shapes. Change it only through the
lead. Plan: [plan.md](./plan.md).

## Names

| Thing | Value |
| --- | --- |
| Gateway folder | `apps/push-gateway` (Go module `push-gateway`, Go 1.23 like the bots server) |
| Gateway port | `8090` (`PORT`) |
| Compose files | `docker-compose.push-gateway.yml`; optional `docker-compose.push-gateway.gorush.yml` |
| Central address | `https://push.firstline.care` |
| App topic allow-list | `care.firstline` (call rings use `care.firstline.voip`) |

## Gateway environment

| Variable | Need | Meaning |
| --- | --- | --- |
| `APNS_KEY_BASE64` | required for sending | The `.p8` key, base64 on one line |
| `APNS_KEY_ID`, `APNS_TEAM_ID` | required for sending | Apple key id and team id |
| `APNS_TOPICS` | optional | Comma list of allowed bundle ids. Default `care.firstline` |
| `GATEWAY_INSTALL_KEYS` | optional | Static mode: `name:key,name2:key2`. When set, registration routes answer 404 |
| `GATEWAY_DATA_DIR` | optional | Registry folder (default `/data`). Registry mode only |
| `GATEWAY_REGISTRATION` | optional | `open` (default) or `closed` (only the CLI adds installs) |
| `GATEWAY_SENDER` | optional | `apns` (default) or `gorush` |
| `GORUSH_URL`, `GORUSH_SANDBOX_URL` | with `gorush` | Gorush instances |
| `GATEWAY_TEST_APNS_URL` | tests only | Plain `http://` address of a fake Apple service |
| `GATEWAY_ALLOW_PRIVATE_ADDRESSES` | tests only | `true` lets the address check reach loopback/private hosts and plain http |
| `PORT` | optional | Default `8090` |

Without the Apple key the gateway starts, `/health` says `apple_key: false`, and `/v1/push`
answers 503 `{"error":"apple_key"}`.

## Routes

All bodies are JSON. Install routes take `Authorization: Bearer <install key>`.

### `GET /health`

`200 {"status":"ok","apple_key":true,"mode":"registry"|"static","sender":"apns"|"gorush","version":"<git sha or dev>"}`.
`status` is `"degraded"` (still 200) when `apple_key` is false. No counts, no install list.

### `POST /v1/push`

```json
{
  "topic": "care.firstline",
  "items": [
    {
      "token": "<hex token>",
      "environment": "prod",
      "kind": "alert",
      "platform": "ios",
      "alert": { "title": "New patient message", "body": "Open Firstline to read it", "sound": "default", "badge": 1 },
      "data": { "type": "telegram_message", "targetPath": "/messages/abc" },
      "collapse_id": "optional, max 64 chars",
      "priority": "high",
      "expires_in_s": 3600
    }
  ]
}
```

- `environment`: `prod` | `dev` (dev = Apple sandbox; refused unless the install is allowed sandbox).
- `kind`: `alert` | `voip`. A `voip` item has no `alert`; its `data` becomes the PushKit payload, sent
  with push type `voip`, topic `<topic>.voip`, priority 10. The gateway sends it as `{"call": data}`,
  the shape the app's PushKit handler reads. Alert `data` keys go at the top level of the payload.
- Empty `environment`, `kind` or `platform` mean `prod`, `alert`, `ios`.
- `platform`: `ios` only for now; anything else gets `refused` with reason `platform`.
- `data`: string values only. `alert.badge` optional int. `priority`: `high` (10, default) | `normal` (5).
- `expires_in_s`: optional. Missing: no expiration header (Apple's default). `0`: try once, don't
  store (call rings send this). Above 0: now plus that many seconds.
- 1 to 500 items. Body at most 1 MB.

`200 {"results":[{"status":"sent"},{"status":"dead","reason":"Unregistered"},...]}`, same length and
order as `items`.

| `status` | Meaning | Install does |
| --- | --- | --- |
| `sent` | Apple accepted it | nothing |
| `dead` | Apple: `Unregistered`, `BadDeviceToken`, `DeviceTokenNotForTopic`, `ExpiredToken` | turn the token off |
| `retry` | Apple 429/5xx, timeout, network | retry later |
| `refused` | topic not allowed, sandbox not allowed, platform, bad item (`bad_item`: a bad field, a non-string `data` value, a `data` key `aps`), any other Apple refusal (Apple's reason) | log, no retry |

Errors: `400 {"error":"bad_request","detail":"..."}`, `401 {"error":"key"}` (unknown or revoked key),
`413 {"error":"too_many_items"}`, `503 {"error":"apple_key"}`.

### `GET /v1/whoami`

`200 {"install_id":"in_...","name":"...","address":"https://emr.example.org"|null,"sandbox_allowed":false,"topics":["care.firstline"],"mode":"registry"|"static"}`; `401` on a bad key.

### Registration (registry mode, `GATEWAY_REGISTRATION=open`)

Two steps, so the gateway knows the install controls the address it names.

1. `POST /v1/installs/challenge` `{"address":"https://emr.example.org"}` →
   `200 {"challenge_id":"ch_...","token":"<random, 32 chars>","path":"/.well-known/firstline-push/<token>","expires_in_s":600}`.
2. The install serves `GET <address>/.well-known/firstline-push/<token>` with body exactly `<token>`
   (text/plain) while the challenge is open.
3. `POST /v1/installs` `{"challenge_id":"ch_..."}` → the gateway fetches that URL and compares →
   `201 {"install_id":"in_...","key":"<install key>","reissued":false}`. The key is shown once.
   If an active install already holds that address, the check passing proves control of it: that
   install gets a new key (the old one stops at once) and `reissued` is `true`. So a server
   restored without its stored key registers again without the operator.

Errors: `400 {"error":"bad_address","detail":"..."}`, `404 {"error":"unknown_challenge"}` (unknown
or expired), `422 {"error":"check_failed","detail":"..."}`, `429`
rate limited (10 per hour per client IP over both routes), `403 {"error":"registration_closed"}`
when `GATEWAY_REGISTRATION=closed`, `503 {"error":"busy"}` with more than 1000 open challenges.

Address rules: `https://` only, a host name (no IP literals), default port, no path; the fetch
resolves the name and refuses loopback, private, link-local and unique-local addresses, follows no
redirects, times out after 5 s and reads at most 1 KB. `GATEWAY_ALLOW_PRIVATE_ADDRESSES=true` lifts
these for local tests.

### `POST /v1/installs/rotate`

Bearer key → `200 {"key":"<new key>"}`; the old key stops working at once. Registry mode only.

## Gateway CLI (inside the container)

`push-gateway installs list` (id, name, address, created, revoked, sandbox), `installs add --name <n>
[--address <a>]` (prints a key once), `installs revoke <id>`, `installs allow-sandbox <id> on|off`,
`installs move-address <id> <address>`. The same binary without arguments runs the server.

## What the gateway stores and logs (plan D6)

- Registry file `GATEWAY_DATA_DIR/installs.json`, written atomically (temp file + rename): per install
  `id`, `name`, `address`, `key_sha256`, `created_at`, `revoked_at`, `sandbox_allowed`. Nothing else.
- Logs: start-up, errors, and Apple failure reasons with a token's last 6 characters. Never payloads,
  titles, bodies, full tokens, keys or request logs.

## Web side

| Variable (web app) | Meaning |
| --- | --- |
| `PUSH_GATEWAY_URL` | Gateway address. Default `https://push.firstline.care` |
| `PUSH_GATEWAY_ENABLED` | `true` turns push on at start (the installer sets it); otherwise the admin switch decides |
| `PUSH_GATEWAY_KEY` | A key issued by hand; wins over a stored one |
| `PUSH_TOPIC` | App bundle id. Default `care.firstline`; an organization with its own copy of the app sets its own |
| `TELEGRAM_BOTS_URL` | The optional bots container (not push). Default `http://telegram-bots:8080`, read only in `lib/telegramBots.ts` |

Registration uses the install's origin from `NEXTAUTH_URL`. The gateway, not the install, enforces
https. The stored key is sealed with `TOTP_ENCRYPTION_KEY`; without it, registration stops.

`apps/web/lib/push/gateway.ts` is the only file that sends to the gateway. It exports:

```ts
export interface AlertContent { title: string; body: string; data?: Record<string, unknown>; collapseKey?: string; priority?: "high" | "normal"; ttlMs?: number }
// data is widened so the old path's payloads stay byte-identical; the gateway path turns values into strings.
export interface AlertDeliveryOptions { staffBotNotice?: StaffBotNotice; alreadyByBot?: string[] } // for the D7c fallback
export interface AlertResult { sentUserIds: string[]; failedUserIds: string[]; deadTokens: number }
export async function sendAlerts(userIds: string[], content: AlertContent, opts?: AlertDeliveryOptions): Promise<AlertResult>;
export async function sendRing(opts: VoipCallPushOptions): Promise<VoipPushResult>; // types from today's lib/voipPush.ts
```

`apps/web/lib/push/status.ts` holds the gateway health and whoami reads (`apnsAvailable()`). The bots container's
health is read in `apps/web/lib/telegramBots.ts`.
