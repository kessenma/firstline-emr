# Phase 11: shared docs pages, screenshots, checks

Branch `pp-p11-docs` off `patient-portal` after Phases 2-10 are merged. Runs alone (it owns the
single-writer docs pages). Docs only. Phase 12 may add its line later.

Every other package already wrote its own pages (`docs.md` → Page ownership). This one does what
no single package can: the shared pages, the screenshot pass, and the checks over the whole site.

Read: `docs.md` (all), `apps/docs/CLAUDE.md`, the Hermes skill `product-docs-site` ("Multi-audience
docs", "Feature docs", Pitfalls, and `references/copy-first-shots.md` → "Capture pass"), README →
Privacy wording rules; every "Needs from lead" docs note the earlier packages left in `log.md`.

## Owns

The single-writer docs files in `docs.md` → Page ownership, and the images under
`apps/docs/public/screens/` for the portal's shot ids.

## Checklist

- [ ] Shared pages, exactly the inventory rows marked package 11 in `docs.md`:
  `apps/docs/content/docs/leadership/data-and-privacy.mdx` (the one home for privacy facts),
  `apps/docs/content/docs/leadership/status-and-limits.mdx`,
  `apps/docs/content/docs/leadership/how-patients-reach-you.mdx`,
  `apps/docs/content/docs/about/roadmap.mdx` (unbuilt parts, no dates),
  `apps/docs/content/docs/admin/index.mdx`, `apps/docs/content/docs/index.mdx`,
  `apps/docs/content/docs/about/how-it-works.mdx`, `apps/docs/content/docs/about/changes-since-2025.mdx`,
  `apps/docs/content/docs/openemr/what-moves.mdx`, and the link-only rows.
- [ ] Sidebars: every portal page listed in its `meta.json`.
- [ ] Capture pass (local demo from Phase 10's seed, never a live server): fill every portal
  `<Shot>` slot; 1600 px JPEG; phone-width frames for patient pages; staff names and e-mails
  blurred; no Next dev badge. Before saving, diff the on-screen strings of `patient-portal`
  against the worktree you captured from (skill Pitfalls) so no shot shows old wording.
  `where="telegram"` shots need the real test bot: the lead takes them on the test install or
  they stay owed (listed in `testing.md`).
- [ ] Consistency: one home per fact (no "end-to-end", "encrypt" or "Telegram can read" outside
  `data-and-privacy` except one-sentence links); no Beta marks (D28); word
  counts against the targets; no page claims more than the code does (read each claim against
  the merged code once).
- [ ] Built-site link check: after `pnpm --filter docs build`, every internal `href="/…"` in
  `apps/docs/out/**/index.html` resolves to an `index.html`, and each `#anchor` to an `id`.
- [ ] In-app links test (`apps/web/lib/portal/docsLinks.test.ts`) passes on the merged branch.
- [ ] Preview for Kyle (R2-Q13 default): the lead publishes a private preview of the branch's docs
  and sends him the list of pages to read first.

## Done when

- `node apps/docs/scripts/code-refs.mjs`, `pnpm --filter docs shots`, `pnpm --filter docs build`
  pass; the link check reports no dead link; only Telegram shots are owed.
- `docs.md`'s inventory has no "must change" row left undone (tick them in the table's commit).

## Checks

Docs rows of `agents.md` → Checks, the in-app links test, commitlint; a browser look of each
portal page (light, dark) in the built site.
