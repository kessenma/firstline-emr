# Phase 4: Theatre list facts on the phone (the twin of Phase 3)

Branch `feat/anes2-list-facts-phone` off `origin/main`, after 3B. Phone lane. Read D13 and Phase
3's file as it stands after honing.

**Starts:** after 3B. **Pushes alone:** no. **Phone build:** yes, JS only.
**Migration, sync rule, access:** none.

## What a person can do after it

The phone's Theatre list and My cases show the same line as the web on running and recovering
cases. Offline, it shows for the cases whose record the phone holds.

## Files

- `apps/mobile/src/components/anesthesia-list/AnesthesiaFacts.tsx` (new, our folder), passed as
  `children` of `CaseCard` (`apps/mobile/src/components/my-cases/parts.tsx` is not edited) from
  `apps/mobile/src/screens/my-cases/TheatreListScreen.tsx` and
  `apps/mobile/src/screens/my-cases/MyCasesScreen.tsx`: one line each, named to the My cases lead
  first.
- A hook in `apps/mobile/src/hooks/useAnesthesiaCase.ts` or beside it: facts worked out locally
  with `packages/shared/src/anesthesia/facts.ts` for records the phone holds; for the rest, the
  route of Phase 3 when there is a connection, kept for the time the screen is open.
- The phone holds a record when it holds the chart (clinicians) or everything (triage, admins):
  no new query against another person's chart, and no new sync.

## Tests

Jest: a held record gives the same line as the shared function; a case without a record and
without a connection shows no line and no error; the Beta feature off shows nothing; the list's own
tests (`apps/mobile/src/utils/__tests__/myCasesList.test.ts`) pass unchanged.

## Looked at on a simulator

Against a local stack with its own sync service: a running case charted on a second simulator
appears with its line after sync; airplane mode keeps the line for held records; a small phone with
large text wraps the line and keeps the age visible.

## Review

Screenshots and a short recording to Kyle. The build goes to his phone with its group (Kyle,
Q73; the work order's D29).

## Docs that travel with it

`apps/docs/content/docs/clinicians/mobile-app/index.mdx`, one phone shot on
`apps/docs/content/docs/clinicians/my-cases.mdx`.

`CHANGELOG.md`, Added: `[staff] [phone] The Theatre list shows anesthesia facts on running cases (beta).`

## Done when

Two simulators show the line moving from one phone's charting to the other's list, and it is absent
for a clinician who does not hold the chart and has no connection.
