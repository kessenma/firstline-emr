# App invite links: plan

Status: built; waiting on a check on a real iPhone. Branch: `feat/app-invite-links`. Builds on
[signing in to your organization](./organization-sign-in-plan.md).

## Goal

An admin copies one link (or shows a QR code) and sends it to a staff member, for example in
Telegram. Tapping it opens the Firstline app connected to that organization. Without the app, it
opens a download page on firstline.care.

## Why this is needed

- Today's link is `firstline://connect?server=…` (`apps/web/lib/org/serverUrl.ts`). A web page
  can't tell whether it will work, so `/app` shows two buttons and hopes.
- iOS universal links do "open the app, or else this web page", but the domain has to be in the
  app's entitlements at build time. Each organization's own domain can't be, so the link lives on
  `firstline.care` (Kyle, 11 Dec 2026: every organization goes through the site for this).
- **Get the app** points at the old Fajr listing (`APP_STORE_URL` default). Firstline Care isn't
  public yet (waiting on a D-U-N-S number).
- The app's built-in production server is `firstline.care`, the marketing site. The web app is
  `app.firstline.care`, a test server, not an organization.

## Outcome we want

- One link per organization: `https://firstline.care/connect?server=<server address>`.
  - App installed: iOS opens it straight to the "Is this your organization?" card.
  - Not installed: firstline.care shows the organization's name, logo and address, store buttons
    marked "Coming soon", and what to do after installing.
- `firstline.care/download`: the same page without an organization.
- Admin dashboard (web and iPhone), Staff Telegram bot section: an **Invite to the app** card with
  the link, Copy, a ready-to-send message and a QR code (web: also Download QR).
- Every QR code (profile card, `/app` page) carries the new link.
- The staff bot's `/app` button uses the new link.

## Non-goals

- **No bot replies to people who haven't connected.** The bot's `/app` deliberately says "not
  connected" to strangers so it doesn't tell them which organization runs it
  (`apps/web/app/api/staff-bot/internal/app-link/route.ts`). Admins send the link themselves.
- **No remembering the organization across the App Store install** (deferred deep links). After
  installing, people tap the link again or type the address. The page says so.
- **No Android App Links.** The Android app isn't released; its store button says "Coming soon".
- **No sign-in by link.** The link only carries the server address, which isn't secret.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The site is a static export served by nginx | `apps/site/next.config.mjs`, `apps/site/nginx.conf` | `/connect` reads `?server=` in the browser; the association file is a static file with a JSON content type set in nginx |
| F2 | `/api/org/profile` is public but sends no CORS headers | `apps/web/app/api/org/profile/route.ts` | Add `Access-Control-Allow-Origin: *` so firstline.care can show the name and logo. Older servers: the page shows the address only |
| F3 | The entitlements only list `webcredentials:firstline.care` | `apps/mobile/ios/FajrEMR/*.entitlements` | Add `applinks:firstline.care`; needs a new TestFlight build |
| F4 | The SceneDelegate forwards opened URLs but not browsing activities | `AppDelegate.swift` | Forward `NSUserActivity` (cold start and running) to `RCTLinkingManager` |
| F5 | Navigation already lists `https://firstline.care` as a prefix and filters handled links | `MainNavigator.tsx` | Make `isHandledAppLink` cover the https connect link |
| F6 | TOTP setup, 2FA status and passkeys call `API_CONFIG.PROD` | `TwoFactorSetupStep.tsx`, `TotpManagementSheet.tsx`, `usePasskey.ts` | On any organization's server they reach the wrong host; use the active server |
| F7 | QR codes already use `qrcode` (web) and `react-native-qrcode-svg` (mobile) | `UseTheAppCard.tsx`, rx QR views | No new dependencies |

## Decisions

- **D1** The link host is `https://firstline.care` (`APP_LINK_ORIGIN` in `@firstline/shared/org`).
  No per-server setting: a self-hosted organization that can't reach the site still has its own
  `/app` page and can type the address.
- **D2** `server` carries the full base URL (`https://app.example.org`), URL-encoded, so `http://`
  test servers work too. Both the site and the app normalize it and refuse anything else.
