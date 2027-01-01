# Phase 0: groundwork, nothing to see

Branch `feat/anes2-groundwork` off `origin/main`, once My cases is on `main`. Web/server worktree.
Read the work order's Findings F1, F5, F24 and Decisions D6, D10, D11, D13 first.

**Status:** built on `feat/anes2-groundwork` and checked by the lead, 28 Dec 2026 (3880e769). It
was started on `main` at d8128f7a and goes to `main` with Phase 1.
**Pushes alone:** no. **Phone build:** no.
**Migration, sync rule, access:** none.

## What it does

Nothing a person can see. It makes every later phase small.

1. `packages/shared/src/anesthesia/caseShape.ts` (new): one place that answers a case's staffing
   mode and monitors when the list planned the case and both are still null. Today the web reader
   (`packages/shared/src/anesthesia/webRecord.ts`) and the phone's row reader
   (`apps/mobile/src/utils/anesthesia/rows.ts`) each do it their own way (F24). Move the shared and
   web readers onto it here; the phone's reader moves in Phase 2. Keep today's answers exactly.
   - Where the two ways are today (re-read on `main` at d8128f7a, 28 Dec 2026): in `webRecord.ts`,
     `missingOfCase` fills in "provider" and no monitor in use, and `monitorLines` reads a missing
     monitors object as nothing in use; in the phone's `rows.ts`, the case reader falls back to
     "provider" and `monitorsFromJson` builds the monitors. A search found no default of its own
     under `apps/web`, so the list of call sites moved will be short.
2. `packages/shared/src/anesthesia/facts.ts` (new, pure, no React, no database):
   - key facts from a patient's assessments: the newest one that is not struck
     (`newestAssessment`), its ASA class as text (`asaClassText`), each airway finding that is not
     "normal" or "nothing to note" in the form's own label, the history items answered yes;
   - "given in theatre" from cases and their doses: one line per dose that is not struck, with the
     case's day;
   - list facts from one record: time since the start, who is charting, the count of Missing lines
     (`missingOfCase`), the ASA class when 4 or higher, the last round as text (`lastReadingLine`)
     with its time. "The start" here is the record's own clock: the "Anesthesia start" step, as
     the case header's "since start" uses, and nothing when that step is not charted. The case
     also has a `started_at` now (My cases' second round sets it when a case begins to run). That
     is a second clock; this module does not read it, the list phases do;
   - the text block "Fill from the case" writes.
   Nothing in it compares a value with a limit or a range. Export it from the folder's index.
3. `packages/shared/src/anesthesia/facts.test.ts` and `packages/shared/src/anesthesia/caseShape.test.ts`.

## The proof that nothing changed

- `apps/web/scripts/anesthesia-facts-snapshot.ts` (new): on a seeded database it writes, for every
  case, the view model the screen and the printed page are drawn from (`caseView`) and the answer of
  each read route of the record. Run it on `main` before the branch and on the branch: the two files
  are byte for byte equal.
- A test builds a case with staffing mode and monitors null and runs it through every reader the
  branch touched: the Missing list, the case view, the printed page's model, the export.
- Break `caseShape.ts` on purpose three ways (always "provider", always empty monitors, throw) and
  show which suites fail.
- A list in the report of every call site moved, grouped by what it decides.

## Tests and checks

Baseline first, then after: `check-types` and `test` in `apps/web`, `test` in `packages/shared`.
The record's database tests (`apps/web/lib/anesthesia/anesthesia.db.test.ts`) on a scratch database.

## Docs

None. Nothing a person sees changes. No `CHANGELOG.md` line.

## Done when

The snapshot files are equal, the new tests pass, the three breaks are caught, and the branch's
diff touches no screen, route, table or sync rule.

## What the build found (28 Dec 2026)

Checked against `origin/feat/anes2-groundwork` before writing. The work order's F24 and F32 say
the same.

- Two more readers named the staffing than F24 had listed: `caseListLine` and `caseHeader`. All
  four shared readers go through `caseShape.ts` now.
- A guard test, `apps/web/lib/anesthesia/caseShape.guard.test.ts`, covers the shared and web
  folders. The phone's folders are not in its roots yet. Phase 2 moves the phone's reader, adds
  those folders, and only then drops the null branch `staffingLabel` still has in
  `packages/shared/src/anesthesia/catalog.ts`.
- "Time since the start" in the facts module is the charted "Anesthesia start" step. It is not
  the case's `started_at`, and the two can differ.
- The words in `facts.ts` (the airway phrases, the lines of the note) are a draft for a
  clinician. They are questions 34 to 36 in
  [the questions for an anesthetist](../../research/04-questions-for-an-anesthetist.md).
