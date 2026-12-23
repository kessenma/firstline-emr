# Phase 6: doorbell, notices, texts editor, privacy texts

Branch `pp-p6-notices` off `patient-portal` after Phases 2-4 are merged. Runs beside Phases 5
and 7. Web only.

Read: README → D4, D7, D8, D9, D10, D21, D27, F19, F23, F27, Flows "Doorbell" and "Switching
mode", "Privacy wording rules"; `contract.md` → Bot ↔ web, Texts, Tables (`portal_notices`,
`portal_notice_texts`, `portal_patient_state`); `apps/web/lib/fhir/autosend/api.ts` (tick answer
shape), `apps/web/lib/notifications/patientMessageNotices.ts` (noise control),
`apps/web/lib/telegram-send.ts` (`callTelegramBotApi`).

## Owns

- New: `apps/web/lib/portal/notices/` (`queue.ts` replacing Phase 4's stub, `tick.ts`, `rules.ts`
  pure decisions + tests, `texts.ts` choosing the text for a patient), `apps/web/lib/portal/bot/doorbell.ts`
  (the only portal file that calls `callTelegramBotApi`, and only with a text from `texts.ts`),
  route `apps/web/app/api/portal-bot/tick/`, routes `apps/web/app/api/admin/portal/notice-texts/`
  and `apps/web/app/api/admin/portal/missions/[missionId]/invite/`, the editor
  `apps/web/components/adminDashboard/sections/organization/portal/NoticeTextsEditor.tsx`, texts
  `packages/shared/src/patient-portal/texts/notices.ts` (fill), `packages/shared/src/patient-portal/texts/bot.ts`,
  `packages/shared/src/patient-portal/texts/privacy.ts`.
- Edits: `apps/web/lib/portal/bot/callback.ts` (`pp:open` → same as `/portal`),
  `apps/web/app/api/telegram-thread/[telegramChatId]/save-message/route.ts` (adds `reply` for
  portal patients, at most once per chat per 10 min, `portal_patient_state.portal_reply_at`),
  `apps/web/utils/telegram/postRegistrationConfirmation.ts` (privacy line + "Open my portal"
  for portal missions; chooser missions get the choice buttons), the mission card's invite button
  and notice override (Phase 4 files, small edits).

Needs from lead: `apps/web/lib/portal/bot/doorbell.ts` in the `portalBoundary.test.ts`
allow-list (reason: sends the fixed notice texts); demo policy rules for the new admin routes;
`/api/portal-bot/tick` in `POSTS_THAT_ONLY_READ` (`apps/web/lib/demo/resetPlan.ts`) so a tick
doesn't count as a demo change.

## Checklist

- [ ] Queue: `queueDoorbell(patientId)` upsert per README Flow (one pending row, batching).
  `queueNotice(patientId, "invite" | "mode_changed")`.
- [ ] Tick (service key): if no mission is in portal or chooser mode, the org default is Telegram
  and nothing is queued → `{state: "off", nextInMs: 300000}`. Else
  claim due notices (`FOR UPDATE SKIP LOCKED`, at most `tickMaxNotices`), apply the rules in
  order (read → skip; visible → recheck; remind window; daily cap), send through
  `callTelegramBotApi("sendMessage", …)` with the [Open my portal] callback button, record
  status, message id or error code (403 → `doorbell_state = blocked`; 429 → retry after its
  `retry_after`); answer `nextInMs` from the earliest due row. Also runs `sweepPortalSignIn()`
  and deletes sent/skipped notices older than 30 days. Works within 8 s.
- [ ] Pure rules with a table test per README Doorbell row, using a fixed clock: gather, visible
  within 2 min, read already, remind after 6 h, 4 per day, blocked.
- [ ] Texts: the notice in the patient's language (`toPatientLanguage(patients.language)`), from
  the mission's override, else the org choice; custom text per language, else the boilerplate it
  was based on; `{clinic}` filled with `getOrgDisplayName()`.
- [ ] Editor (README → Admin): boilerplate radio with the text shown in a chosen language; "Edit a
  copy"; per-language tabs with "uses the boilerplate" for empty ones; `checkNoticeText` errors
  inline; preview bubble with the button; save per scope (org, or a mission from its card).
- [ ] Invite: queue one `invite` per patient of the mission with a Telegram chat and no ended
  link; texts per mode (portal / chooser) with the privacy statement; the card shows the count
  queued and sent.
- [ ] Mode change notices (Phase 4 calls): `mode_changed` when patients leave the portal.
- [ ] Privacy texts (README table) in all 8 languages, English reviewed, others unreviewed, and
  the word-list check in `texts.test.ts` passes.
- [ ] Closed loop: extend `deliver.test.ts` / a new `apps/web/lib/portal/notices/closedLoop.test.ts`:
  for a portal patient, after five staff sends of every kind and a tick, the recording `fetch`
  saw exactly one Bot API call, its text equals the chosen template filled with the clinic name,
  and it contains none of the five message texts.

## Docs (same package; rules: `docs.md`)

- [ ] `apps/docs/content/docs/admin/patient-portal.mdx`: sections "What patients get in Telegram" (the notice rule in
  plain words), "Notice texts" (boilerplates, your own text, languages left empty, `{clinic}`,
  preview), "Inviting a mission's patients". Shots `portaladmin-03-…` editor, `portaladmin-04-…`
  preview (web).
- [ ] `apps/docs/content/docs/patients/portal/index.mdx`: section "Telegram tells you when something is new" (what
  the notice says, why it doesn't come while the portal is open). Shot `portal-05-…` (telegram).
- [ ] `apps/docs/content/docs/clinicians/portal-patients.mdx`: when the patient is told.
- [ ] `apps/docs/content/docs/admin/clinical.mdx`, `apps/docs/content/docs/admin/organization.mdx`, `apps/docs/content/docs/self-hosting/running-your-server.mdx`:
  the lines in `docs.md`'s inventory.
- Needs from lead: the privacy facts for `apps/docs/content/docs/leadership/data-and-privacy.mdx` (what Telegram
  carries for portal patients), written as the table row text, for Phase 11.

## Done when

- Local stack with the Go bot (Phase 3) pointed at the fake Bot API: staff send three messages to
  a portal patient whose portal isn't open → one doorbell after about 2 minutes; with the portal
  page open and visible → none; the patient reads, then staff send again → a new doorbell; a
  Telegram message from the portal patient gets the reply once in 10 minutes.
- Editor saves a custom text for two languages; a patient in a third language gets the
  boilerplate; preview matches what the fake Bot API received.

## Checks

Web types, web tests, guards, commitlint; browser look of the editor and the mission card (light,
dark); the fake Bot API log for the scripted run, attached to the report as counts.
