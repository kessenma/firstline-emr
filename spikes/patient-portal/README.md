# Patient portal spike: experiments

Throwaway code for `docs/features/patient-portal-spike.md`. Nothing here is imported by the apps.
Delete the folder once the real build starts.

| # | Question | Run | Result |
|---|---|---|---|
| 001 | Can a patient sign in with only their Telegram chat as proof (a one-time link, or a code on another device approved in Telegram), safely? | Ported to `apps/web/lib/portal/session/` (Phase 2); its checks run there as DB tests | 17 pass |
| 002 | Can the portal trust Telegram's signed hand-offs (Mini App `initData`, Login URL button) with just the bot token? | `bun test spikes/patient-portal/002-telegram-signed-data` | 9 pass, plus a cross-check against a published library |
| 003 | Can portal messages use the chat storage staff already read, without calling Telegram? | `bun spikes/patient-portal/003-message-seam/check.ts` | Yes; found an existing lost-message race (fixed on its own branch) |

## Setup

001 and 003 need a throwaway Postgres. 003 also needs the app's schema:

```sh
export PATH=$HOME/.hermes/tools/node-26.12.1-darwin-arm64/bin:$HOME/.bun/bin:$PATH
pnpm install --frozen-lockfile
# any empty database; port 5513 is what the spike used
createdb -h 127.0.0.1 -p 5513 -U postgres pp_spike
(cd apps/web && DATABASE_URL=postgres://postgres@127.0.0.1:5513/pp_spike bun scripts/check-migrations.ts --apply)
SPIKE_DB=postgres://postgres@127.0.0.1:5513/pp_spike bun test spikes/patient-portal/001-signin
DATABASE_URL=postgres://postgres@127.0.0.1:5513/pp_spike bun spikes/patient-portal/003-message-seam/check.ts
```

001 makes its own `pp` schema and drops it on the next run. 003 adds one patient and one thread
and deletes them at the end.

## 001: sign-in with Telegram as the proof

What it does (`001-signin/signin.ts`, tables in `schema.sql`):

- **A. Link from the bot chat.** The bot sends a button with a one-time link. The landing page
  POSTs the token and gets a session. Stored as a SHA-256 hash only, 10 minutes, works once (one
  atomic `UPDATE … WHERE used_at IS NULL … RETURNING`), at most 3 live links per patient.
- **B. Another device.** The browser shows a 6-digit code and holds a secret of its own. The
  patient types the code to the bot; the bot asks "Sign in on <device>? Yes / No"; the waiting
  browser gets a session once. 5 minutes; 5 wrong codes per chat per 15 minutes, then a pause.
- **Sessions**: random token in an httpOnly cookie, hash in the database, 30 minutes idle,
  12 hours at most, "sign out everywhere".

Checked: a link works once, also with 20 browsers racing for it; expired, wrong and malformed
tokens are refused; a 4th link revokes the oldest; only hashes are stored; idle and absolute
expiry; sign out everywhere; pairing happy path; a browser without the secret gets nothing; No
then Yes does nothing; another chat can't answer; a code is claimed once; guessing is paused;
expiry; 500 pairings at once get 500 different codes.

Not checked (needs a real bot): whether Telegram's link preview opens a link sent as plain text.
The design avoids the question: the link goes in a button (no preview) and the landing page
needs a tap (a POST) before the link is used.

**Verdict: VALIDATED.** Both ways in work with plain Postgres and no new dependency.

## 002: Telegram's signed hand-offs

`002-telegram-signed-data/telegramSigned.ts` checks the two signatures Telegram documents
(core.telegram.org/bots/webapps, "Validating data received via the Mini App"; core.telegram.org/bots/api#loginurl;
both read 2026-12-21).

- First version left the `signature` field out of the Mini App check (the third-party check does
  that). A sample signed by `@telegram-apps/init-data-node` 2.0.10 failed it. Fixed: the HMAC
  covers every field except `hash`. After the fix, library-signed data passes our check and our
  signed data passes the library's.
- Telegram's newer "Log in with Telegram" is OpenID Connect (oauth.telegram.org; discovery
  document checked live). It needs a Client ID and Secret plus allowed URLs set in BotFather for
  each install.

**Verdict: VALIDATED, but not recommended for v1.** The Mini App opens the portal inside
Telegram's own app, which is the place some regulators object to. The Login URL button and OIDC
need BotFather setup on every install. The bot-sent link (001 A) needs nothing new.

## 003: one message store for both channels

`003-message-seam/check.ts` saves a staff message with `addMessageToThread` (the save step every
Telegram send already uses), with no Telegram call, and listens on `telegram_threads_changes`
(the channel behind the web chart's live updates).

- One message: one row in `telegram_messages`, one entry in the thread's JSON list, a live
  update. The chart would show it with no change.
- 10 messages at once: 11 rows in `telegram_messages`, but only 3-4 entries in the JSON list,
  over two runs. The web chart reads the JSON list (`GET /api/telegram-thread/{id}/get`), so it
  would miss messages. This happens today too (a photo album, a reply crossing a patient's
  message). Fixed on branch `fix-telegram-json-append` (one-statement append): 11 and 11 over
  three runs.

**Verdict: VALIDATED.** The portal can write through the same helper. Fix the append first.
