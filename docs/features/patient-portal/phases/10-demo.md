# Phase 10: demo

Branch `pp-p10-demo` off `patient-portal` after Phases 5-8 are merged. Runs beside Phases 9 and
11. Web only; most files are the lead's, so the worker hands over exact lines.

Read: README → D25, F11, Data model side lists; root `CLAUDE.md` → "Demo server";
`docs/features/demo-mode-plan.md`, `docs/features/demo-per-visitor.md`; `apps/web/lib/demo/seed.ts`,
`apps/web/lib/demo/spaces.ts`, `apps/web/lib/demo/resetPlan.ts`.

Default used until R2-Q10 is answered: demo visitors may open the portal as a made-up patient.

## Owns

- New: `apps/web/app/api/demo/portal-entry/route.ts` (demo only: `await isDemo()` first, else 404;
  staff session with the chart rule; makes a portal session for that seeded patient, reason in
  `device_label` "Demo"), `apps/web/components/patient-chart/telegram-messages/DemoPortalEntry.tsx`
  (button "Open this patient's portal", shown only when `useDemo()` and the patient's channel is
  portal), tests `apps/web/lib/demo/portalEntry.test.ts`.
- Needs from lead (send the exact lines): seed rows in `apps/web/lib/demo/seed.ts` (portal
  settings: one seeded mission in Portal mode, one seeded patient there with a
  Telegram chat id, a few portal messages, a sent prescription; `SEED_VERSION` bumped), the
  `SPACE_TABLES` decision for `portal_patient_state`, `portal_sessions`, `portal_message_meta`
  and `chart_changes` in `apps/web/lib/demo/spaces.ts` (+ the trigger in `demo_spaces.sql` through
  a migration, if needed), a rule for the new route in `apps/web/lib/demo/policy.ts`.

## Checklist

- [x] The entry can't exist outside a demo: the route answers 404 unless `isDemo()`, and a test
  proves it with `setDemoMarkerLookupForTests`.
- [x] On a demo, doorbells and invites are "sent" by `callTelegramBotApi`'s demo answer (no
  network), and the notice shows as sent in the staff panel.
- [x] Visitor copies (per-visitor spaces): a visitor's portal session sees only their copy of the
  patient; another visitor's entry can't open it.
- [x] Reset: all portal rows go; the seed puts back the settings.

## Done when

- Local demo (`DEMO_MODE=true`, `POST /api/demo/reset` with the service key): as the visitor,
  open the seeded portal patient's chart, tap "Open this patient's portal", chat as the patient in
  a second tab, see the doorbell recorded as simulated; after a reset everything is back to the
  seed.
- With `DEMO_MODE` unset the route answers 404.

## Checks

Web types, web tests (`resetPlan.test.ts`, `policy.test.ts` included), guards, commitlint; browser
look of the entry button and the portal on the demo.
