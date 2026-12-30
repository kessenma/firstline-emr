# Phase 14: leads are visible (web and server)

Branch `feat/mission-leads-visible` off `origin/main`. Web/server lane. Read D20, D21, F27 of
[the work order](../README.md), and the availability plan's AV7 and AV8
([its README](../../../availability/README.md)): Kyle answered both on 28 Dec 2026. The marker
is wanted, per mission, and optional.

**Starts:** next in the web lane. **Phone build:** no (Phase 15). **Migration, sync rule:** none.
**Pushes alone: yes.** It adds a marker an admin can put on a person. The marker opens nothing;
a guard test shows that.

Kyle, Q65: "in the UI it should be apparent who the 'leads' are for both anesthesia and surgeons
on missions, as I am imagining these situations are quite hierarchical anyways."

**Agreed with the My cases lead on 28 Dec 2026.** This phase builds the `surgical_lead` marker: a
label, no right, the block in the Cases dialog, the labels file. `MISSION_ROLES` and the Cases
dialog are this phase's to change for it. It adds one value and one block; the list below is
what it touches in My cases' files.

Keep out of what that lead has in hand: the programs groundwork (its migration,
`apps/mobile/src/hooks/useMissions.ts`,
`apps/mobile/src/screens/user-profile/components/MissionEnrollmentSheet.tsx`, the programs
README). This phase has no migration. Any migration of this round comes after the programs
groundwork migration and takes the next free number on the day.

## What a person can do after it

- An admin opens a mission's **Cases** settings and marks a **Surgical lead**, where planners and
  the anesthesia lead are marked. Only a member of that mission can be marked.
- Wherever the web shows a mission's people, a lead carries a small label after the name:
  **Anesthesia lead** or **Surgical lead**.

## The words, in one file

`packages/shared/src/my-cases/missionRoleLabels.ts` (new): for each marker a label, a plural and
a one-line description. Every screen reads it; none spells a label itself.

- Working pair for the build: **Anesthesia lead** (the word the app and the docs use today) and
  **Surgical lead** (the word the availability plan already uses).
- Not "Lead surgeon": the app already says "lead surgeon" and "Surgeon (Lead)" for the lead of
  one patient's care team (`ROLE_LABELS` in `packages/shared/src/care-team/constants.ts`). Two
  meanings for one pair of words on the same screens would be read wrong.
- Never "user type" or "account type" for a lead, in the app or in the docs. A lead is a mark an
  admin puts on a person for one mission.
- `apps/web/lib/missionRoleLabels.guard.test.ts` (new) fails when a file under the web or phone
  source folders spells either label outside the labels file. The docs pages that carry the
  words are listed in the test with a count each, so a rename shows every place.
- Kyle sees the words on the page at this phase's review stop. One board question about them goes
  out then, with screenshots, not before.

## The surgical lead marker

- A third value, `surgical_lead`, in `MISSION_ROLES` (`packages/shared/src/my-cases/api.ts`). The
  stored column takes it as it is: no migration.
- `validateRoleInput` in `apps/web/lib/my-cases/settings.ts` accepts it, and refuses it for a
  person who is not a member of that mission (`isMissionMember`). Planners and anesthesia leads
  keep today's rule.
- One more block in
  `apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx`, beside the
  two that exist; "Copy settings from" names surgical leads in its preview with the other two.
- **It gives no right in this round.** `actorOf` gets no flag for it and no rule reads it. The
  availability plan is not being built now. It will read the marker later and let it enter time
  off for the mission's surgical members (its AV7 and AV8); that plan owns the right and its
  test.
- A mission with no surgical lead is ordinary (Kyle, AV7: "it can be optional maybe"). No
  screen asks for one.
- The guard test: the marker's name appears in no file that decides a right, and an account
  holding only that marker gets the same answers as before on every My cases and anesthesia
  route (a table of routes and answers, before and after).
- A phone build from before Phase 15 ignores the new value: it compares markers by name.

## Where the labels show

| Place | File | Whose |
| --- | --- | --- |
| The mission's Cases settings, where markers are set | `apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx` | My cases (agreed) |
| The mission sheet's Team Members | `apps/web/components/user-profile/MissionInfoSheet.tsx` | The profile's; one line |
| The Theatre list's people rail | `apps/web/components/my-cases/Faces.tsx` through `apps/web/components/my-cases/usePeopleRail.ts` | My cases (agreed; one optional field on a rail person) |
| The Anesthesia settings page's team | Phase 6 | Ours |
| "Who is charting" on the Theatre list's facts line | Phase 3 | Ours |
| The request: who was told, who took it | Phase 9 | Ours |
| "Who took over" picker after a case | Phases 7 and 8 | Ours |
| The lists' History ("as anesthesia lead") | Phase 6C | Ours |
| The drugs sheet ("kept by") | The drugs plan | Ours |

## Demo seed

A surgical lead on the Amman mission (the seeded surgeon who leads the sample patient's care
team) and, if Phase 6 has not landed yet, nothing else. A new `SEED_VERSION`. Markers are rows of
a mission-keyed table: each visitor's copy gets its own, and the reset puts the seed back.

## Review stop: what to look at on the demo

- Enter with admin rights → Admin dashboard → Missions → Amman → **Cases** → the three blocks.
- Theatre list → the people rail → the labels after two names.
- Profile → the mission → **Team Members**.
- The lead sends the three screenshots with the one wording question. **14B** takes the answer;
  a rename is one edit in the labels file.

## Docs that travel with it

`apps/docs/content/docs/admin/missions.mdx`, `apps/docs/content/docs/developers/access-control.mdx`
(the third marker, and that it opens nothing).

`CHANGELOG.md`, Added: `[admins] [web] A mission can have a surgical lead, shown beside the
anesthesia lead wherever the mission's people are listed.`

## Done when

The guard tests pass, the three places show the labels in a browser, and marking someone who is
not on the mission is refused.

## Added on the night of 28 Dec 2026

Built on `feat/mission-leads-visible`. The work order's D30 and D31, as built:

- **The web rule names the markers that plan.** `canReadMission` in
  `apps/web/lib/my-cases/scope.ts` counts a marker only when it is on one shared list,
  `PLANNING_MISSION_ROLES` in `packages/shared/src/my-cases/api.ts` (planner and anesthesia
  lead). `surgical_lead` is in `MISSION_ROLES` and not on that list.
- A guard test, `apps/web/lib/my-cases/markerRows.guard.test.ts`, lists every file of the web app
  and the shared package that reads marker rows, with what it does with them.
- **This phase goes to `main` only after Phase 5 is live on the sync service**, and alone. The
  sync rules' own filter is Phase 5's; until it is live, a label marker would still count there.
- The demo's seed gets an anesthesia clinician as the seeded anesthesia lead, so the label does
  not sit beside the word "Surgeon".
