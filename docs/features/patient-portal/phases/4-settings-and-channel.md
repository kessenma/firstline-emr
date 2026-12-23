# Phase 4: settings, the portal path, the staff badge

Branch `pp-p4-settings` off `patient-portal` after Phases 0 and 1 are merged. Runs beside Phases
2 and 8. Web only.

Read: README → D1, D4, D8, D10, D16, D26, D27, F21, "Admin, staff and patient experience",
"Switching mode"; `contract.md` → seam, Staff side, Tables;
`apps/web/components/adminDashboard/CLAUDE.md`; `apps/web/components/patient-chart/CLAUDE.md`;
prototype pictures 12 and 13 (`StaffScreens.tsx` on branch `patient-portal-prototype`).

## Owns

- New: `apps/web/lib/portal/settings.ts` (+ tests), routes `apps/web/app/api/admin/portal/settings/`,
  `apps/web/app/api/admin/portal/missions/[missionId]/route.ts`,
  `apps/web/app/api/patient/[id]/channel/route.ts`, components
  `apps/web/components/adminDashboard/sections/missions/portal/` (mission card),
  `apps/web/components/adminDashboard/sections/organization/portal/` (org defaults card; the
  notice texts editor is Phase 6), `apps/web/components/patient-chart/telegram-messages/PortalChannelBadge.tsx`.
- Edits: `apps/web/lib/patient-channel/deliver.ts` (the portal path: store, meta row, call
  `queueDoorbell` from `apps/web/lib/portal/notices/queue.ts`, which this phase creates as a
  no-op stub Phase 6 replaces), `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx`
  (mount the card), the organization section view (mount the defaults card),
  `apps/web/components/patient-chart/telegram-messages/TelegramMessagesView.tsx` (badge, composer
  hint, "sent on Telegram" mark, blocked-notice banner).

Needs from lead: rules in `apps/web/lib/demo/policy.ts` for the two admin routes;
`apps/web/app/api/patient/[id]/channel/route.ts` in `apps/web/lib/patient/chartAccessRoutes.test.ts`.

## Checklist

- [ ] Mission card (README → Admin): three modes, the country note with the mission's `country`
  and a link to `/admin/patient-portal/#check-your-countrys-rules` on the docs site (the page
  this package writes, below), sign-in row "always on" (no date-of-birth switch), session lengths with
  the allowed range, "use the organization's notice / this mission's own" (the own-text editor
  opens Phase 6's editor with the mission scope), invite button disabled with "comes with
  notices" until Phase 6. Shown to admins always; the default stays "Telegram chat (today)" (D19).
- [ ] Org card: default mode for patients without a mission (Telegram default), default session
  lengths.
- [ ] Saving a mode that takes patients out of the portal ends their sessions (`mode_changed`) and
  skips their pending doorbells (Phase 6's queue; a stub call now) in the same request.
- [ ] Portal path in `deliverToPatient`: no Bot API call; message stored with the same text the
  Telegram path would have stored (signature rules included); `portal_message_meta` `staff_portal`;
  the Telegram path writes `staff_telegram` meta only for patients whose mission is portal or
  chooser (so badges work; nothing for other patients).
- [ ] Runtime closed-loop test in `apps/web/lib/patient-channel/deliver.test.ts`: a recording
  `fetch` sees zero Bot API calls for a portal patient across text, photo, audio, prescription and
  cancellation sends.
- [ ] Save-message (bot route, existing): for a portal patient write meta `telegram` (the Q5 mark).
  The reply text is Phase 6.
- [ ] `/api/patient/{id}/channel` with the chart rule; the badge reads it (web chart), refreshes on
  focus.
- [ ] Staff texts are English (staff UI isn't translated today).

## Docs (same package; rules: `docs.md`)

- [ ] Create `apps/docs/content/docs/admin/patient-portal.mdx` "Patient portal": nothing changes until you switch a
  mission, the three modes and what each means for patients, **Check your country's rules**
  with the heading id `[#check-your-countrys-rules]` (content: `docs.md` → New pages), sign-in
  (Telegram only, no passwords), session lengths and their range, the organization defaults.
  ~450 words. Shots `portaladmin-01-…` mission card, `portaladmin-02-…` org card (web).
- [ ] Create `apps/docs/content/docs/clinicians/portal-patients.mdx` "Patients on the portal": the badge, where
  your messages, prescriptions and call invites go, "sent on Telegram", the "notices can't reach"
  banner; privacy in one sentence linking data-and-privacy. ~450 words. Shot `portalstaff-01-…`.
- [ ] One-line edits with a link: `apps/docs/content/docs/admin/missions.mdx`, `apps/docs/content/docs/admin/organization.mdx`,
  `apps/docs/content/docs/clinicians/messaging.mdx`, `apps/docs/content/docs/clinicians/prescriptions.mdx`, `apps/docs/content/docs/clinicians/video-calls.mdx`,
  `apps/docs/content/docs/clinicians/exporting.mdx`, `apps/docs/content/docs/patients/for-pharmacists.mdx` (inventory rows in `docs.md`).
- [ ] The mission card's two links, the org card's link and the badge's "How this works" come
  from `PORTAL_DOCS_LINKS`; add `adminPage`, `countryRules`, `staffPage` to
  `apps/web/lib/portal/docsLinks.test.ts`.
- Needs from lead: `patient-portal` in `apps/docs/content/docs/admin/meta.json` (after `missions`),
  `portal-patients` in `apps/docs/content/docs/clinicians/meta.json` (after `messaging`).

## Done when

- Browser: set a seeded mission to Portal, open a seeded patient of it: the
  chart shows the Portal badge and hint; a staff message is stored and appears in the chart, and
  the fake Bot API received nothing; switch the mission back: badge says Telegram, the next
  message reaches the fake Bot API.
- Admin cards save and reload; a demo visitor can change them (rules) and the reset restores them.

## Checks

Web types, web tests, guards, commitlint; browser look of the mission card, org card and chart
panel (light, dark), and a narrow window for the chart panel.
