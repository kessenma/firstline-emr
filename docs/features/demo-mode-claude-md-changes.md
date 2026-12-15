# Demo: text waiting to go into the CLAUDE.md files

The two notes below belong in agent-instruction files. Writing to those files needs a person's
approval, and nobody was there to give it when Phase 1 was built (15 Dec 2026), so the text is
kept here. Paste each block where it says, then delete this file.

## 1. Root `CLAUDE.md`

A new section, placed before "## Notifications System".

```markdown
## Demo server

One public server runs as a demo with made-up patients (`docs/features/demo-mode-plan.md`; what clients rely on is in `demo-mode-contract.md`). Every other server is untouched by this code as long as these hold:

- A server is a demo only with `DEMO_MODE=true` **and** the `demo_state` row. Ask `await isDemo()` (`apps/web/lib/demo/config.ts`), nothing else: no hostname checks, no `NODE_ENV` checks. Clients read `demo` in `/api/org/profile` (`useDemo()` on web).
- What a demo refuses is one table, `apps/web/lib/demo/policy.ts`, enforced in `apps/web/proxy.ts`. A new route under `/api/admin`, or any route that stores a file, needs a rule there (`policy.test.ts` fails otherwise). Unlisted admin routes are blocked.
- An admin section whose routes are blocked is listed in `apps/web/lib/demo/adminSections.ts`, so the dashboard shows a note instead of mounting it.
- A new table goes into `WIPE_TABLES` or `KEEP_TABLES` in `apps/web/lib/demo/resetPlan.ts` (`resetPlan.test.ts` fails otherwise). Seed data lives in `lib/demo/seed.ts`: ids from `id("<table>", "<key>")`, bump `SEED_VERSION`.
- A lookup that uses POST and runs while someone only looks around goes into `POSTS_THAT_ONLY_READ` (same file), or every visit counts as a change and forces a reset.
- Email, Telegram, push and file storage each refuse or stay silent on a demo inside their sender. Send through them, never around them.
```

## 2. `apps/web/components/adminDashboard/CLAUDE.md`

A sixth step under "## Adding a New Section".

```markdown
6. Demo server: give every new `/api/admin` route a rule in `lib/demo/policy.ts` (unlisted routes are blocked there, and `policy.test.ts` fails). If the whole section is blocked, add it to `lib/demo/adminSections.ts` with a line on what it does: the dashboard then shows "Not available in the demo" instead of mounting it. See "Demo server" in the root `CLAUDE.md`
```
