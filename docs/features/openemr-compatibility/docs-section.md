# The OpenEMR section of the docs app

Kyle asked for a section in the docs app (`apps/docs`, docs.firstline.care) about OpenEMR
compatibility, including what is being built. This file says which pages exist, who they are
for, and which phase writes each one. Docs packages in the phase files point here.

Read `apps/docs/CLAUDE.md` first. Its rules apply, with one agreed exception (below).

## Shape

A new sidebar section, **Working with OpenEMR**, between "Admin dashboard" and "IT and
self-hosting": folder `apps/docs/content/docs/openemr/`, added to the root `meta.json` as
`"---Working with OpenEMR---"`, `"...openemr"`.

| Page | File | Written in | For | What it says |
|---|---|---|---|---|
| OpenEMR compatibility | `openemr/index.mdx` | Phase 0, updated every phase | Leadership, anyone evaluating | What "compatible" means in three bullets; the status table; plain limits; where to go next |
| What moves and what doesn't | `openemr/what-moves.mdx` | Phase 2 | Leadership, admins | One table: record type, in a file export, imported, sent to OpenEMR, and why not when it isn't |
| Export charts as FHIR | `openemr/export.mdx` | Phase 2 | Clinicians, admins | Export one chart; export all; what the file holds; treat it as patient data |
| Import patients | `openemr/import.mdx` | Phase 2 (file), Phase 3 (pull) | Admins | Preview, duplicates, report, undo; People from OpenEMR; what is skipped |
| Connect an OpenEMR server | `openemr/connect.mdx` | Phase 3 | IT | What to turn on in OpenEMR, the key, the sign-in, version needed, private networks |
| Send patients to OpenEMR | `openemr/send.mdx` | Phase 3, extended in Phase 6 | Admins | Readiness list, what goes, what doesn't, reading the results; later: automatic sending |
| FHIR API | `openemr/api.mdx` | Phase 7 | Developers | Registering a client, getting a token, what can be read |
| Command line | `openemr/command-line.mdx` | Phase 8 | IT, admins | Making a key, `firstline login`, the commands, `--json` and exit codes, cron examples, the OpenEMR recipe |

## The status table (the agreed exception)

`apps/docs/CLAUDE.md` says pages describe what exists now and future work lives on the roadmap.
Kyle wants this section to show what is being built, so `openemr/index.mdx` carries one status
table and nothing else on the site repeats it:

| What you can do | Status |
|---|---|
| Keep problems, allergies and medicines as lists on the chart | Being built |
| Search ICD-10 codes on a new install | Being built |
| Download a chart, or all charts, as FHIR | Being built |
| Import patients from an OpenEMR export | Being built |
| Connect an OpenEMR server and pull its patients | Planned |
| Send chosen patients to OpenEMR, with their notes as documents | Planned |
| Visits, vitals, labs and prescriptions in all of the above | Planned |
| The same lists on the iPhone app | Planned |
| Send changes to OpenEMR automatically | Planned |
| Read Firstline data from another system (FHIR API) | Planned |

Rules for it:

- Statuses are **Available**, **Being built**, **Planned**. No dates, no version numbers.
- The lead flips rows in the phase check, in the same commit as the feature. A row becomes
  **Available** only when the phase's "Done when" held in a real run.
- The roadmap page gets one row that links here instead of a copy of the table.
- Detail pages are still written only in the phase that ships the feature.

## Voice and accuracy

- Short, plain, humble. Screenshot-first, bullets over paragraphs. About 450 words of prose per
  page outside shots and code; the IT and API pages may reach 600.
- Never: "certified", "compliant", "seamless", "fully compatible", "interoperability platform",
  "integration". Say what was tested: "tested against OpenEMR 8.6.0" with the date.
- State limits where a reader would trip on them: OpenEMR 8.5 or newer for sending; notes
  arrive as documents, not as typed OpenEMR notes; an edited note arrives as a second document;
  family history is not sent; nothing is deleted in OpenEMR; staff accounts don't move.
- One home per fact. Where data goes lives on `leadership/data-and-privacy`; link to it. What
  moves lives on `what-moves`; other pages link to it.
- Every claim about what moves must match `apps/web/lib/fhir/support.ts`. Put
  `<Source path="apps/web/lib/fhir/support.ts" />` on `what-moves` so the code-reference check
  flags the page when that file changes.
- Leadership, clinician and admin pages carry no code. `connect` and `api` may.
- Screenshots use `<Shot>` placeholders first. Page codes for shot ids: `oemr` (index),
  `oemrmoves`, `fhirexport`, `fhirimport`, `oemrconnect`, `oemrsend`, `fhirapi`. Capture from the
  local demo and the test OpenEMR only. OpenEMR's own screens are shot from the test server with
  made-up patients.
