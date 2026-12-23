# Phase 3: the Go bot

Branch `pp-p3-bot` off `patient-portal`. Runs beside Phases 0 and 1 (first wave). Go only.

Read: README → D2, D7, D8, D20, D21, D23, F12-F14, F18, Flows "Sign-in A/B", "Sending both
ways", "Doorbell"; `contract.md` → Bot ↔ web; `apps/notifications-server/CLAUDE.md`;
`apps/notifications-server/staffbot.go` (`handleCallback`, `replyWithButton`),
`apps/notifications-server/autosend.go` (the knocker), `apps/notifications-server/logsafe.go`.

## Owns

- New: `apps/notifications-server/portal.go` (tap relay, `/portal`, pairing claim, reply sender),
  `apps/notifications-server/portal_tick.go` (the knocker), `apps/notifications-server/portal_test.go`,
  `apps/notifications-server/portal_tick_test.go`.
- Edits: `apps/notifications-server/main.go` (register `/portal` and `/start portal`, route
  `update.CallbackQuery` to the relay, call the pairing claim before `extractLinkCode`, start the
  knocker next to `autoSender`), `apps/notifications-server/api.go` and
  `apps/notifications-server/types.go` (`reply` on `MessageSaveResponse`, the new calls),
  `apps/notifications-server/handlers.go` (send `reply` after a save).

Must not touch: anything under `apps/web` (build against `contract.md` with an `httptest` web),
`apps/notifications-server/cron.go` (F12: leave it; add one comment line at
`NewFollowUpCron` saying a future caller must ask the web for the patient's channel first).

## Checklist

- [ ] Tap relay: private chats only; `answerCallbackQuery` always (with the web's `answer`, or
  empty); `EditMessageText` when `editText` is set; send `reply` when set. Data not starting with
  `pp:` → answered empty, nothing else.
- [ ] `/portal` and `/start portal` → `/api/portal-bot/link` → send `reply` with its URL button
  (no link preview); if Telegram refuses the button URL (local `http`), put the link in the text
  as `replyWithButton` does.
- [ ] Pairing: a text that is 6 digits (Western or Arabic-Indic, spaces allowed) or
  `/start pp_<digits>` → `/api/portal-bot/pairing/claim`. `matched` → send its reply, stop.
  Not matched with a `reply` → send it, then continue with today's flow (link code, thread,
  save). Not matched without reply → today's flow only.
- [ ] Save-message: when the answer has `reply`, send it (callback button `pp:open`).
- [ ] Knocker: POST `/api/portal-bot/tick` every 15 s (or the answer's `nextInMs`, clamped 1 s to
  5 min), back off on errors like `AutoSender`; its own `/health` component `patient_portal`
  that never makes the server unhealthy; runs only when `TELEGRAM_BOT_TOKEN` is set (the web
  sends; Go only knocks, but without the patient bot there is nothing to ring).
- [ ] Web answers 404 (older web) → treat as "portal not available": `/portal` gets the fixed
  fallback text, ticks wait 5 minutes.
- [ ] Logs: method, status and byte counts only; never codes, links, text or names; errors from
  the bot library go through the logsafe filter.
- [ ] Tests with a fake Telegram sender and an `httptest` web: each flow above, button URL refusal
  fallback, Arabic-Indic digits, the 6-digit text that isn't a code still being saved, callback
  from a group chat ignored, knocker timing and backoff.

## Docs (same package; rules: `docs.md`)

- [ ] `apps/docs/content/docs/services/telegram-bot.mdx`: section "Patient portal" — `/portal`, sign-in codes typed to
  the bot, button taps relayed to the web app, the notice timer (POSTs the web app every ~15 s),
  health component `patient_portal`; what it never logs. IT page: code references allowed
  (`<Source path="apps/notifications-server/portal.go" />`), ~600 words for the whole page.
- [ ] `apps/docs/content/docs/self-hosting/overview.mdx`: the notifications server row also runs the portal's notice
  timer.
- [ ] Run `node apps/docs/scripts/code-refs.mjs` (it checks the new `Source` path).

## Done when

- `go vet ./... && go test ./...` pass on the current toolchain and on Go 1.23.
- Against a local web with Phase 2 merged (or the `httptest` web before that), a scripted update
  stream (`/portal`, a pairing code, a Yes tap, a text from a portal patient) produces the
  expected sends in the fake Telegram, and nothing else.

## Checks

Go rows of `agents.md` → Checks, commitlint (pipe the message into another worktree's commitlint
if this worktree has no `node_modules`; `firstline-web-verify` → Checks 6). The real-bot look is
the lead's, on the test install, after Phase 6 (`testing.md` → Human-only).
