# Phase 0: the seam, no behaviour change

Branch `pp-p0-seam` off `patient-portal`. Runs beside Phases 1 and 3. Web only.

Read: README → F1, F24, F27, D5, D8; `contract.md` → "The `deliverToPatient()` seam";
`apps/web/components/patient-chart/CLAUDE.md` is not needed.

## Owns

- New: `apps/web/lib/patient-channel/deliver.ts`, `apps/web/lib/patient-channel/deliver.test.ts`,
  `apps/web/lib/portal/portalBoundary.test.ts` (the guard; the lead owns its allow-list after
  this phase), `apps/web/lib/patient-channel/recordSends.db.test.ts` (the before/after recorder, an env-gated
  DB suite like the others: it runs only when `PORTAL_RECORD_DATABASE_URL` and
  `PORTAL_RECORD_OUT` are set).
- Edits: `apps/web/app/api/telegram-thread/[telegramChatId]/send-text/route.ts`,
  `apps/web/app/api/telegram-thread/[telegramChatId]/send-photo/route.ts`,
  `apps/web/app/api/telegram-thread/[telegramChatId]/send-audio/route.ts`,
  `apps/web/app/api/patient/[id]/medications/rx-order/[rxOrderId]/send-to-patient/route.ts`,
  `apps/web/lib/rx-cancellation.ts`.

Must not touch: `apps/web/lib/telegram-send.ts` (call it, don't change it), schema, migrations,
`apps/web/lib/telegramBoundary.test.ts`, anything under `apps/notifications-server`.

## Checklist

- [ ] Record "before" first, on the untouched branch: seed a scratch DB
  (`testing.md` → Environments) and run the recorder (cwd `apps/web`: `PORTAL_RECORD_DATABASE_URL=<scratch>
  PORTAL_RECORD_OUT=<scratch dir> bun test lib/patient-channel/recordSends.db.test.ts`, with
  `TELEGRAM_BOT_TOKEN` set to a short fake value). Write the recorder in its own first commit, run
  it on that commit for "before". It replaces
  `globalThis.fetch` with a recorder that answers like Telegram **before** importing the routes
  (send-photo always calls Telegram's own address, so a fake `TELEGRAM_BOT_API_URL` alone would let
  it reach the real one), signs in with a stand-in session (`apps/web/lib/testing/dalStandIn.ts`) as a seeded doctor
  on the patient's care team, and calls the route handlers directly: one send of each kind through each
  of the five paths (text with signature, text with `signatureMode: "separate"`, photo with
  caption, audio, prescription send with its follow-ups, a prescription cancellation). Save (a)
  every Bot API request the fake received (method, path without the token, JSON body), (b) every
  `telegram_messages` row and JSON list entry those sends made, with ids and times masked, (c)
  each route's HTTP status and body (ids and times masked). Keep the files in scratch.
- [ ] `deliver.ts`: `deliverToPatient(input)` as in the contract. In this phase it always takes the
  Telegram path and moves each route's existing lines in unchanged (same order of calls, same
  error classes, send-photo's `ignoreApiUrlSetting`). `channel` is always `"telegram"`.
- [ ] Move the five callers onto it, one commit per caller. Each route keeps its own checks
  (session, chart rule, demo gate, validation) and its own answer shape.
- [ ] Record "after" with the same recorder and a fresh copy of the same seed; `cmp` all three files with the "before" ones:
  byte for byte equal.
- [ ] Guard `portalBoundary.test.ts` (source scan, like `telegramBoundary.test.ts`):
  1. `sendTelegramText` and `callTelegramBotApi` are called only in `apps/web/lib/telegram-send.ts`
     and `apps/web/lib/patient-channel/deliver.ts`, plus an allow-list with file, count and
     reason. Today's allow-list is empty for content; template senders that use the package are
     already listed in `telegramBoundary.test.ts` (F27).
  2. No file under `apps/web/app/api/portal/` or `apps/web/lib/portal/` (except
     `apps/web/lib/portal/bot/`) imports `@/lib/telegram-send` (passes trivially now; it is there
     for later phases).
  3. The allow-list isn't stale (each listed file still has the call).
- [ ] Break the seam three ways and show a suite failing each time, then put it back: (1) skip
  `addMessageToThread` in the Telegram path, (2) send to a wrong chat id, (3) drop the signature
  follow-up. Paste the failing test names in the report. If no existing suite notices, add the
  test to `deliver.test.ts` (recording `fetch` + a fake `addMessageToThread`, the way
  `apps/web/lib/telegramBoundary.test.ts` and the sender tests stub them).
- [ ] List every call site moved, grouped by what it sends, with counts (expect 5 files, and say
  how many `deliverToPatient` calls each has).

## Done when

- The three before/after files are byte for byte equal.
- `portalBoundary.test.ts` passes, and fails when a sixth file calls `sendTelegramText`.
- Web types and tests equal the baseline counts (plus the new tests).

## Checks

Web types, web tests, guards (`agents.md` → Checks), commitlint. No browser look needed (no
screen changes); instead one send from the web chart in the browser against the fake Bot API,
checking the message shows in the chart as before.
