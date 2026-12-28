# Phase 11: docs pass and the demo seed

Branch `feat/anes2-docs` off `origin/main`, after Phases 6 to 10 are merged. Web/server worktree.
Single writer of the shared docs pages for this round. Read the work order's Docs pages and Demo
note.

**Starts:** last. **Pushes alone:** no. **Phone build:** no.
**Migration, sync rule, access:** none. The seed gets a new `SEED_VERSION`.

## Docs

- Shared pages: `apps/docs/content/docs/about/roadmap.mdx` (its planned row for "Anesthesia
  wanted" becomes the request, if Q68 was answered that way),
  `apps/docs/content/docs/leadership/roles.mdx` (the lead's page, in one paragraph),
  `apps/docs/content/docs/clinicians/anesthesia/index.mdx`,
  `apps/docs/content/docs/clinicians/anesthesia/meta.json`,
  `apps/docs/content/docs/admin/meta.json`, and link-only lines on
  `apps/docs/content/docs/clinicians/doctor.mdx` and `apps/docs/content/docs/clinicians/triage.mdx`.
- Every shot block the earlier phases wrote, taken from a local stack with the new seed; phone
  shots from the simulator. Each shot shows the Beta badge.
- Read every page of the record end to end for wording: short, plain, humble; "Draft, not yet
  checked by a clinician" beside every clinical list; nothing that says a person was checked;
  nothing that reads as advice.
- Mark in [the first plan](../../README.md): its Phase 3 line "Procedure note reads the case's
  times and technique (D14)" as carried by this round, and its Phase 5 voice line as carried by
  Phase 12.
- The docs checks and the build; every link of the changed pages in the built site.

## Demo seed

In `apps/web/lib/demo/anesthesiaSample.ts` and `apps/web/lib/demo/seed.ts`, following the rules in
the sample file's header (every dose a cited number, made-up people, no limit table picked):

- one assessment on the sample case's patient, with the airway tick answered;
- one running case on today's Amman list, with rounds, so the Theatre list shows a facts line;
- one signed short case (a line: no dose needed);
- one handoff on the sample case;
- one open request, "later";
- the clinician a visitor enters as marked anesthesia lead of the Amman mission (the marker has
  to follow the visitor's copy of that account, as `mission_roles` rows do in a demo space).
- No drip is seeded unless [../../research/01-clinical.md](../../research/01-clinical.md) cites a
  number for it.

The reset twice gives the same ids. The demo policy test that walks the route folder passes.

## Done when

The docs build with every shot present, a visitor who enters as a clinician finds each of the
things above, and a visitor who enters as the admin can read them.
