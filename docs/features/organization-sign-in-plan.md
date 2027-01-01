# Signing in to your organization: plan

Status: planned. Branch: `feat/org-identity` (same branch as
[organization identity](./organization-identity-plan.md)).

## Goal

Staff sign in to the shared iPhone app on their own organization's server by entering its
address, or by tapping a link or scanning a code that fills it in. Optionally, staff confirm
sign-ins in the staff Telegram bot. The bot gets a general "confirm this" building block that
later agent features can reuse.

## Why this is needed

- The app can only change server in **Settings → Server**, which is reachable after signing in
  (`apps/mobile/src/components/ServerSwitcher.tsx`). A new install always starts on
  `firstline.care` (`apps/mobile/src/config/index.ts`, `getActiveServerId`).
- Each organization runs its own server (organization identity plan, D1), so its staff need a
  way in that doesn't go through Firstline's server.
- The web app needs no change for this: each organization has its own web address.

## Outcome we want

- A new install asks for the organization's address. The app shows that organization's name,
  logo and address and asks to continue before the sign-in form.
- Links in emails, the web app and the staff bot, and a QR code on the web, open the app with
  the address filled in.
- Switching organization never mixes two organizations' data on a phone.
- Staff who connected the staff bot can approve a sign-in in Telegram instead of typing an
  authenticator code. It's matched to a number on the sign-in screen.
- Admins see in **New Signups** whether a person connected Telegram, and as whom.

## Non-goals

- **No central directory** of organizations, codes or email domains (Kyle, 7 Dec 2026). Each
  organization shares its own address.
- **No sign-in by QR code** (linking a phone from a signed-in browser) in this plan. The QR code
  only carries the address. It's listed under Later.
- **No in-app QR scanner.** The phone's camera opens the link. That avoids a new native camera
  dependency.
- **No agent features yet.** Phase D builds the confirmation step they will need, nothing more.
- **No Android-specific work** beyond what the shared code gives.

---

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Server choice is stored on the phone in MMKV (`@fajr_emr:activeServer`, `@fajr_emr:customServer`) and defaults to production | `apps/mobile/src/config/index.ts` | Keep this storage. Add "chosen at least once" and a recent list, and stop defaulting new installs to production |
| F2 | Only the base URL is entered; PowerSync, LiveKit and storage URLs are guessed from it (`sync.`, `livekit.`) | `deriveServerUrls` | The server should state its own service URLs. The guess becomes the fallback |
| F3 | The web server knows LiveKit's public URL (`NEXT_PUBLIC_LIVEKIT_URL`), not PowerSync's (it only has the internal `POWERSYNC_SERVICE_URL`) | `docker-compose.web.yml`, `apps/web/lib` | New optional env `PUBLIC_POWERSYNC_URL` |
| F4 | `/api/org/profile` is public and returns name and logo; older servers 404 | Organization identity, Phase 2 | Use it for the "is this your organization?" step |
| F5 | Sign-out and server switch disconnect sync and keep the one local database file | `AuthContext.tsx` logout, `PowerSyncService` (`DB_NAME`) | Changing organization or account must start from an empty local database, after unsent changes are sent (D3) |
| F6 | Passkeys in the app work for `firstline.care` only (`webcredentials:firstline.care` in the entitlements) | `apps/mobile/ios/FajrEMR/*.entitlements` | Hide the passkey button on other servers |
| F7 | `firstline://` is registered and handled for `/go/<id>?server=…` on `feat/staff-bot`, not on this branch | staff bot Phase 5 | Phase B adds the same scheme. Phase C brings the bot branch in, and the two must match |
| F8 | Telegram buttons only open `https://` or `tg://` links (Bot API, `InlineKeyboardButton.url`, checked 7 Dec 2026) | core.telegram.org/bots/api | Bot links go through an https page on the organization's server that opens the app |
| F9 | Two-step sign-in returns `requires2FA`, `loginToken` (5 min) and `methods` (`totp`, `passkey`), on web (NextAuth error string) and mobile (`/api/auth/mobile-login`, `/verify-2fa`) | `apps/web/lib/auth.ts`, `apps/web/app/api/auth/mobile-login/` | Telegram becomes a third method with the same token |
| F10 | The staff bot keeps one confirmed Telegram account per user (`staff_bot_links`, status `active` / `paused` / `blocked` / `needs_relink`), sends through an outbox drained by Go, and can edit sent messages | `feat/staff-bot`: `db/schema/staffBot.ts`, plan D3 | Approvals reuse the link, the outbox and message edits |
| F11 | The staff bot plan rules out buttons that change anything and "anything that authenticates a person" | `docs/features/staff-bot-plan.md`, Non-goals and D12 | Phase D replaces those lines with the rules in D6 |
| F12 | Both branches use migration `0048` (`0048_organization_identity`, `0048_staff_bot`, plus `0049_staff_bot_delete_on_read`) | `apps/web/db/migrations` | Merging the bot branch means regenerating this branch's migration after the bot's |
| F13 | `qrcode` is already a web dependency | `apps/web/package.json` | No new package for the QR code |
| F14 | The App Store link is still "Fajr Mission EMR" (`id6755454120`) | `apps/web/utils/emails/user-signup.ts` | One constant, used until the listing is renamed |

