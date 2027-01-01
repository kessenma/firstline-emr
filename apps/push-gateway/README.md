# Push gateway

Signs and forwards iPhone pushes and call rings for self-hosted Firstline installs. It holds the App
Store app's Apple key; installs keep their own device lists and send tokens plus the notice text.
It has no database and no access to any install.

Plan: [`docs/features/push-gateway/plan.md`](../../docs/features/push-gateway/plan.md).
Routes and shapes: [`docs/features/push-gateway/contract.md`](../../docs/features/push-gateway/contract.md).

## Two ways to run it

- **Registry mode** (default, Firstline's central copy): installs register themselves or are added
  with the CLI. The registry is one JSON file, `GATEWAY_DATA_DIR/installs.json`.
- **Static mode** (a publisher's own copy): `GATEWAY_INSTALL_KEYS=name:key,...`. Registration and
  rotate answer 404. Static installs may send sandbox (debug build) tokens.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `APNS_KEY_BASE64` | | The `.p8` key, base64 on one line. Needed to send |
| `APNS_KEY_ID`, `APNS_TEAM_ID` | | Apple key id and team id. Needed to send |
| `APNS_TOPICS` | `care.firstline` | Comma list of allowed bundle ids. Call rings use `<topic>.voip` |
| `GATEWAY_INSTALL_KEYS` | | Static mode: `name:key,name2:key2` (keys at least 16 characters) |
| `GATEWAY_DATA_DIR` | `/data` | Registry folder (registry mode) |
| `GATEWAY_REGISTRATION` | `open` | `closed`: only the CLI adds installs; the registration routes answer 403 |
| `GATEWAY_SENDER` | `apns` | `gorush` sends through Gorush instead (see below) |
| `GORUSH_URL`, `GORUSH_SANDBOX_URL` | | Gorush instances, with `GATEWAY_SENDER=gorush` |
| `PORT` | `8090` | Listen port |
| `GATEWAY_ALLOW_PRIVATE_ADDRESSES` | | Tests only. `true` lets registration reach local addresses and plain http |
| `GATEWAY_TEST_APNS_URL` | | Tests only. A plain `http://` fake Apple service (HTTP/2 without TLS) |

Without the Apple key the gateway starts, `/health` says `"apple_key": false` and `/v1/push`
answers 503.

## Routes

| Route | Auth | Does |
| --- | --- | --- |
| `GET /health` | none | `status`, `apple_key`, `mode`, `sender`, `version`. No counts |
| `POST /v1/push` | install key | 1 to 500 items, one result per item in order: `sent`, `dead`, `retry`, `refused` |
| `GET /v1/whoami` | install key | The install's id, name, address, sandbox flag, allowed topics, mode |
| `POST /v1/installs/challenge` | none, rate-limited | Step 1 of registration: a token to serve at `/.well-known/firstline-push/<token>` |
| `POST /v1/installs` | none, rate-limited | Step 2: the gateway fetches the token, then returns the install key once. An address already registered gets that install a new key (`reissued: true`) |
| `POST /v1/installs/rotate` | install key | New key; the old one stops at once (registry mode) |

Install keys go in `Authorization: Bearer <key>`. They are shown once and stored as SHA-256 only.

`expires_in_s` per item: missing → no `apns-expiration` header (Apple's default); `0` →
`apns-expiration: 0` (try once, don't store; call rings use it); more than 0 → now plus that many
seconds (at most 30 days).

Apple's answers map to results like this: `Unregistered`, `BadDeviceToken`,
`DeviceTokenNotForTopic` → `dead`; 429 and 5xx, timeouts and network errors → `retry`; anything else
Apple refuses → `refused` with Apple's reason. The gateway itself refuses an item with reason
`topic`, `sandbox`, `platform` or `bad_item`.

Registration checks the address: `https://`, a host name, default port, no path. The fetch resolves
the name, refuses non-public addresses (loopback, private, link-local, unique-local and similar),
dials the IP it checked, follows no redirects, stops after 5 s and reads at most 1 KB. Both
registration routes together allow 10 requests an hour per client IP.

## CLI

The same binary; inside the container:

```sh
docker exec <container> push-gateway installs list
docker exec <container> push-gateway installs add --name <name> [--address https://emr.example.org]
docker exec <container> push-gateway installs revoke <id>
docker exec <container> push-gateway installs allow-sandbox <id> on|off
docker exec <container> push-gateway installs move-address <id> <address>
```

`add` prints the key once. The CLI is safe while the server runs: changes are made under a file
lock (`installs.json.lock`) and written through a temp file and a rename; the server re-reads the
file on its next request when it was replaced.

## What it stores and logs

Per install only: id, name, address, key hash, created, revoked, sandbox allowed. No counts, no
last-used times, no request logs. Logs hold start-up, errors and Apple failures with a token's last
6 characters; never titles, bodies, data, full tokens or keys.

## Gorush sender

`GATEWAY_SENDER=gorush` with `docker-compose.push-gateway.gorush.yml` sends through two Gorush
containers (production and sandbox). Gorush answers before Apple does, so this sender **can't
report dead tokens**: it says `sent` when Gorush answers 200 and `retry` on errors. Without
`GORUSH_SANDBOX_URL`, sandbox items are refused with reason `sandbox`. Kept to come back to; not
the default.

## Run locally

```sh
cd apps/push-gateway
go vet ./... && go test ./...
go build -o /tmp/push-gateway .
PORT=18091 GATEWAY_DATA_DIR=/tmp/pg-data /tmp/push-gateway        # no Apple key: health is degraded
GATEWAY_DATA_DIR=/tmp/pg-data /tmp/push-gateway installs add --name local
curl -s localhost:18091/health
```

To send for real you need the Apple key env. For a fake Apple service, point
`GATEWAY_TEST_APNS_URL` at a plain-HTTP/2 server answering `POST /3/device/<token>`.

Docker: `docker compose -f docker-compose.push-gateway.yml up --build` (needs the external
`coolify` network; create it locally with `docker network create coolify`).
