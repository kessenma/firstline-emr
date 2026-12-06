# Staff Bot: Things to Test

Collected while building the staff bot ([plan](staff-bot-plan.md)), to test in one pass at the end.
Each item says what to do and what should happen. Tick them off as you go.

Setup you'll need:

- A throwaway bot from [@BotFather](https://t.me/BotFather) for testing (not the patient bot, and
  not a production one). Put its token in the notifications server's env as `STAFF_BOT_TOKEN`.
- Two Telegram accounts if you can (yours and a second phone or a friend's), for the "someone
  else" cases.
- A local stack with the demo data, or a staging server. Several items need two Firstline users.

## Database and deploy

- [ ] **Migration on an existing database.** Deploy over a database at `main`'s schema. The
      `migrate` service should apply `0048_staff_bot` with no warnings and nothing else.
      (Checked on a scratch Postgres; worth seeing once on staging.)
- [ ] **Fresh install.** On an empty database the baseline installs and covers `0048_staff_bot`.
- [ ] **Schema check CI.** The last two migrations on `main` had no drizzle snapshot, so the next
      schema change on `main` would have failed the "schema matches migrations" check by
      re-generating them. `0048` adds a full snapshot, which fixes that. Make sure the workflow is
      green on the PR.
- [ ] **Service key.** Push requests to the notifications server now need `FIRSTLINE_SERVICE_KEY`.
      Check it's set on the web app in every environment (calls already relied on it). For a few
      minutes during the deploy, while one app has updated and the other hasn't, push may fail.

## Notification settings (Phase 0)

- [ ] With quiet hours on (covering now): a mission update and a new-case alert show in the bell
      but don't push. An admin announcement still pushes.
- [ ] Patient Actions off: no push for new cases; mission notices still push.
- [ ] Approve a pending user on the iPhone app: the waiting room still moves on by itself, and the
      user now also has an "Account approved" notification in the bell.
- [ ] Tapping mission and approval pushes opens the same screens as before.

## Connecting Telegram (Phase 1)

Checked automatically against a fake Telegram (30 checks: linking, confirm and reject, codes,
attempt limits, pause, block and unblock, groups, pending accounts, `/stop`). These need the real
thing:

- [ ] **BotFather setup.** Create the bot, then `/setjoingroups` → Disable. Optionally set a
      description and picture so staff recognise it.
- [ ] **Turn it on.** Set `STAFF_BOT_TOKEN`, restart the notifications server. Health shows
      `"staff_bot":"ok"`. Until Phase 3's dashboard exists, switch it on with
      `UPDATE staff_bot_settings SET enabled = true WHERE id = 1;`
- [ ] **Profile card.** Profile → Notification settings shows a "Telegram notices" card only when
      the bot is on. Check each state looks right: Connect, the QR code and code, "Waiting for
      Telegram…", the confirm box, Connected, Paused, the blocked warning.
- [ ] **QR from a phone.** Scan the QR with the phone camera: Telegram opens the bot with a Start
      button. Press it: the bot says "go back to the app", and within ~3 s the web page asks
      "Connect Telegram account …?"
- [ ] **Code instead.** Send the 8-digit code with a space in the middle (`1234 5678`). Same result.
- [ ] **Welcome message** arrives after confirming, with your organization's name if set. Try to
      forward it: Telegram should refuse (protected content).
- [ ] **Not me.** Start a link, press Start, then "Not me" in the app. Telegram says it was cancelled.
- [ ] **Link expiry.** Wait 10 minutes after starting a link, then press Start: "expired".
- [ ] **Someone else's Telegram.** Link your account, then try to link a second Firstline account
      with the same Telegram: refused in Telegram.
- [ ] **Block and unblock** the bot in Telegram: the card shows the warning, then goes back to
      Connected.
- [ ] **`/stop`** in Telegram disconnects, and the bell shows "Telegram was disconnected".
- [ ] **Add the bot to a group:** it leaves straight away.
- [ ] **Swap the bot.** Change `STAFF_BOT_TOKEN` to a different bot and restart: everyone's card says
      the connection no longer works, with "Connect again".
- [ ] **Same token on two servers** (e.g. staging and prod): the second one logs a 409 "another
      server is using this bot token" error. Use one bot per server.