## Architecture decisions

**D1. The address is the only thing a person needs.**
The app accepts `emr.example.org`, `https://emr.example.org/auth/login` or
`http://localhost:3000`. It adds `https://`, drops the path, query and trailing slash, and
lowercases the host. Plain `http://` is allowed only for `localhost` and private network
addresses (iOS refuses the rest anyway).

**D2. Confirm before signing in, and show the address large.**
After entering the address or opening a link, the app fetches `/api/org/profile` and shows logo,
name and **the address** with **Continue** and **Change**. A link never switches the server
silently. The address is what protects against a look-alike server, because a fake one can copy
any name and logo.

**D3. One organization's data on the phone at a time.**
Changing organization, or a different person signing in on the same organization:

1. Count unsent changes, what other features queued to send (`offline_queue`: messages,
   photos, …) and the anesthesia changes the server refused that the phone holds
   (`anesthesia_unsent`). If there are any, offer **Send now** (connect and upload first), or
   **Discard and switch** after a second confirmation that names the count. When refused
   anesthesia changes are held, the question also offers **Share a copy**: the system share
   sheet with a text of them (patient, case, section, what changed, when, why refused;
   `utils/anesthesia/heldCopy.ts`). It deletes nothing and the same question comes back. The
   question says the copy includes patient details. Android shows three buttons at most, so
   next to Send now the copy is offered in the question after sending (PR-Q9).
2. Disconnect and clear the local database. The old server's organization profile stays (it
   holds no patient data).
3. The same person signing in again on the same server keeps their data (offline use depends on
   it).

*Rejected:* one database per organization. Faster switching back, but a phone would keep a
second organization's patients after its owner moved on.

**D4. The server states its own service addresses.**
`GET /api/org/profile` gains `services: { powersync, livekit }` from `PUBLIC_POWERSYNC_URL` and
`NEXT_PUBLIC_LIVEKIT_URL`, null when unset. The app uses them and falls back to `deriveServerUrls`.
**Settings → Server** keeps a manual override for PowerSync.

**D5. One link format, one https page.**
- App link: `firstline://connect?server=<url-encoded base URL>`.
- Each server serves `/app` (public, no sign-in):
  - **Phone:** **Open in the app** (the app link) and **Get the app** (App Store).
  - **Computer:** a QR code of `https://<server>/app`, plus the address in large text to type in.
- Emails, the web profile page and the bot link to `https://<server>/app`, never to the
  `firstline://` link directly (F8, and links in emails must work without the app).

**D6. Telegram confirmations: rules.**
They replace the staff bot's "no buttons that change anything" and "nothing that authenticates"
lines.

