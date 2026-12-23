# Patient portal: handoff log

Newest at the bottom. Format: `agents.md` → "`log.md` entries".

## 2026-12-23 · plan and work order · plan worker (thread 8377)
Did:        Wrote this folder from the spike, Kyle's round-1 answers and recon of `main` fe64de1e:
            README (F1-F30, D1-D29), contract, agents, docs plan (55 Telegram pages classified),
            phases 0-13, questions (round 2: 13 questions, R2-Q1 and R2-Q2 block the first wave),
            testing. Round-2 board file written to the survey repo, not published.
State:      branch `patient-portal`, docs only, no app code; nothing running.
Next:       lead publishes board `patient-portal-round2`, then dispatches the first wave
            (`pp-p0-seam`, `pp-p1-contract`, `pp-p3-bot`; `pp-p8-change-record` after Phase 1).
Watch out:  `/portal` must not be a bare prefix in `proxy.ts` (it would open `/portal-prototype`);
            send-photo always calls Telegram's own address (record it in-process, Phase 0);
            6-digit pairing codes can look like link codes (D23).

## 2026-12-23 · phase 1 contract · worker (thread 8377)
Did:        Eleven tables, migration 0094 (+ `patient_portal.sql`: trigger, settings row), baseline,
            `@firstline/shared/patient-portal`, `channelForPatient`, reset and backup lists. Applied
            on a main-built seeded copy: every existing row's xmin, ctid, hash, updated_at equal.
State:      branch `pp-p1-contract`, pushed; nothing running (scratch Postgres 5522 stopped).
Next:       lead merges alone, reruns every check on `patient-portal`, dispatches wave 2.
Watch out:  restore matches rows on `id`, so the three tables keyed by mission, patient or scope
            got an `id` primary key; `actor_user_id` set null on account removal is an UPDATE the
            append-only trigger lets through; 5 of 16 seeded patients have no chat (`none`).

## 2026-12-23 · phase 0 (seam) · worker pp-p0-seam
Did:        `deliverToPatient()` in `lib/patient-channel/deliver.ts`; the five senders moved onto it,
            one commit each; recorder before/after byte for byte equal (3 files); guard
            `lib/portal/portalBoundary.test.ts`; `deliver.test.ts` catches the three breaks.
State:      branch `pp-p0-seam` pushed; scratch Postgres 5521 stopped; dev server and fake bot
            stopped. Template DB `pp0_tpl` kept on the scratch Postgres (port 5521) for reruns.
Next:       lead merges, applies the contract wording in the report's Mismatches.
Watch out:  text sends store through `sendTelegramText` itself, so "skip addMessageToThread" can
            only be broken on the media path inside the seam; photo/audio keep their own caption
            rules and sender-name fallbacks ("System" / "Unknown Sender").

## 2026-12-23 · phase 3 (Go bot) · worker pp-p3-bot (thread 8377)
Did:        `portal.go` (/portal, pairing claim before link codes, pp: tap relay, replies with
            URL-refusal fallback), `portal_tick.go` (tick knocker, health `patient_portal`),
            save-message `reply`, main.go wiring; tests on a fake Bot API + httptest web; docs.
State:      branch `pp-p3-bot`, pushed; Go tests 40 -> 70 pass (16 DB skips) on Go 1.27 and 1.23;
            nothing running.
Next:       lead merges; Phase 2 web routes take chatId/fromId as decimal strings (contract
            leaves the JSON types open); pp:open goes to /link, not /callback.
Watch out:  old notices arrive as "inaccessible" callback messages (date 0): read the chat from
            them. `go test -v` output glues "--- PASS" onto a Printf without newline (api.go).

## 2026-12-23 · lead (thread 8377)
Did:        Merged phases 1, 0, 3 into `patient-portal`; phase 1 pushed to main alone (c0500b05,
            migration 0094 applied on production), then phase 0 + proxy entries + the private-chat
            link-code fix (b94fd0e6). Phase 3 (Go) and its docs section wait on the branch until
            the portal is usable (phase 4): the notifications server isn't auto-deployed anyway.
Next:       wave 2 (phases 2, 4, 8).

## 2026-12-23 · phase 8 (change record) · worker pp-p8-change-record (thread 8377)
Did:        `lib/patient/chartChanges.ts` + `patientDetails.ts`; every list and patient-detail
            write records its real changes (staff web/phone, intake form, import); History
            dialog per list row and for the details block, "From patient" mark; docs section.
