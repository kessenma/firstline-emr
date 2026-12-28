# Phase DR1: used and asked for, read-only, for admins

Branch `feat/drugs-used` off `origin/main`. Web/server lane. Read D3, D4 and F1, F3, F10 of
[the plan](../README.md).

**Starts:** now. **Pushes alone:** no. **Phone build:** no.
**Migration, sync rule:** none. **Access:** one read route for admins only. The anesthesia lead
gets the page later, with the right the work order's Phase 5B adds.

## What a person can do after it

An admin opens a mission's row in the admin dashboard, picks **Drugs**, and reads per drug: what
the mission's anesthesia records say was used, and how many requests for unavailable medicines
name it.

## Files

- The count: `usedOnMission(missionId, range)`. If `apps/web/lib/missionStats/` exists on `main`
  that day, the function goes there and that plan's lead is told. If not, it goes in
  `apps/web/lib/anesthesia/missionUse.ts` (new).
  - Doses of the mission's cases that are not struck, grouped by drug key (else the name as
    typed) and unit: the sum and the number of cases. Nothing converted, nothing added across
    units. No patient, no case id and no author in the answer.
- "Asked for": `apps/web/lib/anesthesia/missionAskedFor.ts` (new): the medicines named in
  `med_orders` of patients on this mission, grouped by the name as typed (trimmed, compared
  without regard to capitals), with the number of requests.
- `apps/web/app/api/anesthesia/mission-drugs/route.ts` (new): `GET ?missionId=`, admins, with the
  Beta feature on. Its rule in `apps/web/lib/demo/policy.ts` (a read, in the visitor's space).
- `apps/web/components/anesthesia-drugs/MissionDrugsView.tsx` (new, our folder), opened from a
  **Drugs** button beside **Cases** in
  `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx`.
- The Beta badge and the Beta note on the page. A sentence under the title: "Read from the
  records and the requests. Nothing here is a count of what is in the store room."

## Tests

A database test on a seeded mission: a struck dose is out; two units of one drug are two lines; a
dose typed without the list is counted under its name; another mission's doses are out; a caller
who is not an admin is refused; the feature off answers as the record's routes do.

## Demo seed

None needed: the sample case's one dose and the seed's medication orders already show a line
each. If the seed's orders belong to patients of no mission, the phase gives one of them a
mission and raises `SEED_VERSION`.

## Review stop: what to look at on the demo

- Enter the demo with admin rights.
- Admin dashboard → Missions → the Amman mission → **Drugs**.
- Look at: the one "used" line (ketamine, from the sample case), the "asked for" lines, the
  sentence under the title, light and dark.
- Notes go into DR2 (this page becomes the sheet there), so there is no DR1B.

## Docs that travel with it

New `apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx` (short: what the page
reads, what it is not).

`CHANGELOG.md`, Added: `[admins] [web] A mission's Drugs page shows what the anesthesia records
say was used and what was asked for (beta).`

## Done when

The numbers on the page match a hand count of the seeded records, and a non-admin gets nothing.
