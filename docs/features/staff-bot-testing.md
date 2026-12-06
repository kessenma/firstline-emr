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

## Notices in Telegram (Phases 2 and 2B)

Checked automatically against a fake Telegram (27 checks): announcements, new cases, quiet hours
(drop and silent), Patient Actions and Patient Messages toggles, the three modes, approval of a
pending user, patient messages (care team, Triage fallback, one notice per thread, detail levels),
the `/go` link (signed out, wrong person, owner), switched off.

- [ ] **See every kind of notice.** With your Telegram connected:
      `cd apps/web && bun scripts/test-staff-bot.ts you@example.org`. One message per kind arrives,
      about one a second. Repeat at each detail level
      (`UPDATE staff_bot_settings SET detail_level = 'standard'` / `'full'`). Read them for tone and
      for anything that shouldn't be in Telegram.
- [ ] **The Open button** on a phone: opens the browser, asks you to sign in if needed, then lands
      on the right page. You'll see the loading screen for a moment first: the app's root
      `loading.jsx` makes Next send the redirect inside the page rather than as a plain redirect.
- [ ] **Open button on a dev server** (`http://localhost…`): Telegram refuses buttons with such
      links, so the link appears in the message text instead. (Behaviour assumed from the Bot API's
      error text; not seen against real Telegram yet.)
- [ ] **Mode `push_first` on Firstline's own server:** someone with the iPhone app gets the Apple
      push only; someone without it gets Telegram.
- [ ] **A patient writes in** on the patient bot. Their care team gets "New patient message" in
      Telegram once. More messages from them don't notify again until you open the thread on the
      web or reply, or an hour passes.
- [ ] **Reading the thread in the iPhone app** doesn't clear that "notify once" marker (the app reads
      through offline sync, not the server), so app-only staff are told again after an hour at most.
- [ ] **Patient with no care team yet:** all Triage staff are told.
- [ ] **A big announcement** to many linked staff goes out at about 25 a second; a new case sent at
      the same time still goes out first.
- [ ] **Bell count after Open:** opening a notice from Telegram marks it read in the app.

### Found along the way (not fixed, outside this feature)

- **Patient thread unread counts never go back to zero.** `reset-unread-count` exists but nothing
  calls it, in the web app or the iPhone app. The count shown on a thread only ever grows.
- **New-case alerts are debounced in memory for 5 seconds** per patient, specialty and sender
  (`app/api/notifications/route.ts`). Repeating the same alert quickly sends nothing the second
  time, which can look like a bug while testing.

## Admin dashboard and docs (Phase 3)

Checked automatically (20 checks): only admins, the token never appears (only its hint), coverage
adds up, bad settings refused, first switch-on pins the mode, test/remind/disconnect, delivery log
without text, filter validation. The section was also looked at in a browser.

