# Versions plan: proposed CLAUDE.md change (needs your OK)

Agents don't edit `CLAUDE.md` or `AGENTS.md` (plan, "Rules for agents working on this"), so the
"one line per change" rule from Phase 2 is written here for you to paste, change or drop. The same
rule is already in the docs for people: `apps/docs/content/docs/developers/contributing.mdx`
("The changelog") and the top of `CHANGELOG.md`. Delete this file once it's applied.

## Root `CLAUDE.md`: a new section after "Docs for each feature"

```md
## Changelog

A change people notice (staff, admins or IT) gets one line under `## [Unreleased]` in
[CHANGELOG.md](CHANGELOG.md), in the right group (`Added`, `Changed`, `Deprecated`, `Removed`,
`Fixed`, `Security`, or `Upgrade notes` for steps IT takes), in the same pull request:

- [staff] [phone, web] Notes keep your draft when the app closes.

One line per feature, not per change: a follow-up or fix to something still under `[Unreleased]`
edits that line instead of adding one.

Who: `staff`, `admins` or `it`. Where: `web`, `phone`, `server`. Upgrade notes have no tags. Never
type a version or a date: the release step stamps them. Write it plainly and briefly; a security
fix gets a plain line at most. Refactors, tests and docs-only changes get no line. Check with
`bun scripts/release/changelog.ts check` (CI runs it). A change that makes phones download again
(sync rules) or needs a manual step (a dropped column) also gets an upgrade note; database changes
phones read follow "add, move, then remove"
([developers/database-and-migrations](https://docs.firstline.care/developers/database-and-migrations/)).
```

The "one line per feature" paragraph comes from Die Kartei's rule; Kyle said yes to it (Q8 of
[whats-new-in-the-apps.md](whats-new-in-the-apps.md), 29 Dec 2026).

## Why here and not in `AGENTS.md`

`AGENTS.md` holds the repository's general conventions and is shorter; the changelog rule is
Firstline's own and sits best next to "Docs for each feature", which agents already read before a
change. If you'd rather have it in `AGENTS.md`, the same text works under its "Conventions".