- The web app creates every confirmation. The bot only relays the tap. Buttons exist only on
  confirmation messages.
- Each confirmation:
  - belongs to one user and is sent only to that user's `active` link;
  - is accepted only from that link's Telegram account;
  - is single-use and expires after 2 minutes.
- **Number matching:** the sign-in screen shows a number. Telegram shows three numbers and
  **Not me**. A wrong number or **Not me** denies the request.
- **Message text:**
  - It says what is being confirmed, the device ("iPhone app" / "Web browser") and the server's
    address.
  - It contains no patient data, never shows the sign-in number, and has no detail-level
    variants.
  - After a decision or expiry, the message is edited to say what happened, and its buttons are
    removed.
- Rate limit: 5 sign-in confirmations per user per 15 minutes.
- Every confirmation is kept with its outcome. It's deleted with the user.

**D7. Telegram is one more second step, not the only one.**
- It counts toward the "two-step sign-in required" policy like an authenticator app or a passkey.
- The sign-in screen offers it first when the person's link is active. **Use authenticator code
  instead** is always shown when they have one.
- Admins can switch it off under Organization → staff bot settings: **Let staff approve sign-ins
  in Telegram**. It's on by default when the bot is running.
- A person whose only second step is Telegram is warned on their profile to add an authenticator
  app as a backup.

**D8. Signups show the Telegram link to admins.**
**New Signups** shows "Telegram: connected as @name" (or "not connected") for each person. That
helps admins who know the person recognise them. It doesn't prove who anyone is: approval stays
the admin's call.

**D9. Confirmations are general.**
- Table `staff_confirmations` with a `kind` column: only `sign_in` now. Later kinds might be
  `agent_action` or `sign_order`.
- The Go side knows nothing about kinds: it forwards the tap to the web app, which decides and
  returns the new message text.

## Data model

`staff_confirmations` (Phase D):

| Column | Notes |
| --- | --- |
| `id` uuid | Also the Telegram callback id. Button data is `c:<id>:<choice>`, under 64 bytes |
| `user_id` | FK users, cascade |
| `kind` varchar(30) | `sign_in` |
| `status` varchar(20) | `pending`, `approved`, `denied`, `expired`, `cancelled`, `used` (approval collected) |
| `match_number` smallint | The number shown on the device (10–99) |
| `choices` jsonb | The three numbers offered in Telegram, shuffled |
| `context` jsonb | `{ platform, device, serverHost }`. No IP addresses, no location |
| `login_token_hash` varchar(64) | Hash of the sign-in `loginToken`. Ties the approval to the sign-in attempt |
| `delivery_id` uuid | The outbox row that carried the message; edits target it |
| `reason` varchar(20) | `wrong_number` or `not_me` when denied |
| `created_at`, `expires_at`, `decided_at` | |
| `decided_via` varchar(20) | `telegram`, `expired`, `cancelled` |

Other lists this table needs to be on:

- [x] Baseline regenerated (migration `0051_staff_confirmations`).
- [x] Not in backups, like the other staff bot tables: rows only last minutes and say nothing
      clinical.
- [x] Not synced to phones.
- [x] Deleted with the user (FK cascade).
- [ ] Rows older than 30 days removed by the staff bot cleanup. Not done yet: rows are small, one
      per sign-in attempt.

Also added: `notification_deliveries.callback_buttons` (jsonb rows of `{ text, data }`) and
`staff_bot_settings.sign_in_approval` (boolean, default true).

The app stores (MMKV, per device):

- the chosen server and whether one was ever chosen;
- up to 5 recent servers, each with address and display name;
- the "last signed-in user per server", used for D3.

## Flows

### First open

```
No server chosen? → "Your organization's address" ─► fetch /api/org/profile
   200            → logo, name, address  [Continue] [Change]
   404            → "Firstline server (older version)", address  [Continue] [Change]
   HTML / other   → "This doesn't look like a Firstline server."
   no answer      → "Couldn't reach <address>. Check the address and your connection."
Continue → save server (+ services) → sign-in form (shows "<org> · <address> · Change")
```

