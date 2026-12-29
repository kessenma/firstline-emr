# Phase 6C: the admin's switch, and the lead's editors for the drug list and the templates

Branch `feat/anes2-lists-editor` off `origin/main`, after Phase 6. Web/server lane. Read D3, D22,
D23 and F28 of [the work order](../README.md).

**Starts:** after Phase 6. **Phone build:** no. **Migration, sync rule:** none.
**Pushes alone:** no. The right itself (who the server lets through) went out alone in Phase 5B;
this phase is the screens.

Kyle, Q66: "I would like to default it is as read only for the lead but then the admin can
toggle if they want to give them edit access as well."

## What a person can do after it

- An admin opens **Beta Features → Anesthesia record: settings** and finds one more card:
  **Anesthesia leads can change the drug list and the case templates**. Off until switched on.
  Under it, in plain words: what a lead can then change, what stays with admins (the limit
  table, the clearances, the Beta switch), and that every change is kept with who and when.
- With it on, an anesthesia lead's settings page shows the drug list and the templates as
  editors, not as read-only lists.
- Admins and leads see a **History** under each list: what changed, who, when, and whether they
  acted as an admin or as a lead.

## Files

- The card in
  `apps/web/components/adminDashboard/sections/beta-features/anesthesia/AnesthesiaSettingsView.tsx`
  and its view model beside it. The switch is saved through the organization's profile, like the
  switch that lets a care-team lead delete a patient.
- The editors: the cards that exist
  (`apps/web/components/adminDashboard/sections/beta-features/anesthesia/DrugListCard.tsx`,
  `apps/web/components/adminDashboard/sections/beta-features/anesthesia/TemplatesCard.tsx`),
  mounted on the lead's page. No second editor is written.
- `apps/web/components/anesthesia-settings/ListHistory.tsx` (new) from
  `GET /api/anesthesia/list-changes` (added here, for admins and for leads while the switch is
  on; its demo rule).
- Every label for a lead comes from the labels file.

## Rules to hold

- A template still charts nothing and holds no dose: the editor has no such field, and the
  server refuses one (Phase 5B's test).
- A save based on a row someone changed meanwhile is refused with who changed it and when; the
  typed text stays on screen.
- When the switch goes off while a lead has an editor open, the next save is refused with "An
  admin has switched this off. Your change was not saved." The form turns read-only and keeps
  what was typed so it can be copied.
- On a demo the organization's lists stay blocked, as today: the card and the editors show, and
  saving says so. The history shows seeded lines.

## Tests

Render tests per caller and switch state. The stale-save refusal. The switch going off mid-edit.
The history's lines for an admin's change and a lead's change.

## Demo seed

Three history lines on the seeded lists (made-up people, one as admin, two as lead), so the
History is not empty. A new `SEED_VERSION`.

## Review stop: what to look at on the demo

- Enter with admin rights → Admin dashboard → Beta Features → Anesthesia record: settings → the
  new card. Read its words. (Saving is switched off on the demo.)
- Enter as a clinician → Theatre list → **Anesthesia settings** → the drug list and templates
  blocks, and **History**.
- Kyle's notes on this page and on Phase 6's go into **6B**.

## Docs that travel with it

`apps/docs/content/docs/admin/anesthesia-settings.mdx` (the card),
`apps/docs/content/docs/admin/mission-anesthesia-settings.mdx` (the editors and the history),
`apps/docs/content/docs/admin/beta-features.mdx` (one line).

`CHANGELOG.md`, Added: `[admins] [web] An admin can let anesthesia leads change the drug list
and the case templates; every change is kept with who and when (beta).`

## Done when

On a local stack a lead who is not an admin changes a drug with the switch on, is refused with
it off, and an admin reads both in the History.
