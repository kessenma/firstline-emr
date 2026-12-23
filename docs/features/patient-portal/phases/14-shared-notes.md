# Phase 14: sharing clinical notes with portal patients

Branch `pp-p14-notes` off `patient-portal` at 0a457516 (Phases 0-8 merged). Runs beside Phases 9,
10 and 12; touches none of their files. Web only. Carries its own small migration (lead brief).

Kyle (survey R2-Q5), word for word:

> I would like an option for clinical notes to be shared. But I want to make sure we are tracking
> who shared what note and they should be able to be unshared. If you're sharing a note that is not
> yours it should notify the author of the clinical note. Also on the patient chart the general notes
> that are patient facing should be made clear. Then if a note is shared it should also be made clear
> that it was shared with a patient from the clinical side.

Read: README → D6, D8, D13, D19, F15, F25, Edge cases "Chart and edits" ("Clinical notes: never
shown in v1", which this phase replaces for shared notes only); `apps/web/db/schema/notes.ts`;
`apps/web/app/api/patient/[id]/notes/doctor-notes/route.ts` (the only writer of `note_edits`);
`apps/web/components/patient-chart/PatientNotes/`; `apps/web/lib/portal/documents.ts`;
`packages/shared/src/care-team/chart-access-record.ts`; `apps/web/lib/NotificationService.ts` and
`apps/web/lib/delivery/staffBot.ts` (staff notices, staff bot detail levels);
`packages/shared/src/staff-bot/templates.ts`.

## Findings

| # | Finding | Where | Consequence |
|---|---|---|---|
| N1 | There is no patient-facing note kind. Note types are procedure, SOAP (`subjective`), brief (`blank`), triage and `patient_call` (machine transcript); none is meant for patients | `apps/web/db/schema/notes.ts` (`note_type`) | No "Patient-facing" label to add. The "Shared with patient" badge is the mark that a note is patient-facing (Questions, Q-P14-7) |
| N2 | `notes` and `note_edits` sync to phones; `note_edits` is read-only for phones (`uploadRoutes.ts`), written only by the doctor-notes route | `apps/powersync-server/config/sync-rules.yaml`, `apps/mobile/src/services/powersync/uploadRoutes.ts` | No new column on `notes` (D6). A share is a `note_edits` row the server writes; phones can't forge one |
| N3 | `note_edits` keeps a full content snapshot per entry, cascades with the note, is in the backups, the demo wipe and the demo spaces | `note_edits`, `apps/web/lib/backup/columnMaps.ts`, `apps/web/lib/demo/resetPlan.ts`, `apps/web/lib/demo/spaces.ts` | The share entry's snapshot **is** the shared version. No new table, so no new backup, wipe or space entry |
| N4 | Phones and the web show `edit_type` as a raw word when it has no label, and count every entry with an editor as a "contribution" | `apps/mobile/src/components/patient-chart/notes/EditHistoryAccordion.tsx`, `apps/mobile/src/components/patient-chart/notes/NoteContributors.tsx` | Released phones show "shared" / "unshared" in Edit History (correct) and count the sharer as a contributor (cosmetic; phone follow-up). The web filters shares out of Contributors |
| N5 | `chart_access_log.action` is `varchar(16)` with values from `CHART_ACCESS_ACTIONS` | `apps/web/db/schema/chartAccess.ts` | `share-note` and `unshare-note` fit; no column change |
| N6 | `notificationService.send` already reaches the in-app list, push and the staff bot (by each person's settings and the admin's detail level). The bot's text comes from templates keyed by push type; free text only at "full" | `apps/web/lib/NotificationService.ts`, `packages/shared/src/staff-bot/templates.ts` | The author notice is one `send` with push type `note_shared` and a template that never uses note text |
| N7 | Docs say published notes can't be edited in the web or iPhone app, but the doctor-notes PATCH still accepts content for a published note | `apps/docs/content/docs/clinicians/notes.mdx`, doctor-notes PATCH | "Edited since shared" is rare but possible; the chart compares the note with the shared snapshot |

## Decisions (the brief's defaults; each is a question below)

| # | Decision |
|---|---|
| P1 | Off until an admin turns it on: `portal_settings.share_notes` (default false), a switch "Clinicians may share notes with patients" in Organization → Patient portal. Off: no Share button, the portal shows no notes, existing shares stay recorded and can still be unshared |
| P2 | Only portal patients: the patient's channel (`decideChannel`) must be `portal`. Telegram patients get no Share button and the route refuses (409 `not_portal`). Note text never goes to Telegram (guard test) |
| P3 | Only published notes (`draft = false`) of types SOAP, procedure, brief and triage. Machine call transcripts (`patient_call`) are not shareable in v1. The patient sees the snapshot taken at sharing; the chart shows "Edited since shared" when the note differs; sharing again shares the current version |
| P4 | Who may share or unshare: anyone the chart rule lets open the chart (`denyUnlessChartAccess`), web or phone session |
| P5 | Sharing someone else's note tells its author (`notes.author_id`, when set and not the sharer): in-app notice, push and staff bot by their settings, naming the note (type and date) and the sharer, never note text. Unsharing tells nobody (not the patient, not the author) |
| P6 | Record: each share and unshare writes, in one transaction, a `note_edits` row (`shared` with the snapshot / `unshared`, editor = who) and a `chart_access_log` row (`share-note` / `unshare-note`, reason = note kind, date, note id and the version id). Both append-only in practice (no route updates or deletes them) |
| P7 | A note's share state = its newest `shared`/`unshared` entry. Rows are taken under a row lock on the note, so two clicks can't interleave |
| P8 | Portal: "Notes from your care team" in Documents (title, author, date; tap opens the note), text as written, no machine translation in v1. Every route `requirePortalSession` and the session's patient only: another patient's note id, an unshared, draft or deleted note, or sharing switched off → 404 |
| P9 | Web only. Phones show nothing new (follow-up: hide shares from phone Contributors, show the badge) |

## Owns

- Migration: `apps/web/db/migrations/0095_*.sql` + snapshot + `_journal.json`, baseline (lead brief:
  this phase generates its own). Schema: `note_edit_type` gains `shared`, `unshared`
  (`apps/web/db/schema/notes.ts`); `portal_settings.share_notes` (`apps/web/db/schema/patientPortal.ts`).
- New: `apps/web/lib/portal/noteSharingRules.ts` (+ test: who may share, state from entries,
  edited-since, portal sections, the author notice text), `apps/web/lib/portal/noteShares.ts`
  (setting, share, unshare, chart read, portal reads), `apps/web/lib/portal/noteShares.db.test.ts`
  (variable `NOTE_SHARES_TEST_DATABASE_URL`), `apps/web/lib/portal/noteSharesBoundary.test.ts`
  (no Telegram path from the sharing code).
- Routes: `apps/web/app/api/patient/[id]/note-shares/route.ts` (GET, chart), 
  `apps/web/app/api/patient/[id]/notes/[noteId]/share/route.ts` (POST share, DELETE unshare),
  the `shareNotes` field of the existing `apps/web/app/api/admin/portal/settings/route.ts` (as built;
  no separate route), `apps/web/app/api/portal/notes/route.ts`
  (GET), `apps/web/app/api/portal/notes/[id]/route.ts` (GET).
- Staff UI: `apps/web/components/patient-chart/PatientNotes/NoteSharing.tsx` (badge, Share, Unshare),
  used in `PreviousNotesView.tsx` and `CombinedNotesView.tsx`; `NoteContributors.tsx` leaves share
  entries out; Edit History shows "shared with patient" / "unshared". Admin:
  `apps/web/components/adminDashboard/sections/organization/portal/NoteSharingSetting.tsx` in
  `PortalDefaultsCard.tsx`.
- Portal UI: `apps/web/components/patient-portal/documents/NotesSection.tsx`,
  `apps/web/components/patient-portal/documents/NoteScreen.tsx`, page
  `apps/web/app/portal/(app)/documents/notes/[id]/page.tsx`, one line in `DocumentsScreen.tsx`.
- Shared: `packages/shared/src/patient-portal/texts/notes.ts` (8 languages) and its line in
  `texts/index.ts`; `share-note`, `unshare-note` in `packages/shared/src/care-team/chart-access-record.ts`;
  template `note_shared` in `packages/shared/src/staff-bot/templates.ts`; `NoteEditType` in
  `packages/shared/src/patient/note-types.ts`.

## Checklist

- [ ] Migration generated with drizzle, in the journal, baseline regenerated; applies on a scratch
  database built by the base.
- [ ] Setting: off by default; admin switch; GET/PUT admins only.
- [ ] Share / unshare routes with the rules P2-P7; answers 404 for a note of another patient,
  409 with a code for off, not portal, draft, transcript, not shared.
- [ ] Record: one `note_edits` and one `chart_access_log` row per share and unshare, nothing on a
  refused request; the admin Chart Access Record shows them with their labels.
- [ ] Author notice: once per share of someone else's note; none for one's own; no note text in
  any field (test).
- [ ] Chart: "Shared with patient" badge (who, when) on the note in the list and in Latest;
  "Edited since shared"; Share / Unshare (confirm dialogs); no Share button for Telegram patients
  or while off.
- [ ] Portal: section in Documents and the note page, 8 languages, right to left.
- [ ] DB tests: rules and isolation (A can't read B's note, an unshared note is 404, sharing off
  hides all), and a bite test: the isolation test fails when the patient filter is removed.

## Docs (same package; rules: `docs.md`)

- [ ] `apps/docs/content/docs/clinicians/notes.mdx`: section "Sharing a note with the patient"
  (who can, which notes, the badge, edited since shared, unsharing, the author is told, the record).
  Shot slot `notes-06-…` (web).
- [ ] `apps/docs/content/docs/patients/portal/documents.mdx`: section "Notes from your care team"
  (shown as written, not translated). Shot slot `portaldocs-05-…` (web-phone).
- [ ] `apps/docs/content/docs/admin/patient-portal.mdx`: one line under Organization defaults.
- Needs from lead: the privacy facts on `apps/docs/content/docs/leadership/data-and-privacy.mdx`
  (single-writer, `docs.md`).

## Needs from lead (expected)

- `apps/web/lib/backup/columnMaps.ts` → `portal_settings.columns`: `share_notes: "shareNotes",`.
- `apps/web/lib/patient/chartAccessRoutes.test.ts`: rows for the two new chart routes.
- The privacy-page lines (above). Edge-case row in README "Chart and edits".

## Done when

- Browser, staff side: with the setting on, a doctor shares another clinician's published note of a
  portal patient; the badge shows the doctor and the time; the author has one notice; unshare
  removes the badge. A Telegram patient's chart has no Share button.
- Browser, portal: the patient sees the note under Documents → Notes from your care team, in
  English and Arabic; after unshare, the list is empty and the note's address is a 404.
- DB tests green; the bite test shows the isolation test failing without the patient filter.

## Checks

Web types, web tests, shared tests, the DB suite, guards, migration checks, docs checks,
commitlint; browser look of the staff badge and the portal section (English, Arabic).

## Questions (defaults used)

| # | Question | Default used |
|---|---|---|
| Q-P14-1 | Off until an admin turns it on? | Yes: organization setting, off |
| Q-P14-2 | Only portal patients? | Yes; never through Telegram |
| Q-P14-3 | Only published notes; patient keeps the shared version after an edit? | Yes; "Edited since shared" in the chart, share again to update |
| Q-P14-4 | Who may share? | Anyone who may open the chart |
| Q-P14-5 | Notify the author when someone else unshares their note too? | No, only on share |
| Q-P14-6 | Call transcripts (`patient_call`) shareable? | No in v1 (unreviewed machine text) |
| Q-P14-7 | "Patient-facing general notes": no such kind exists. Add one? | No new kind; the "Shared with patient" badge marks patient-facing notes |
| Q-P14-8 | Translate shared notes? | No in v1; shown as written, the docs say so |
| Q-P14-9 | Phone app | Nothing new in v1; follow-up |