Existing installs that are signed in, or have signed in before, keep their server: on first run
of the new version, a stored session or user marks production as chosen. Nobody is signed out
by the update.

### Connect link

```
firstline://connect?server=X
  not signed in, no server or same X → confirm card for X → sign-in form
  signed in to X                       → nothing (toast "Already connected to <org>")
  signed in to Y                       → confirm card for X with "You'll be signed out of <Y>"
                                         → D3 (unsent changes) → switch
```

### Approve sign-in in Telegram (Phase D)

```
password OK → requires2FA { loginToken, methods: ["telegram", "totp"?] }
app/web: POST /api/auth/2fa/telegram/start { loginToken, platform }
  → server: checks link active + admin switch, rate limit; creates confirmation;
    outbox: message with [n1] [n2] [n3] [Not me]
  ← { confirmationId, matchNumber, expiresAt }
screen: "Open Telegram and tap 47" + countdown + "Use authenticator code instead"
app/web polls GET /api/auth/2fa/telegram/status?id=…  (loginToken in header) every 2 s
Telegram tap → Go → POST /api/internal/staff-bot/callback (service key) → web decides
  → returns text; Go answers the callback and edits the message
status approved → { token } once (later reads say "used"); the web signs in with it as a
  passkeyToken (NextAuth), the app sends it to /api/auth/mobile-login/verify-2fa
```

## Edge cases

### Choosing the server

| Case | Handling | Phase |
| --- | --- | --- |
| Typo or a path pasted (`emr.x.org/auth/login`) | Path dropped; the confirm card shows the result | A |
| Captive portal or another site answers with HTML | "This doesn't look like a Firstline server" (JSON with `displayName` required, or the 404 check below) | A |
| Server on `main`, without `/api/org/profile` | Check `/api/auth/providers` (public on `main`, JSON with a `credentials` entry). If it answers, show "older version" and continue | A |
| `http://` to a public address | Refused with a short reason. Local and private addresses are allowed | A |
| Same host, different ports | Treated as different servers (port is part of the address) | A |
| A look-alike server copying name and logo | The address is shown large on the confirm card and the sign-in form (D2) | A |
| Unsent changes when switching | D3: send first, or discard after naming the count | A |
| Offline when switching | Switching is allowed only after unsent changes are dealt with. If offline, "Send now" can't run, so only "Discard" or "Cancel" | A |
| Different person signs in on the same server | Same as switching (D3), keyed by the last user per server | A |
| Passkey button on a server other than `firstline.care` | Hidden (F6) | A |
| PowerSync guess wrong | Server's `services.powersync` used (D4); manual override still in Settings | A |
| Address with something before `@` (`firstline.care@evil.example`) | Refused: "Leave out anything before an @". It would show one host and connect to another | A |
| Host name with non-Latin letters (look-alikes such as Cyrillic `і`) | Refused. Punycode (`xn--…`) is accepted and shown as typed | A |
| `localhost:3300` or a private IP typed without `http://` | Plain `http://` assumed for local and private addresses only; `https://` for everything else | A |
| Address redirects to another host | "This address forwards to <host>. Try entering that address instead." Never followed silently | A |
| Server answers 5xx (restarting, proxy up but app down) | "<host> isn't answering properly right now. Try again in a moment." | A |
| Signed out with unsent changes, then another server chosen | Nobody's session can send them: "sign in to <old address> first", or discard after naming the count | A |
| Another person signs in while the previous one's changes are unsent | Never uploaded under the new person. Discard (second confirmation) or cancel; cancel drops the new session's tokens | A |
| Signed in but sync not running (data step not confirmed, Wi-Fi only on cellular) | **Send now** not offered: discard or cancel | A |
| Sign-ins that skip the sign-in form (sign-up auto sign-in, restored session) | Checked again before sync starts: a stranger's database is cleared when nothing is unsent; otherwise sync doesn't start and the person is told to sign out and in | A |
| Installs from before this version that were signed out | Previous person unknown, so their data is kept as before; the server is marked as chosen | A |
| Unsent changes are uploaded to the active server's API | The new server is chosen only after **Send now** has finished | A |
| Cached server answers (React Query) from the previous organization | Cleared together with the local database | A |
| Settings → Server sign-out left the app on the signed-in screens (two separate sign-outs) | One sign-out signal: every sign-out returns to the sign-in form | A |