- Don't describe an unfixed weakness. Don't publish server names or addresses.

## By phase

### Phase 0

- [ ] `openemr/index.mdx` with the status table above and a "What this is not" list (not the
  same database; not billing; not certified).
- [ ] `openemr/meta.json`. Root `meta.json` entry (lead).
- [ ] `about/roadmap.mdx` (lead): one row under "Clinical" linking to the section; reword the
  ICD-10 and CPT row so it promises ICD-10 only, not bundled CPT (F18). Keep "Check prescriptions
  against the patient's allergies" as is; lists make it possible, they don't deliver it.

### Phase 1

- [ ] `clinicians/patient-chart.mdx`: the five list sections, the "from old record" label, the
  record number. New shots.
- [ ] Re-grep the docs for the old free-text wording and fix each page. When this was written:
  `clinicians/prescriptions.mdx`, `clinicians/exporting.mdx`,
  `leadership/how-patients-reach-you.mdx`, `leadership/status-and-limits.mdx`,
  `about/roadmap.mdx`, `about/changes-since-2025.mdx`, `patients/for-patients.mdx`.
- [ ] `clinicians/mobile-app/lists-and-adding-patients.mdx`: one line that the phone shows history as text and can add but
  not remove items until the app update (remove the line in Phase 5).
- [ ] `admin/clinical.mdx` or the notes page: one line that ICD-10 search works without loading a
  list, naming the edition. Remove the ICD-10 half of the roadmap row.
- [ ] Flip the first two status rows.

### Phase 2

- [ ] `what-moves.mdx`, `export.mdx`, `import.mdx`.
- [ ] `clinicians/exporting.mdx`: the FHIR option, linking to `openemr/export`.
- [ ] `admin/`: a short `data-exchange.mdx` page in the admin track that says what the section is
  for and links to the OpenEMR pages; add it to `admin/meta.json` (lead).
- [ ] `self-hosting/backups.mdx`: the new tables are in backups; uploaded import files are not.
- [ ] Home page (`index.mdx`): consider one line under the Leadership card pointing here. Ask
  the lead; the home page is short on purpose.
- [ ] Flip status rows.

### Phase 3

- [ ] `connect.mdx`, `send.mdx`; the pull part of `import.mdx`.
- [ ] `leadership/data-and-privacy.mdx`: the new "What leaves your server" row, **after** Kyle
  approves the wording drafted in `questions.md`.
- [ ] `self-hosting/security-checklist.mdx`: who can connect a server; disconnecting.
- [ ] `leadership/status-and-limits.mdx`: one line on what was tested.
- [ ] Flip status rows.

### Phases 4 to 7

- Phase 4: extend `what-moves`, `export`, `import`, `send`; `clinicians/patient-chart` gets
  Vitals and Labs; `clinicians/prescriptions` if the form changes.
- Phase 5: `clinicians/mobile-app/lists-and-adding-patients.mdx`; remove the Phase 1 stopgap line.
- Phase 6: the automatic part of `send.mdx`; `data-and-privacy` wording if "when" changes.
- Phase 7: `api.mdx`; a card or link from `about/how-it-works`.
- Phase 8: `command-line.mdx` (shots `fhircli-*`); a "From the command line" section in the IT
  admin guide; lines in `admin/data-exchange`, `self-hosting/security-checklist` and
  `self-hosting/backups` (`phases/phase-8-cli.md` → P8-G).

## Changes to agent guides

`CLAUDE.md` files are single-writer and may need Kyle's approval. Another worktree has an
uncommitted edit to `apps/docs/CLAUDE.md`. So the lead proposes these, exactly, and applies them
only when that is clear:

1. `apps/docs/CLAUDE.md` → Audience tracks: add "Working with OpenEMR" to the list, and one
   sentence: "`openemr/index.mdx` carries a status table (Available / Being built / Planned) by
   agreement; detail pages are still written only when a feature ships."
2. Root `CLAUDE.md` → Area Guides: a row for a new `apps/web/lib/fhir/CLAUDE.md` (written in
   Phase 2: mappers are pure, `support.ts` is the single list of what moves, jobs run in steps,
   never log error text from another server).
3. `AGENTS.md` → Conventions: one bullet pointing to `docs/features/openemr-compatibility/`.

If an edit is blocked, write it in `questions.md` and carry on.

## Not the docs app

The product site (`apps/site`) says nothing about OpenEMR until Phase 3 is **Available**, and
then only if Kyle wants it. A few words at most.

## Checks for every docs package

```
node apps/docs/scripts/code-refs.mjs
pnpm --filter docs shots
pnpm --filter docs build
```

Then serve `apps/docs/out/` and check each new or changed page in light and dark themes, and
check that every internal link in the built pages resolves (the build doesn't fail on a dead
internal link). Internal links end with a slash.