- [ ] **Fresh install, docs only.** Follow [Service: staff Telegram bot](https://docs.firstline.care/services/staff-bot/)
      on a clean server with no Apple key: BotFather → `STAFF_BOT_TOKEN` → restart → admin section
      shows the bot as Running within a minute → switch on → connect yourself → Send test.
- [ ] **Switch-on with no bot yet:** the switch is disabled and the section shows the three setup steps.
- [ ] **Not running:** stop the notifications server; after about two minutes the section shows "Not
      running" with the last-seen time, and staff profiles stop offering Connect.
- [ ] **Detail level example** in the section changes as you change the setting.
- [ ] **Remind to connect** puts a "Connect Telegram" notice in the bell of people not connected, and
      sends nothing to Telegram.
- [ ] **Password reset email** (both the self-service one and the admin "send reset email") mentions
      the connected Telegram account, and says nothing when there isn't one.
- [ ] **Push monitor** shows the "Apple push isn't set up" note on a server without an Apple key, worded
      according to whether the staff bot is running.
- [ ] **Demo seed** (`pnpm --filter web db:seed-demo`) shows connected, paused and blocked staff and a
      delivery log. The demo bot shows "Running" only for two minutes after seeding (no real bot).
- [ ] **Docs screenshots:** two new placeholders (`staffbot-01-section`, `tgnotice-01-connect`).
- [ ] **CLAUDE.md updates** are waiting for your OK: see `docs/features/staff-bot-claude-md-changes.md`.

## Open in the app (Phase 5, web side)

- [ ] **On a phone, signed out in the browser:** tapping Open in Telegram shows "Open in app" and
      "Continue in browser" (nothing about the notice itself). Desktop goes straight to sign-in.
- [ ] **Open in app** needs an app build with the `firstline://` scheme. On an older build iOS says the
      address is invalid; the page tells people to update or continue in the browser.
- [ ] **Telegram's in-app browser** (if the person has it on instead of their default browser): check
      the Open in app tap actually leaves Telegram. App links from in-app browsers are the shakiest part.
- [ ] **Already signed in on the phone's browser:** goes straight to the page, no choice shown. Is that
      what you want, or should phones always be offered the app?

## Calls (Phase 6)

Checked automatically (18 checks): who gets a Telegram call notice in each mode, the caller's
per-callee status, the edit to Missed / Answered call, no duplicate missed-call message, a notice still
queued when the call ends is never sent, calls switched off.

- [ ] **Admin setting** "Tell people about calls" is off by default; turn it on first.
- [ ] **Self-hosted, no Apple key:** call someone who has connected Telegram. The web caller screen
      says "Told on Telegram" and their Telegram shows "Incoming call from …" within a couple of
      seconds. Hang up: it changes to "Missed call from …".
- [ ] **The mobile caller screen** says "Told on Telegram" too (changed after the web one).
- [ ] **Telegram notices for calls can't be answered.** The text says to call back from the app.
      Worth checking whether that's clear enough for staff.
- [ ] **Edit race:** if the call ends in the same second the invite is being sent, the edit can be
      skipped and the "Incoming call" message stays. Rare; check it doesn't confuse anyone.
- [ ] **Missed-call notice when calls are off:** people still get the ordinary "Missed call" notice
      in Telegram (as before), just not the live one.
- [ ] **Push first, VoIP-only iPhones:** someone with only a VoIP device (no alert-push device) gets
      the ordinary "Missed call" notice in Telegram, not as an Apple push. Expected, but surprising.

## Polish (Phase 7)

- [ ] **Remove notices once read** (admin setting, off by default): read a notice in the app; its
      Telegram copy disappears within about 30 seconds. Also from the iPhone app (read state arrives
      through offline sync), and patient-message notices once the thread is opened on the web.
- [ ] **After 47 hours** nothing is deleted any more (Telegram's limit is 48).
- [ ] **Switching the bot back on** sends notices right away (a 5-second cache used to drop them;
      fixed and tested).

## The iPhone app (Phases 4 and 5, app side)

Checked: types (0 errors), 16 jest tests for link parsing and the server check. Not run on a device.

- [ ] **Telegram notices card** in Settings: hidden when the bot is off and you aren't connected.
      Connect opens Telegram straight away; coming back to the app shows "Connect Telegram account
      …?" within a few seconds (it re-checks when the app comes to the front and every 3 s).
- [ ] **Waiting room** (pending account): the same card, worded for "be told when you're approved".
      Approve the account from the web: Telegram says so, and the waiting room moves on when opened.
- [ ] **Server without Apple push:** a fresh install doesn't ask for notification permission at all.
      On Firstline's own server it still asks.
- [ ] **Push permission already granted earlier** and the server then loses Apple push: nothing
      breaks; the old device token just isn't used.
- [ ] **Open in app from Telegram**, app closed (cold start) and app in the background (warm): lands
      on the patient's chart for patient notices, Messages for patient messages without a chart,
      Notifications otherwise.
- [ ] **Signed out in the app** when tapping Open in app: the link is kept and handled after
      signing in.
- [ ] **A link from another server** (e.g. staging notice, app pointed at production): the app says
      the notice is from a different server and doesn't open anything.
- [ ] **Notifications badge** updates when coming back to the app (it now refreshes on foreground).
- [ ] **Android** (not shipped, but the intent filter is there): `firstline://go/…` opens the app.
- [ ] **Small iPhone (SE size):** the waiting room scrolls with the Telegram card on it.

## Folding busy conversations (Phase 7)

Checked automatically: three quick messages in a staff thread give one Telegram message ending
"3 new messages, the latest from Dr. …"; after reading, the next message is a new one.

- [ ] **Edits are silent.** Telegram doesn't buzz for an edit, so messages 2, 3… in a busy thread
      don't make a sound. That's the point, but check it feels right to staff.
- [ ] **Group threads:** "the latest from" names only the last sender.
- [ ] **After 15 minutes** a new message starts a new Telegram message even if the old one is unread.
- [ ] **Delivery log** shows folded notices as "coalesced / dropped / folded"; they don't count as
      "not sent" in the 24-hour numbers.
- [ ] **The colleague's name** now appears for staff messages and missed calls at the standard level
      (it used to be missing: the sender was taken from the thread or call id).