### Links and QR

| Case | Handling | Phase |
| --- | --- | --- |
| App not installed and the link is opened | `/app` page shows **Get the app**; the app link is only on its button | B |
| Link opened while the app is closed | Handled on launch (initial URL), before the sign-in screen | B |
| Link with a malformed `server` | Ignored with a toast | B |
| Link for the server you're signed in to | "Already connected to <org>"; nothing changes | B |
| The same link opened twice | Checked and confirmed again each time | B |
| Link opened on Android | No `firstline` intent filter on this branch yet (the bot branch adds one) | C |
| QR code scanned by a computer user's phone | Opens `https://<server>/app`, which offers the app | B |
| Bot branch's `firstline://go/…` links | Both kinds are handled by one link handler; `connect` doesn't require sign-in, `go` does | C |

### Telegram confirmations

| Case | Handling | Phase |
| --- | --- | --- |
| Link `paused`, `blocked` or `needs_relink` | Method not offered | D |
| Bot down or Telegram blocked in the country | Request expires; the screen offers the authenticator code; people with only Telegram see "Ask an admin" | D |
| Tap after expiry | Message edited to "This request expired"; nothing changes | D |
| Two requests in a row | Starting a new one cancels the pending one (its message edited) | D |
| Tap from a different Telegram account (forwarded message) | Refused: the account must match the link | D |
| Wrong number or **Not me** | Denied; the screen says so. **Not me** also sends an in-app notification to the user suggesting a password change | D |
| Repeated requests to tire someone out | Number matching plus the rate limit (D6) | D |
| Status polled with another attempt's token | Status needs the same `loginToken` (hash matches) | D |
| Approved but the app never collects the tokens | Approval is consumed on first status read; the `loginToken` expires in 5 min | D |
| Admin turns the switch off | Pending requests are cancelled; method no longer offered | D |
| User deleted or unlinked mid-request | Cascade or link check fails → denied | D |

---

## Phases

### Phase A: Choose the organization in the app

- [ ] `apps/mobile/src/utils/serverAddress.ts`: normalize and validate the address (D1), with tests.
- [ ] Config: "chosen once" flag, recent servers, and the update path for existing installs (F1).
- [ ] `ServerChoiceScreen` before sign-in: field, confirm card, recent servers.
- [ ] Sign-in form shows organization, address and **Change**.
- [ ] Passkey button only on `firstline.care` (F6).
- [x] `services` in `/api/org/profile` (D4), with env `PUBLIC_POWERSYNC_URL` added to the compose file and docs.
- [ ] D3: unsent-change check, clear the local database on switching organization or account,
      in `AuthContext` and `ServerSwitcher`.
- [ ] Settings → Server uses the same normalization and confirm card.

**Done when:** on the simulator, a fresh install asks for the address. `localhost:3300` shows the
dummy organization's card, and signing in works. Switching to a second server with a pending change offers to send or
discard. After switching, the first server's patients are gone. An existing install updated in
place stays signed in.

### Phase B: Links and QR code

- [ ] `firstline://` scheme in `Info.plist`, identical to the bot branch (F7).
- [ ] Link handler for `connect` (cold start and running), following the connect-link flow.
- [x] Web `/app` page, added to the public routes in `proxy.ts`: app link, App Store link, QR
      code (`qrcode`), the address.
- [x] Web profile: **Use the iPhone app** card linking to `/app` with the QR code.
- [x] The welcome email and the admin-created-account email link to `/app` (approval sends only a push today).
- [ ] Docs: the iPhone app page for staff and the self-hosting page (no longer "sign in first").

