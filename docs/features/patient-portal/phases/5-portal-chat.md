# Phase 5: portal pages — messages, Me, language

Branch `pp-p5-chat` off `patient-portal` after Phases 2 and 4 are merged. Runs beside Phases 6
and 7. Web only.

Read: README → D11, D14, D15, D17, D24, F9, F20, F22, F24, "Sending both ways", "Switching
language", "Admin, staff and patient experience" (Patient); `contract.md` → Patient portal API
(Phase 5 rows), Texts; prototype pictures 6-8, 10 and the files `Conversation.tsx`,
`MessagesScreen.tsx`, `PatientScreens.tsx` (Me), `PortalShell.tsx`, `portalText.ts` on branch
`patient-portal-prototype`.

## Owns

- New: `apps/web/app/portal/(app)/layout.tsx` (shell: header with clinic and language menu, tab
  bar, `dir` from `RTL_LANGUAGES`), `apps/web/app/portal/(app)/messages/page.tsx` (home),
  `apps/web/app/portal/(app)/me/page.tsx`, components in `apps/web/components/patient-portal/`
  (conversation, composer, voice recorder, language dialog, Me cards), routes
  `apps/web/app/api/portal/messages/` (incl. `upload-photo`, `upload-audio`),
  `apps/web/app/api/portal/read/`, `apps/web/app/api/portal/presence/`,
  `apps/web/app/api/portal/media/`, `apps/web/app/api/portal/me/route.ts` (GET),
  `apps/web/app/api/portal/language/`, `apps/web/app/api/portal/channel/`, texts
  `packages/shared/src/patient-portal/texts/chat.ts` and `packages/shared/src/patient-portal/texts/me.ts`.
- Edit: `apps/web/app/portal/page.tsx` (redirect to messages), `apps/web/lib/portal/bot/callback.ts`
  (`pp:ch:portal`, `pp:ch:telegram`).

Needs from lead: the two upload routes in the proxy matcher's exclusion (`apps/web/proxy.ts`,
`apps/web/proxy.uploads.test.ts`) and blocked rules for them in `apps/web/lib/demo/policy.ts`;
each upload handler starts with `demoBlockForUpload` (`apps/web/lib/demo/uploadGate.ts`).

## Checklist

- [ ] Messages: page of 50, older on scroll; poll `?after=` every 10 s while visible and on focus;
  send text (optimistic, `clientId`); photo (camera or file) and voice note (hold to talk), stored
  under the Telegram prefixes of the patient's chat (F22) through `storageService`; staff
  translations shown like the prototype ("Translated from … · Show original"); a call invite
  link shows as a Join card; staff names as stored; chips above (next call, prescription, form;
  the last two link to Phase 7 pages and hide until then).
- [ ] Patient messages: `addMessageToThread` with sender and type as the bot's saves use today
  (read `apps/web/app/api/telegram-thread/[telegramChatId]/save-message/route.ts` and match it),
  `incrementUnreadCount`, `notifyPatientMessage`, meta `portal`. Media messages refuse on a demo
  (`messageCarriesMedia`).
- [ ] Read marker: POST `/api/portal/read` when the newest staff message is on screen and the page
  is visible; presence POST every 30 s while visible (`visibilitychange`), stops when hidden.
- [ ] Media: `/api/portal/media?key=` → `mediaOwnerFromKey(key)` must be the session's chat (or
  404), then stream through `storageService` (no signed URL handed out).
- [ ] Me: details (read only in this phase; Phase 9 adds edits), language row, devices (this one
  first, "sign out" per device, "sign out everywhere"), "Telegram tells me when something is new"
  (state: ok / can't reach you), "Who can read my messages" (care team names and roles + the
  privacy line), and for chooser missions "Where we talk" (portal / Telegram; choosing Telegram
  ends the session after a confirm).
- [ ] Language: menu in the header with the 8 languages in their own script; the dialog (README
  Flow); "from now on" writes `patients.language` — through `applyPatientDetails` if Phase 8 has
  merged, else a direct update with a "Needs from lead" note to switch it to the helper (so it is
  recorded).
- [ ] Texts in all 8 languages; Arabic and the three other right-to-left languages render
  mirrored (icons that point flip, numbers don't).
- [ ] Slow network: `fetch` with an `AbortController` timeout; a failed send keeps the text with
  "Not sent — tap to try again".

## Docs (same package; rules: `docs.md`)

- [ ] Create `apps/docs/content/docs/patients/portal/messages.mdx` "Messages and language": reading and
  writing, photos and voice notes, translations, the Join card, switching language ("from now
  on" or "just for now"), and for chooser missions "Telegram or the portal". ~300 words. Shots
  `portalmsg-01-…` messages, `portalmsg-02-…` Arabic, `portalmsg-03-…` language dialog (web-phone).
- [ ] One-line edits: `apps/docs/content/docs/patients/for-patients.mdx`, `apps/docs/content/docs/patients/video-call.mdx`,
  `apps/docs/content/docs/clinicians/telegram-notices.mdx`, `apps/docs/content/docs/clinicians/mobile-app/notifications-calls-dictation.mdx`.
- Needs from lead: `messages` in `apps/docs/content/docs/patients/portal/meta.json`.

## Done when

- Browser, signed in as a seeded portal patient (Phase 2 flow): read and send text, a photo and a
  voice note; the web chart shows them at once (live update) with the right badge; a staff reply
  appears in the portal within 10 s; language switch both ways; Arabic layout mirrored; sign out
  everywhere ends the other browser's session.
- The fake Bot API received nothing during all of it.

## Checks

Web types, web tests, guards, commitlint; browser look at 390 px and 1280 px, light and dark,
English and Arabic, of messages, Me and the language dialog.
