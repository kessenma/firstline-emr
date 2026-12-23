# Proposed edits to the root `CLAUDE.md`

Agents never edit `CLAUDE.md` or `AGENTS.md`. These are the lines a person may paste once the
feature is on `main` (Phase 13). Nothing here is applied.

## In "Telegram Bot & Patient Messaging", after "Message Flow"

```markdown
### Patient portal

Plan: `docs/features/patient-portal/`. Per mission, patients can talk with staff at `/portal`
instead of in Telegram; Telegram then only signs them in and rings a doorbell. There is no
beta switch: every mission starts on Telegram, and portal routes refuse other patients.

- Every staff send to a patient goes through `deliverToPatient()`
  (`apps/web/lib/patient-channel/deliver.ts`), which picks Telegram or the portal
  (`channelForPatient`). Don't call `sendTelegramText`/`callTelegramBotApi` from a route.
- Patient routes are `/api/portal/*` (portal cookie only, never Telegram); bot routes are
  `/api/portal-bot/*` (service key only). `lib/portal/portalBoundary.test.ts` and
  `app/api/portal/portalCallerChecks.test.ts` keep it that way.
- Portal messages use the same store (`addMessageToThread`); `portal_message_meta` says which
  way a message travelled.
- Patient-detail and list-item writes go through `applyPatientDetails` / the list helpers, which
  record `chart_changes` for staff and patients alike.
- Patient texts live in `packages/shared/src/patient-portal/texts/` in all 8 languages.
```

## In "Demo server"

```markdown
- The portal's demo-only entry (`/api/demo/portal-entry`) answers 404 unless `isDemo()`.
```

## `apps/notifications-server/CLAUDE.md` (from Phase 3)

- In the `/health` line, the component list becomes `database`, `patient_bot`, `staff_bot`,
  `apns`, `openemr_auto_send`, `patient_portal`, plus: "`patient_portal` (the portal's notice
  timer, `portal_tick.go`) never makes the server unhealthy."
- Under Key Files: "`portal.go` — patient portal relays (`/portal`, sign-in codes, `pp:` taps,
  replies); `portal_tick.go` — knocks `/api/portal-bot/tick`."
