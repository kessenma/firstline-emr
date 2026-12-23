# Phase 2: sign-in and sessions

Branch `pp-p2-sign-in` off `patient-portal` after Phase 1 is merged. Runs beside Phases 4 and 8.
Web only. **Pushes alone** (a new public entry and a new kind of session). The routes are
reachable before the admin cards exist (Phase 4), but they refuse every patient whose mission
isn't in portal or chooser mode, so on a real server nothing answers yet; tests set a mission
settings row in the scratch DB (D19).

Read: README → D2, D3, D16, D17, D23, D26, Flows "Sign-in A" and "Sign-in B", Edge cases
"Identity and sign-in"; `contract.md` → Patient portal API (sign-in rows), Bot ↔ web, Session
cookie, Texts; `spikes/patient-portal/001-signin/signin.ts` and its tests (the design this ports);
`feature-planning` skill → `references/auth-and-account-recovery.md` ("Side doors to look for").

## Owns

- New: `apps/web/lib/portal/session/` (`tokens.ts`, `links.ts`, `pairing.ts`, `sessions.ts`,
  `read.ts` with `requirePortalSession`, `cookie.ts`, tests), `apps/web/lib/portal/bot/link.ts`,
  `apps/web/lib/portal/bot/pairing.ts`, `apps/web/lib/portal/bot/callback.ts` (pairing Yes/No
  only; Phases 5-6 add their cases), routes under `apps/web/app/api/portal/sign-in/`,
  `apps/web/app/api/portal/session/`, `apps/web/app/api/portal/sign-out/`,
  `apps/web/app/api/portal-bot/link/`, `apps/web/app/api/portal-bot/pairing/`,
  `apps/web/app/api/portal-bot/callback/`, `apps/web/app/api/portal/portalCallerChecks.test.ts`,
  pages `apps/web/app/portal/layout.tsx`, `apps/web/app/portal/open/page.tsx`,
  `apps/web/app/portal/sign-in/page.tsx`, `apps/web/app/portal/signed-out/page.tsx`,
  `apps/web/app/portal/page.tsx` (signed in: placeholder "Messages come in Phase 5"; signed out:
  redirect to sign-in), `packages/shared/src/patient-portal/texts/signIn.ts`.
- Edit: `apps/web/lib/telegram-db-helpers.ts` (`redeemLinkCode`: end the patient's portal
  sessions and live links when the chat changes, reason `relinked`).
- Copy the look from branch `patient-portal-prototype`: `SignInScreens.tsx`, `PortalShell.tsx`
  (into `apps/web/components/patient-portal/`, renamed, made-up data removed).

Must not touch: `apps/web/lib/telegram-send.ts`, `apps/web/proxy.ts` (lead adds the entries),
anything under `apps/notifications-server`, staff session code (`apps/web/lib/dal.ts`,
`apps/web/lib/auth.ts`).

Needs from lead (expected): in `apps/web/proxy.ts` public routes add `"/portal/"`, an exact match
for `"/portal"`, and `"/api/portal/"`, `"/api/portal-bot/"` (each route checks its own caller),
plus a case in `apps/web/proxy.public-pages.test.ts` that `/portal-prototype` still redirects
signed out on `main` (it doesn't exist there) and `/portalx` is not public; `"/portal"` in
`apps/web/components/org/patientRoutes.ts` so the pages get org colors and the footer.

## Checklist

- [x] Port spike 001 to `apps/web/lib/portal/session/` on the real tables (Drizzle, `getPool()`
  for raw atomic updates). Keep its 17 checks as DB tests (env-gated like the other `*.db.test.ts`,
  variable `PORTAL_TEST_DATABASE_URL`), including the 20-way race and 500 parallel pairings.
- [x] Session lengths come from the patient's mission settings (or the org's), clamped to
  `SESSION_BOUNDS`, stored on the session row at sign-in.
- [x] `requirePortalSession`: checks in the contract (channel no longer portal → signed out); slides `last_seen_at`;
  updates `portal_patient_state.last_opened_at`.
- [x] Every POST checks `Origin` against `getServerBaseUrl()`; 403 otherwise.
- [x] Link landing `/portal/open`: reads the token from `location.hash`, shows the clinic name and
  one button; POST; on success `history.replaceState` drops the fragment and goes to `/portal`.
