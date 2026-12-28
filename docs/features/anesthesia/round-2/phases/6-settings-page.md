# Phase 6: the Anesthesia settings page and the lead's notice (web)

Branch `feat/anes2-settings-page` off `origin/main`, after Phase 5B is merged and deployed.
Web/server lane. Read D1 to D5, D17, D20, D24, D25, F11 to F14, F27, and the edge cases under
"People and roles" and "Leads, lists and the switch".

**Starts:** after Phase 5B (the right itself went out alone there) and Phase 14 (the labels).
**Pushes alone:** no. **Phone build:** no. **Migration, sync rule:** none.

## What a person can do after it

- An admin marks a mission's anesthesia lead; that person gets one notice.
- The lead opens **Anesthesia settings** for the mission: four settings, what an admin holds
  (read-only until Phase 6C), the team with its leads labelled, and a link to **Drugs on this
  mission**.
- An admin opens the same page from the mission's row in the admin dashboard.

## The page

`apps/web/app/anesthesia-settings/[missionId]/page.tsx` (new) and
`apps/web/components/anesthesia-settings/MissionAnesthesiaSettingsView.tsx` (new, our folder), with
the Beta badge and the Beta note.

| Block | What it shows | What it cannot do |
| --- | --- | --- |
| Settings | The four of D3, each with one plain sentence on what it changes and "Default" beside the built-in value. Who changed each last, and when | Change anything outside this mission |
| What an admin holds | The Beta switch, the drug list in use (built-in drafts or the organization's own, with a count), the templates, the limit table picked, the clearances. "Ask an admin of {organization} to change these." | Open the admin dashboard for a non-admin. (Phase 6C turns two of these into editors when an admin allows it) |
| Team | An accordion: the mission's leads first, each with its label, then people holding the Anesthesia specialty, then the rest. Each row: name, picture, specialties, a second line for the level ("Nurse anesthetist · in training", or "Not stated"). Local staff names from the mission's list at the end | Change a person's kind, stage, specialty or marker. Say that anyone was checked |
| Drugs | A link to **Drugs on this mission** (the drugs plan) | |

- The team comes from the membership module (`apps/web/lib/missions/membership.ts`) and the
  specialties module (`apps/web/lib/specialties/read.ts`); the level from the kinds' columns
  through `apps/web/lib/providerKinds/statement.ts`. Our route joins the list in
  `apps/web/lib/providerKinds/label.guard.test.ts` as a reader that only shows the label. Read
  that test first: its first list names the places that may never name a kind (the files that
  decide who may add to an anesthesia record are among them), so the level reader lives in a file
  of the page's own, outside those places.
- Every lead label comes from `packages/shared/src/my-cases/missionRoleLabels.ts`.
- The destinations setting: the built-in draft list with a switch per entry and a field to add a
  name; marked "Draft, not yet checked by a clinician" until a lead has saved it.
- Nowhere on the page, in the notice or in the docs is a lead called a "user type" or an
  "account type".

## The notice and the ways in

- `apps/web/lib/anesthesia/leadNotice.ts` (written in Phase 5B) sends the one notice of D5; here
  the notice's link is wired to the page.
- A link "Anesthesia settings" on the Theatre list for the lead and admins (one mount point, named
  to the My cases thread), and a button beside **Cases** in
  `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx`.
- On the phone, until Phase 13, the notice says the page is on the web and shows its address.

## Demo seed (moved here from Phase 11)

- The seeded doctor a visitor enters as is marked anesthesia lead of the Amman mission. Markers
  are rows of a mission-keyed table: a visitor's copy gets its own row, pointing at the visitor's
  own copy of that account, as the planner marker does today.
- One seeded clinician on that mission holds the Anesthesia specialty and the kind "Nurse
  anesthetist", so the team shows a level that is not a doctor's.
- A new `SEED_VERSION`. Settings a visitor changes are their own copy; the nightly reset puts the
  defaults back.

## Tests

The view's render tests per caller (lead, admin, a lead of another mission, a member who is not
lead, the feature off, a demo visitor). The banned words test of the kinds plan extended to this
page, with "user type" and "account type" added for this folder.

## Looked at in a browser

As a clinician marked lead of the seeded Amman mission, as the admin, and as a clinician who is
not lead (no page): light and dark, narrow window; the accordion with seeded kinds and with "Not
stated"; changing each setting and seeing who changed it.

## Review stop: what to look at on the demo

- Enter the demo as a clinician, in a private window → **Theatre list** → **Anesthesia
  settings**.
- Try: each of the four settings; open the team; read "What an admin holds".
- Then enter with admin rights → Admin dashboard → Missions → Amman → **Anesthesia settings**.
- The lead sends the link with two screenshots of the team block. Kyle's notes on this page and
  on Phase 6C's go into **6B**. The phone page (Phase 13) waits for 6B.

## Docs that travel with it

New `apps/docs/content/docs/admin/mission-anesthesia-settings.mdx`; links from
`apps/docs/content/docs/admin/anesthesia-settings.mdx` and
`apps/docs/content/docs/admin/missions.mdx`.

`CHANGELOG.md`, Added: `[admins] [web] A mission's anesthesia lead can open and change that
mission's Anesthesia settings (beta).`

## Done when

A lead who is not an admin changes a setting in the browser, an admin sees who changed it, a lead
of another mission gets no page, and the page never offers anything the server would refuse.