State:      branch `pp-p8-change-record`, pushed; scratch Postgres 5525 and dev server 3525
            stopped (template DB `pp_p8_tpl` kept on 5525's data dir for reruns).
Next:       lead adds the history route to `chartAccessRoutes.test.ts` (report: Needs from lead).
Watch out:  import undo keeps a patient another table points at, so the record's own import rows
            had to be ignored there (`lib/fhir/import/undo.ts`); a date of birth must be compared
            by calendar day or every web save of Patient info looks like a change.

## 2026-12-23 · phase 2 (sign-in) · worker pp-p2-sign-in (thread 8377)
Did:        `lib/portal/session/` (links, pairing, sessions, requirePortalSession, sweep), sign-in
            and bot routes, `/portal` pages (link landing, code screen, signed-out, placeholder),
            signIn texts in 8 languages, docs page `patients/portal/`; 43 DB checks, 39 e2e checks.
State:      branch `pp-p2-sign-in`, pushed. Scratch Postgres 5523 and dev server 3523 stopped.
Next:       lead merges alone (new entry and session kind); LayoutWrapper and decide.db.test
            items under "Needs from lead".
Watch out:  `decide.db.test.ts` ends the shared pool; `signin.db.test.ts` revives it to pass after
            it in one run. A headless tab reports `document.hidden` (pairing polls pause).

## 2026-12-23 · phase 4 (settings and channel) · worker pp-p4-settings (thread 8377)
Did:        Settings routes + lib (D26 ends sign-ins in the same save), mission and org cards,
            portal path in deliverToPatient (no Bot API call; Phase 0 recording byte-identical),
            save-message `telegram` mark, channel route + chart badge/hint/banner/mark, two docs
            pages + seven one-line links. Browser-checked on 5524/3524 with the fake Bot API.
State:      branch `pp-p4-settings` pushed. Web tests 3174/640/1: the 1 is demo policy coverage,
            fixed by the two lines under Needs from lead. Fake bot, dev server and scratch
            Postgres 5524 stopped.
Next:       lead adds the policy and chart-access lines and the meta.json entries, folds
            settingsDocsLinks.test.ts into Phase 2's docsLinks.test.ts, merges.
Watch out:  forgetMissionPortal must run before delete-mission clears patients' mission_id;
            the chart's message list now carries `storedId` (the stored message id) per item.

## 2026-12-23 · phase 7 (documents and health) · worker pp-p7-documents (thread 8377)
Did:        Routes documents, prescriptions/[id], intake (POST), health; lib/portal/documents.ts +
            documentsRules.ts; pages /portal/documents, …/prescriptions/[id], /portal/health;
            documents and health texts in 8 languages; docs page patients/portal/documents.
State:      branch `pp-p7-documents`, pushed. Scratch Postgres 5528 and dev server 3528 stopped
            (template DB `pp7_tpl` kept in ~/.hermes/pp-lead/pg-5528 for reruns).
Next:       lead adds the four types to types.ts, the page addresses to PORTAL_ROUTES and
            `documents` to portal/meta.json; Phase 5's layout replaces PortalPageFrame's shell.
Watch out:  once a patient has sent the intake form, the form shows only "thanks for
            submitting" (no answers), so the portal hides "Open the form" then. Under heavy
            machine load `next dev` compiles a route for minutes: warm routes with curl first.

## 2026-12-23 · phase 5 (messages, Me, language) · worker pp-p5-chat (thread 8377)
Did:        Messages (pages, polling, text/photo/voice, Join card), Me, language menu (from now
            on through applyPatientDetails), channel choice in portal and bot, media proxy, read
            and presence, `(app)` layout; texts in 8 languages; docs page `patients/portal/messages`.
State:      branch `pp-p5-chat` pushed. Scratch Postgres 5526, dev server 3526, fake Bot API and
            fake S3 stopped. The fake Bot API got no call during the whole run.
Next:       lead merges after Phase 7: add the Documents and My health tabs, let Phase 7's
            PortalPageFrame pass children through (the `(app)` layout draws the shell).
Watch out:  dev compiles take minutes when the Mac is loaded: compile each route once with curl
            before a browser check, or the portal's 20 s request limit gives up first.

## 2026-12-23 · phase 6 (notices) · worker pp-p6-notices (thread 8377)
Did:        `lib/portal/notices/` (rules, queue + store, tick, texts, noticeTexts), `bot/doorbell.ts`
            (the one sender), tick/notice-texts/preview/invite routes, notice editor in the org and
            mission cards, invites, mode-change notice, Telegram reply, registration add-on, docs.
State:      branch `pp-p6-notices` pushed. Scripted run on 5527 with the Go bot and a fake Bot API:
            dev server on 3627 (3527 belonged to another package). Everything stopped afterwards.
Next:       lead: check `SERVICE_KNOCKS` in resetPlan.ts (used instead of POSTS_THAT_ONLY_READ,
            whose test demands read-only routes), merge.
Watch out:  `bot.ts` (texts) and `bot/callback.ts` are also touched by Phase 5: small merges.
            `closedLoop.test.ts` mocks the queue itself; deliver.test's queue mock lasts all run.

## 2026-12-23 · phase 12 (phone labels) · worker pp-p12-phone (thread 8377)
Did:        Phone chat reads /api/patient/{id}/channel (open, foreground, new messages,
            reconnect): Portal/Telegram badge, composer hint, notices banner, "sent on Telegram" on
            the sender line. utils/patientChannel.ts + hooks/usePatientChannel.ts, 25 new tests.
            Docs line + shot slot portalstaff-03 on clinicians/portal-patients.
State:      branch `pp-p12-phone` pushed. Postgres 5531, dev server 3531 stopped; simulator released.
Next:       simulator look: stopped on the disk rule (14.5 GB free) after sign-in, before a chart.
Watch out:  charts on the phone need synced rows: a local look needs a sync service (Docker, not
            allowed here) or rows written into the phone's own database. The 1.0.134 base .app in
            scratch lacks SecureScreen (handled in JS); Data Preferences' Continue shows only after
            the sheet's expand button.

## 2026-12-23 · phases 9 and 12 merged, round 2 recorded · lead (thread 8377)
Did:        Merged pp-p12-phone and pp-p9-edits into patient-portal. Fixed two portal DB tests:
            signin.db expected `pp:ch:portal` to be unanswered (Phase 5 answers it now; uses an
            unknown `pp:` tap instead), notices.db compared rows made in the same millisecond in
            insert order (sorted by kind now; failed ~1 run in 3). Recorded Kyle's round-2 answers
            in questions.md.
State:      every portal DB suite passes on one migrated + seeded scratch database (port 5513):
            decide 4, chartAccess 5, chartChanges 10, chartLooks 4, chartSync 9, documents 12,
            edits 14, notices 8, signin 34, settings 7. Script: ~/.hermes/pp-lead/dbtests.sh.
Next:       Phase 10 (demo), Phase 14 (shared notes), the end-to-end check, docs capture, a private
            docs preview for Kyle, then main.
Watch out:  the DB suites need `bun scripts/seed-demo.ts` after the migrations, and each reads its
            own env variable (PORTAL_TEST_, CHART_ACCESS_TEST_, CHART_CHANGES_TEST_,
            PORTAL_SETTINGS_, PORTAL_RECORD_DATABASE_URL); without it a suite runs 0 tests.

## 2026-12-23 · phase 10 (demo) · worker pp-p10-demo (thread 8377)
Did:        demo-only portal entry (route, chart button with the simulated-notice line), portal rows in
            visitors' spaces (lib/demo/portalSpaces.ts), staff replies to visitors' copies (chat id
            format), intake keeps a patient's mission, admin docs section; seed, list and reset lines
            handed to the lead as a patch.
State:      branch pp-p10-demo pushed. Scratch Postgres 5570 and dev server 3570 stopped.
Next:       lead applies the handed-over lines (seed, spaces, policy, reset, their tests), then
            DEMO_PORTAL_TEST_DATABASE_URL=<scratch> bun test lib/demo/portalEntry.db.test.ts.
Watch out:  a fresh demo couldn't bootstrap (portal_settings' built-in row counted as data); the
            agent browser restarts on slow next-dev pages, so drive flows by script, look by cookie.

