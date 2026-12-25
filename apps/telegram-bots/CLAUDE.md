# Telegram bots (Go)

One optional container per install: the patient intake bot, the staff bot with its outbox, the
OpenEMR auto-send ticker, and `/health`. It has no push code. iPhone push lives in
`apps/push-gateway` (Firstline's central gateway) and the web app's `lib/push`;
`nopush_test.go` keeps push out of this folder.

## Key Files

- `main.go` — HTTP server (`TELEGRAM_BOTS_PORT`, default 8080), `/health`, starts the bots and tickers
- `handlers.go`, `api.go` — patient bot: messages and media in, calls to the web backend
- `staffbot.go`, `outbox.go` — staff bot and the `staff_bot_outbox` sender
- `autosend.go` — OpenEMR auto-send ticker
- `cron.go` — follow-ups and other timed jobs
- `storage.go` — media uploads to object storage
- `logsafe.go` — log redaction (bot links contain the token)

## Endpoints

| Route | Method | Purpose |
|-------|--------|---------|
| `/health` | GET | Open. Reports each part in `components` (`database`, `patient_bot`, `staff_bot`, `openemr_auto_send`: `ok` / `down` / `not_configured`); unhealthy only when a configured part is down |

## Docker

`docker-compose.telegram-bots.yml` (local: `docker-compose.telegram-bots.local.yml`): one service
`telegram-bots`, built from this folder's Dockerfile, connects to PostgreSQL. No published port.

## Environment Variables

- `TELEGRAM_BOT_TOKEN` — patient bot. Optional
- `STAFF_BOT_TOKEN` — staff bot. Optional; `STAFF_BOT_MAX_PER_SECOND` paces it
- `TELEGRAM_BOT_API_URL` — optional Bot API base URL (self-hosted Bot API server or proxy). Media
  download links come from `b.FileDownloadLink()`, so they follow it. Those links contain the
  token: never log them
- `FIRSTLINE_SERVICE_KEY`, `API_BASE_URL` — required
- `DATABASE_URL` — PostgreSQL connection string
- `TELEGRAM_BOTS_PORT` — server port (default 8080)
- `OBJECT_STORAGE_*`, `PUBLIC_URL` — media storage

The web app reaches this container at `TELEGRAM_BOTS_URL` (default `http://telegram-bots:8080`),
read only in `apps/web/lib/telegramBots.ts`.
