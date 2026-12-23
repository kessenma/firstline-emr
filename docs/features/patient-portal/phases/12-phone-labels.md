# Phase 12: phone labels

Branch `pp-p12-phone` off `patient-portal` after Phase 4 is merged; last in the order because it
needs an app build to reach anyone. Phone only, JavaScript only (no native change).

Read: README → "What released phone apps see", F4; `firstline-mobile-verify` skill (SKILL.md);
`apps/mobile/src/components/patient-chart/CLAUDE.md`;
`apps/mobile/src/components/patient-chart/messaging/TelegramMessagingView.tsx`.

## Owns

- New: `apps/mobile/src/utils/patientChannel.ts` (+ `apps/mobile/src/utils/__tests__/patientChannel.test.ts`),
  a hook `apps/mobile/src/components/patient-chart/messaging/hooks/usePatientChannel.ts`.
- Edits: `apps/mobile/src/components/patient-chart/messaging/TelegramMessagingView.tsx` (badge
  and composer hint, "sent on Telegram" mark if the message list carries it; otherwise badge and
  hint only).

## Checklist

- [x] Read `GET /api/patient/{id}/channel` with `apiClient` when the chat opens and on foreground
  (branch on `status`: 0 = offline → show nothing new).
- [x] Badge "Portal" / "Telegram" in the chat header; hint under the composer for portal patients
  ("Goes to the patient's portal. Telegram only tells them something is new."); banner when
  notices can't reach the patient.
- [x] Nothing else changes: sending stays on the same routes.
- [x] Older servers (no route → 404): show nothing new.

## Docs (same package; rules: `docs.md`)

- [x] `apps/docs/content/docs/clinicians/portal-patients.mdx`: one line, the badge and hint also show in the iPhone
  app (from the build that has them). Shot slot `portalstaff-03-…` (ios-sim).

## Done when

- jest passes (counts and failing suite names equal the baseline plus the new test); types 0
  errors.
- iOS simulator (Release build, `CODE_SIGN_IDENTITY=-`) against a local stack: a portal patient's
  chat shows the badge and hint; a Telegram patient's shows the Telegram badge; offline shows
  neither.

## Checks

Phone rows of `agents.md` → Checks, commitlint. One simulator build at a time on this Mac
(`pgrep -fl xcodebuild` first); keep the built app in scratch for the lead. A store or TestFlight
upload is Kyle's call (stop rule).