- [x] Pairing: code, QR (`t.me/<bot>?start=pp_<code>`; bot name from
  `NEXT_PUBLIC_TELEGRAM_BOT_NAME`; without it, no QR and the text says "send the number to
  <clinic>'s Telegram bot"), "Open Telegram" button, poll every 2 s, new code after 5 min.
- [x] Bot routes: `/api/portal-bot/link` (README Flow A, answers in the patient's language),
  `/api/portal-bot/pairing/claim` (D23: `{matched: false}` without a reply when the chat isn't
  linked or can't use the portal; counts wrong codes), `/api/portal-bot/callback` for
  `pp:y:`/`pp:n:` (only the chat that claimed the pairing may answer; edit text "Signed in on
  <device>" / "Not signed in").
- [x] Channel check: a patient may get a link or a pairing only when
  `channelForPatient` (`apps/web/lib/patient-channel/decide.ts`, Phase 1) answers `portal`, or
  the mission is `chooser` (they may sign in to choose). Tests set the facts in the scratch DB.
- [x] Rate limits: pairing starts per IP (in memory, like `apps/web/lib/passwordChangeLimit.ts`);
  link issue ≤ 3 live; wrong codes 5 per chat per 15 min.
- [x] `portalCallerChecks.test.ts`: every route under `apps/web/app/api/portal/` calls
  `requirePortalSession` (sign-in routes listed as the exceptions, with reasons) and never
  `verifySessionFromRequest`/`getServerSession`; every route under
  `apps/web/app/api/portal-bot/` calls `validateApiKey` and reads no session of any kind.
- [x] Texts (`signIn.ts`): every sign-in, sign-out, expiry and error text in all 8 languages,
  English reviewed, others marked unreviewed. Expiry texts state the mission's numbers.
- [x] Sweep: expired links, pairings and attempts older than a day are deleted by the tick route
  later (Phase 6); for now a function `sweepPortalSignIn()` with a test.

## Docs (same package; rules: `docs.md`)

- [x] Create `apps/docs/content/docs/patients/portal/index.mdx` "Opening your portal": open from Telegram, on another device (code and QR), how long you stay signed in (the mission
  sets it), signing out and "sign out everywhere", the device list. ~300 words. Shot slots
  `portal-01-…` (link landing, web-phone), `portal-02-…` (code screen, web-phone),
  `portal-03-…` and `portal-04-…` (bot link reply and the Yes/No question, telegram).
- [x] `apps/docs/content/docs/admin/danger-zone.mdx`: deleting a patient also ends their portal sign-ins (one line).
- [x] `apps/docs/content/docs/self-hosting/domains.mdx`: `NEXT_PUBLIC_TELEGRAM_BOT_NAME` also feeds the sign-in QR.
- [x] The portal footer's "Help" link from `PORTAL_DOCS_LINKS.patientHelp`; create
  `apps/web/lib/portal/docsLinks.test.ts` (`docs.md` → In-app help links) with that entry.
- Needs from lead: `patients/portal/meta.json` ("Using the portal", pages `index`) and
  `portal` in `apps/docs/content/docs/patients/meta.json`.

## Done when

- On a scratch stack with the fake Bot API, a seeded portal patient signs in both ways in a real
  browser: link (curl the bot route for the link, open it, tap) and pairing (start in the
  browser, call the claim and callback routes as the bot would), sees the placeholder page with
  the clinic's colors; sign out and sign out everywhere work; idle expiry shows the translated
  signed-out page (set `idle_minutes` to 1 on the row).
- The staff session cookie gets 401 on every `/api/portal/*` route; the portal cookie gets 401 on
  `/api/patient/{id}`.
- Spike tests pass on the real tables; caller-check test passes.

## Checks

Web types, web tests, the DB suite with `PORTAL_TEST_DATABASE_URL`, guards, commitlint. Browser
look (light and dark, English and Arabic) of `/portal/sign-in`, `/portal/open`,
`/portal/signed-out`. Afterwards the lead deletes `spikes/patient-portal/001-signin/` in its own
commit.
