# Package C: command line

Branch `feat/my-cases-cli` off `feat/my-cases` (after S merges). Read `contract.md` and the CLI's
own rules (`apps/cli/src`, `apps/docs/content/docs/command-line/commands.mdx`, "Rules every
command follows"). The CLI talks to the server's routes with an API key, like the existing
commands; any new key scope goes in the contract first.

## Commands

- `firstline cases list --mission <id|name> [--day YYYY-MM-DD | --from --to] [--json]`: the
  published list (and the draft with `--draft`, planners only).
- `firstline cases export --mission … --out file.csv`: the same as CSV (initials and MRN by default,
  `--names` for full names).
- `firstline cases import --mission … file.csv [--apply]`: before-arrival planning from a
  spreadsheet (D17). Dry run by default: matched rows, unmatched rows, clashes. `--apply` writes
  into the mission's draft (never publishes); the planner publishes in the app. Columns documented
  on the docs page; a template with `firstline cases import --template`.
- A made-up test mission generator for development: a script under `scripts/` (not a shipped
  command) that creates a mission with made-up patients through the existing import path, in
  either shape: **before arrival** (patients cleared, cases planned across five days, a CSV for the
  import) or **on the ground** (patients arriving each day, nothing planned). It refuses to run
  against a server whose address is not local or a test install named in its arguments, and marks
  every patient "(made-up)". Its README says how to use it with the test-accounts work when that
  lands (branch `feat/test-accounts`, not on main; do not merge or copy it).

## Docs

A section in `command-line/commands.mdx` (and a page `command-line/cases.mdx` if long), with the
CSV columns and an example. Run the docs checks.

## Checks

cli `check-types` and `test` (baseline first), tests against the CLI's fake server for each command
and the import's matching, a run of the generator and of `cases import` against a local stack with
S's routes.

## Done when

`cases import` dry run and apply work against a local stack, the generator makes both mission
shapes, the docs build. Update this package's Tracking row.
