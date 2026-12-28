# Phase 6: the Anesthesia settings page, the lead's notice, Used on this mission

Branch `feat/anes2-settings-page` off `origin/main`, after Phase 5 is merged and deployed.
Web/server worktree. Read D1 to D5, D17, F11 to F14, and the edge cases under "People and roles".

**Starts:** after Phase 5. **Pushes alone:** no (the right itself landed in Phase 5).
**Phone build:** no. **Migration, sync rule:** none.

## What a person can do after it

- An admin marks a mission's anesthesia lead; that person gets one notice.
- The lead opens **Anesthesia settings** for the mission: four settings, what an admin holds
  (read-only), the team, and "Used on this mission".
- An admin opens the same page from the mission's row in the admin dashboard.

## The page

`apps/web/app/anesthesia-settings/[missionId]/page.tsx` (new) and
`apps/web/components/anesthesia-settings/MissionAnesthesiaSettingsView.tsx` (new, our folder), with
the Beta badge and the Beta note.

| Block | What it shows | What it cannot do |
| --- | --- | --- |
| Settings | The four of D3, each with one plain sentence on what it changes and "Default" beside the built-in value. Who changed each last, and when | Change anything outside this mission |
| What an admin holds | The Beta switch, the drug list in use (built-in drafts or the organization's own, with a count), the templates, the limit table picked, the clearances. "Ask an admin of {organization} to change these." | Open the admin dashboard for a non-admin |
| Team | An accordion: people on the mission, those holding the Anesthesia specialty first, then the rest. Each row: name, picture, specialties, a second line for the level ("Nurse anesthetist · in training", or "Not stated"), and marks for lead and planner. Local staff names from the mission's list at the end | Change a person's kind, stage, specialty or marker. Say that anyone was checked |
| Used on this mission | Per drug and unit: the sum the mission's records hold and the number of cases. Struck doses left out. Drip totals listed apart as typed. Nothing converted or added across units | Count stock, compare with anything, export |

- The team comes from My cases' membership module (round 2) and the specialties module
  (`apps/web/lib/specialties/read.ts`); the level from the kinds' columns through
  `apps/web/lib/providerKinds/statement.ts`. Our route joins the list in
  `apps/web/lib/providerKinds/label.guard.test.ts` as a reader that only shows the label. Read
  that test first: its first list names the places that may never name a kind (the files that
  decide who may add to an anesthesia record are among them), so the level reader lives in a file
  of the page's own, outside those places.
- "Used on this mission": `apps/web/app/api/anesthesia/mission-use/route.ts` (new), for admins and
  that mission's lead, with its demo policy rule.
- The destinations setting: the built-in draft list with a switch per entry and a field to add a
  name; marked "Draft, not yet checked by a clinician" until a lead has saved it.

## The notice and the ways in

- `apps/web/lib/anesthesia/leadNotice.ts` (written in Phase 5) sends the one notice of D5; here the
  notice's link is wired to the page, on the web and in the phone's notice list.
- A link "Anesthesia settings" on the Theatre list for the lead and admins (one mount point, named
  to the My cases thread), and a button beside **Cases** in
  `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx`.
- On the phone, the notice opens a short read-only screen with the settings in force and the
  page's address (this is the whole of the phone's part, D4).

## Tests

The view's render tests per caller (lead, admin, a lead of another mission, a member who is not
lead, the feature off, a demo visitor). The banned words test of the kinds plan extended to this
page. "Used" against a hand-made record: struck doses out, two units of one drug as two lines.

## Looked at in a browser

As a clinician marked lead of the seeded Amman mission, as the admin, and as a clinician who is
not lead (no page): light and dark, narrow window; the accordion with seeded kinds and with "Not
stated"; changing each setting and seeing who changed it.

## Docs that travel with it

New `apps/docs/content/docs/admin/mission-anesthesia-settings.mdx`; links from
`apps/docs/content/docs/admin/anesthesia-settings.mdx` and
`apps/docs/content/docs/admin/missions.mdx`.

`CHANGELOG.md`, Added: `[admins] [web] A mission's anesthesia lead can open and change that
mission's Anesthesia settings (beta).`

## Done when

A lead who is not an admin changes a setting in the browser, an admin sees who changed it, a lead
of another mission gets no page, and the page never offers anything the server would refuse.