- **D3** The site page shows only what the organization's server says (fetched in the browser),
  never a name from the link, so a link can't pretend to be another organization.
- **D4** `/connect` and `/download` also offer a `firstline://connect` button: universal links don't
  fire when the page is already open on firstline.care or in some in-app browsers.
- **D5** Store buttons read "Coming soon" until `APP_STORE_URL` / `PLAY_STORE_URL` are set
  (web env) or the constants are filled in (site).
- **D6** The built-in server becomes `app.firstline.care`, with its services resolved like any
  other server's.

## Edge cases

| Case | Handling |
| --- | --- |
| `server` missing or not an http(s) address | Site shows the general download page; app shows "This link isn't valid" |
| Organization server offline or older (no CORS) | Site shows the address, no name or logo |
| Link opened in Telegram's in-app browser | Page loads; **Open in the app** uses `firstline://` |
| App installed but older than this build | iOS has no association yet: the page shows, and its `firstline://` button works |
| Already signed in to another organization | Same as today's connect link: the app's switch flow (unsent changes, clear local data) |
| Apple caches the association file | Apple's CDN refreshes it on its own schedule; check with `app-site-association.cdn-apple.com/a/v1/firstline.care` |

## Phases

### Phase A: site and web (no app release)

- [x] `@firstline/shared/org`: `APP_LINK_ORIGIN`, `appInviteLink()`, `parseInviteServer()`, tests.
- [x] Site: `/.well-known/apple-app-site-association` (applinks for `/connect`), nginx content type.
- [x] Site: `/connect` and `/download` pages.
- [x] Web: CORS on `/api/org/profile`; `/app` page and profile QR use the invite link; "Coming soon".
- [x] Web admin, Staff Telegram bot section: **Invite to the app** card.
- [x] Staff bot `/app` button uses the invite link.

**Done when:** `firstline.care/connect?server=https://app.firstline.care` shows "Firstline" on a
phone and a computer, and Apple's CDN returns the association file.

### Phase B: the app

- [x] `applinks:firstline.care` in both entitlements; SceneDelegate forwards browsing activities.
- [x] `appLinks.ts` accepts `https://firstline.care/connect?server=…`, with tests.
- [x] Built-in server `app.firstline.care` (D6); TOTP, 2FA status and passkeys use the active server (F6).
- [x] Mobile admin, Staff Telegram bot section: **Invite to the app** card (Share, Copy, QR).
- [x] Docs: iPhone app pages for staff and self-hosting, staff bot admin page.
- [ ] TestFlight build.

**Done when:** on the simulator, opening the https link launches the app to the confirm card.

## Open questions

| Question | Default |
| --- | --- |
| Should the bot answer `/app` for people who haven't connected (reverses the rule above)? | No |
| Should the invite card also sit in Organization profile, not just the staff bot section? | Staff bot section only for now |

## Tracking

| Phase | Status |
| --- | --- |
| A | Done, deployed |
| B | Done; TestFlight build pending |

Next task: check on a real iPhone (below).

## Checks on a real iPhone

- [ ] With the TestFlight build installed, tap an invite link in Telegram: the app opens to the
      organization card. If Telegram opens its own browser instead, tap **Open in the app** there.
- [ ] Scan the QR code on `/app` (computer) with the Camera: the app opens.
- [ ] Delete the app, tap the link: firstline.care shows the name, "coming soon" and the address.
- [ ] Admin dashboard on the phone → Staff Telegram Bot → **Share** and **Show QR code**.

## Found along the way (not fixed)

- The screenshot block on the self-hosting iPhone page still marks the old Production/Custom
  switcher; it needs a new capture.
- Passkeys in the app only show on `https://firstline.care`, which serves no API, so they show
  nowhere. The web's passkey domain and the app's `webcredentials` entry need a decision.
- The welcome email for admin-created accounts links a public TestFlight invite
  (`testflight.apple.com/join/Arz6Fn8F`); check it belongs to Firstline Care, not the Fajr app.
