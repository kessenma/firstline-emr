# Telegram bots

The `telegram-bots` container: a small Go server that runs Firstline's Telegram bots and the
background jobs that need the install's database. Each part is optional and starts only when its
setting is there.

| Part | Turned on by | Code |
| --- | --- | --- |
| Patient bot (intake form links, patient messages, media) | `TELEGRAM_BOT_TOKEN` | `main.go`, `handlers.go`, `api.go`, `storage.go` |
| Staff bot and its delivery queue (`notification_deliveries`) | `STAFF_BOT_TOKEN` and `DATABASE_URL` | `staffbot.go`, `outbox.go`, `ratelimit.go` |
| Automatic sending to OpenEMR (knocks on the web app) | always, the web app decides | `autosend.go` |
| Health | always | `main.go` (`/health`) |

iPhone notifications and call rings are not sent from here: the web app sends them through the
gateway in `apps/push-gateway`.

## Run it locally

From the repository root, with a `.env` file:

```bash
./scripts/run-telegram-bots-local.sh
# or
docker compose -f docker-compose.telegram-bots.local.yml up --build
```

Or straight from this folder:

```bash
go build -o telegram-bots . && ./telegram-bots
```

Tests: `go vet ./... && go test ./...`. The database tests run when `TEST_DATABASE_URL` points
at a throwaway database whose name contains `test` and that has the web app's schema.

## Settings

| Variable | Needed | Meaning |
| --- | --- | --- |
| `FIRSTLINE_SERVICE_KEY` | yes | Shared with the web app; sent on every call to it |
| `API_BASE_URL` | yes | The web app's address (`http://web:3000` in compose) |
| `TELEGRAM_BOT_TOKEN` | no | Patient bot |
| `TELEGRAM_BOT_API_URL` | no | Own Bot API server or proxy (default `https://api.telegram.org`) |
| `STAFF_BOT_TOKEN` | no | Staff bot; must be a different bot from the patient bot |
| `STAFF_BOT_MAX_PER_SECOND` | no | Staff bot sending limit (1 to 30, default 25) |
| `PUBLIC_URL` | no | Address used in the bots' Open buttons |
| `DATABASE_URL` | for the staff bot | The install's Postgres |
| `OBJECT_STORAGE_*` | for patient media | S3-compatible storage (`ENDPOINT`, `REGION`, `BUCKET`, `KEY`, `SECRET`) |
| `TELEGRAM_BOTS_PORT` | no | Port of `/health` (default `8080`) |
| `NODE_ENV` | no | `production` or `development` (default) |

## Health

`GET /health`:

```json
{
  "status": "healthy",
  "service": "telegram-bots",
  "uptime": 123.45,
  "timestamp": "2026-12-25T12:00:00Z",
  "database_connected": true,
  "components": {
    "database": "ok",
    "patient_bot": "not_configured",
    "staff_bot": "ok",
    "openemr_auto_send": "not_configured"
  }
}
```

Each component is `ok`, `down` or `not_configured`. The server answers 503 `unhealthy` only when a
configured component is down; `openemr_auto_send` never counts (restarting this server can't fix
the web app, and would stop the bots).

## Automatic sending (OpenEMR)

The server calls the web app's tick route, `POST $API_BASE_URL/api/data-exchange/internal/auto-send/tick`
with `Authorization: Bearer $FIRSTLINE_SERVICE_KEY` and an empty body, whatever bot tokens are set.
The web app does all the work (finding changed patients, sending them) and answers with counts and
`nextInMs`, when to knock again. The loop (`autosend.go`):

- calls once at start, then every 15 s, or after `nextInMs` (at least 1 s, at most 5 minutes);
- on 404 (a web app older than automatic sending) waits 5 minutes and logs it once;
- when the web app can't be reached or answers another error (5xx, 401), waits 15 s, then 30 s,
  60 s, … up to 5 minutes;
- never logs answer bodies or the service key; a 401 means `FIRSTLINE_SERVICE_KEY` differs from
  the web app's.

`/health` → `components.openemr_auto_send`: `ok` after a 2xx within the last 5 minutes,
`not_configured` while the web app answers that automatic sending is off (or has no tick route),
`down` otherwise.

## Logs

No log line carries a bot token or a key (`logsafe.go`), and patients' names and message text stay
out of the log. Lines start with `[TELEGRAM-BOTS]`.

## Deploying

- `docker-compose.yaml` (the starter stack) runs it as the `telegram-bots` service.
- `docker-compose.telegram-bots.yml` runs it on its own, on the `coolify` network. It needs no
  public address.