## 2026-12-23 · prescriptions as a card · worker pp-rx-card (thread 8377)
Did:        portal patients get one prescription card (deliverToPatient "prescription" kind; line in
            the patient's language, English for staff, `portalCard` on the JSON entry, Open to
            Documents); devices signed out from another device read their own text.
State:      branch pp-rx-card pushed (3 commits + this entry). Scratch Postgres 5590 and dev server
            3590 stopped.
Next:       lead merges; the Phase 0 recorder files are byte-for-byte equal before and after.
Watch out:  the signed-out page tells "signed out elsewhere" from the cookie: the device that
            signed out has it cleared, so no new end reason was needed.

## 2026-12-23 · phase 11 (docs) · worker pp-p11-docs (thread 8377)
Did:        Shared pages (data-and-privacy home for portal facts, status, reach, roadmap, admin
            index, home, how-it-works, changes-since-2025, what-moves, two link-only); 24 portal
            shots from a local stack (two new slots: portal-06, portalmsg-04); shots.mjs skips the
            inline slot example; built-site link check script in the worker's scratch.
State:      branch pp-p11-docs pushed; scratch Postgres 5600, web 3600, fake S3 8602 stopped.
Next:       lead: docs.md and testing.md lines from the report; Telegram shots on the test install.
Watch out:  the org profile name is cached 60 s; a seed without an org name shows "Firstline";
            a headless tab doesn't poll, so reload to see a session ended elsewhere.
