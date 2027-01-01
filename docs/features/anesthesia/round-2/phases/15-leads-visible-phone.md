# Phase 15: leads are visible on the phone

Branch `feat/mission-leads-visible-phone` off `origin/main`, after 14B. Phone lane. Read D20 and
Phase 14's file.

**Starts:** after 14B: Kyle has seen the words on the web and picked them.
**Pushes alone:** no. **Phone build:** yes, JS only. **Migration, sync rule, access:** none. The
phone already holds the markers (`mission_roles`).

## What a person can do after it

On the phone, a lead carries the same label after the name: on the Theatre list's people, on the
mission sheet's Team Members, and on the screens this round adds (the facts line, the request,
the "who took over" picker, the lead's settings screen).

## Files

- The labels come from `packages/shared/src/my-cases/missionRoleLabels.ts`; the guard test of
  Phase 14 already covers the phone's source folder.
- `apps/mobile/src/components/my-cases/Faces.tsx` and
  `apps/mobile/src/screens/user-profile/components/MissionInfoSheet.tsx`: one label each (the
  first is My cases' file: agreed with that thread first).
- A small helper that answers "which markers does this person hold on this mission" from the
  synced rows, with a test. Who is on a mission is read through
  `apps/mobile/src/utils/missionMembership.ts`, which reached `main` with the programs
  groundwork. Change neither that file nor `apps/mobile/src/hooks/useMissions.ts`.

## Looked at on a simulator

A small phone with very large text: the label wraps under the name and never pushes the name
off the row. Light and dark. Android on the emulator.

## Review

Screenshots and a short recording to Kyle. The build goes to his phone with its group, the first
(Kyle, Q73; the work order's D29).

## Docs that travel with it

`apps/docs/content/docs/clinicians/mobile-app/index.mdx` (one line).

`CHANGELOG.md`, Added: `[staff] [phone] Anesthesia and surgical leads are labelled wherever a
mission's people are listed.`

## Done when

The same two people carry the same labels on the web and on the simulator, offline too.

## Added on the night of 28 Dec 2026

A label is never a right (the work order's D30). Where the phone asks whether a person plans a
mission, it reads the shared list `PLANNING_MISSION_ROLES`, not "holds a marker".