**Done when:** scanning the QR code on the web profile with a phone opens the app with the
address filled in. Clicking the link in a welcome email on the simulator opens the confirm card.
The roadmap row "Use one shared iPhone app…" is removed.

### Phase C: Bring in the staff bot

- [x] Merge `origin/feat/staff-bot` into this branch. Regenerate this branch's migration after
      `0049_staff_bot_delete_on_read` (F12), and rebuild the baseline.
- [ ] One app-link handler for `go` and `connect` (F7).
- [x] Staff bot: a `/app` command, and a line in the "connected" message with the `/app` link.
- [x] Rerun both branches' end-to-end suites.

**Done when:** both suites pass on the merged branch and the migrations apply to a fresh database
and on top of `main`.

### Phase D: Confirm in Telegram

- [x] `staff_confirmations` table and lists (Data model).
- [x] `apps/web/lib/confirmations/`: create, decide, expire, render text (D6, D9).
- [x] Go: `callback_query` handler forwards to `/api/internal/staff-bot/callback`, answers and edits.
- [x] Sign-in: `telegram` method, `/api/auth/2fa/telegram/start` and `/status`, consumed once,
      same session result as `/verify-2fa`. Both web (NextAuth) and mobile.
- [ ] Web and mobile sign-in screens: "Open Telegram and tap N", countdown, fallback link.
- [x] Admin switch (D7), and the backup warning on the profile.
- [x] **New Signups** shows the Telegram link (D8).
- [x] Staff bot plan: replace the non-goal and D12 lines with D6.
- [x] Docs: two-step sign-in pages for staff and admins.

**Done when:**
- Against a fake Telegram API, the end-to-end suite runs password → Telegram → tap the right
  number → signed in, and wrong number, **Not me**, expiry, a different account, and the rate
  limit are each refused.
- On a real bot, approving from a phone signs in the simulator.

### Later (being explored)

- Sign in on the phone by scanning a code from a signed-in browser (device linking). Short-lived,
  single-use, confirmed in the browser.
- Agent features in the staff bot, using `staff_confirmations` for anything that changes data.
- Finding the server from a work email address (`.well-known` on the email domain), for
  organizations that have their own domain.

## Open questions

Each has a default, so work doesn't stop.

| Question | Default |
| --- | --- |
| A fresh install: empty address field, or `firstline.care` filled in? | Empty, with an example in the placeholder. Existing installs keep their server |
| Does Telegram approval count as two-step sign-in on its own? | Yes, as one option among three (D7), on by default when the bot runs |
| Bring `feat/staff-bot` into this branch for Phase D, or wait until it merges to `main`? | Merge it in at Phase C, so both are tested and merged together |
| Changing organization: clear the phone's data, or keep one database per organization? | Clear (D3) |
| App Store link | The current "Fajr Mission EMR" listing until it's renamed |

## Rules for agents working on this

- Same as the [organization identity plan](./organization-identity-plan.md#rules-for-agents-working-on-this).
- Never put a password, code or token in a link, a QR code or a Telegram message.
- The bot never decides anything. The web app does (D6, D9).
- Add new edge cases to the tables in the same commit.

## Tracking

| Phase | Status | Notes |
| --- | --- | --- |
| A Choose the organization | Done, tried in a simulator | Address screen, confirm card, data removed on switching. Needs an app release |
| B Links and QR code | Done | `/app` page, profile QR card, emails; app opens `firstline://connect` links (simulator) |
| C Bring in the staff bot | Done | Merged; migration renumbered to `0050`; `/app` command; bot uses the profile's name |
| D Confirm in Telegram | Done | Web, server and app; 35 end-to-end checks against a fake Telegram; web and simulator sign-in tried |

**Next task:** Kyle tests with a real bot and phone ([testing list](./organization-identity-testing.md), section 5b), then an app release.
