# Organisation modules: work order

Companion to [the plan](README.md). Each package below is one worker run: code, tests, one browser
or simulator look, docs in the same merge. Branch names are suggestions; every branch starts from
`main` (0A and 0B from `main` after 0-contract is pushed).

## Packages

| Package | Phase | Worktree | Size | Pushes alone? |
| --- | --- | --- | --- | --- |
| 0-contract | 0 | web/server | small (shared list, profile type, tests) | Yes, first: both 0A and 0B import it |
| 0A | 0 | web/server | large (entry points, two gates, guard test, screenshots) | No |
| 0B | 0 | phone | medium (entry points, guard test, simulator screenshots) | No |
| 6A | 6 | docs | small (frontmatter field, badge, 13 pages) | No |
| 1 | 1 | web/server | medium | **Yes**: a migration and a new admin route (demo policy) |
| 2 | 2 | web/server | medium | No |
| 3 | 3 | web/server | medium | **Yes**: a migration that adds enum values |
| 4 | 4 | web/server | medium | **Yes**: a migration that adds built-in specialty rows |
| 5 | 5 | phone | large; ends in a store build | No (the build is the release) |
| 6B | 6 | docs | medium (shared pages, screenshots, link check) | No |
| 7A / 7B | 7 | web/server, then phone | medium each | 7A **yes** (migration) |
| 8 | 8 | web/server + phone | small | No; waits for Kyle's demo redesign |
| 9 | 9 | web/server | medium | Yes (a setting column); waits for ORG14 |

## First wave

Start in this order: 0-contract alone, then 0A, 0B and 6A side by side.

**0-contract, `feat/org-modules-contract`**
1. Add `packages/shared/src/modules/index.ts` (new): `MODULES` with `surgery` (default on) and
   `anesthesia_record` (Beta, requires surgery), `modulesOn()`, `isModuleOn()`, presets, wording.
2. Add `modules?: string[]` to `PublicOrgProfile` in `packages/shared/src/org/types.ts`.
3. Missing `modules` means the defaults (today's app); anesthesia is on only with surgery and its
   Beta key. Tests for each case, including an older server's profile.
4. No caller yet. `pnpm --filter @firstline/shared test`.
5. Push; tell the lead the commit so 0A and 0B can branch from `main` after it merges.

**0A, `feat/org-modules-seam-web`**
1. `apps/web/lib/modules.ts` (new) and `apps/web/components/modules/` (new: `useModule`,
   `ModuleGate`); `modules` in the one profile helper both `getPublicOrgProfile()` and
   `apps/web/app/layout.tsx` call.
2. Route every web entry point in the plan's appendix (Web, Web admin, Server rows marked 0)
   through the seam, the six `betaFeatures` checks included; both route gates and the sweep ask it.
   Don't edit inside `apps/web/components/my-cases/` (another thread's spike works there).
3. Guard test `apps/web/lib/modules.guard.test.ts` (new) with an allow-list (file, count, reason);
   break the helper on purpose once and show the suites fail.
4. Before/after screenshots on a seeded database (Home, dashboard, chart with cases and anesthesia,
   settings, admin missions): identical.
5. `pnpm --filter web test`, `check-types`, docs code-refs; report the moved call sites by kind.

**0B, `feat/org-modules-seam-phone`**
1. `apps/mobile/src/hooks/useModule.ts` (new) from `useOrgProfile()`; `useAnesthesiaFeature()`
   wraps it.
2. Route the phone rows of the appendix through it: Home tile, the 6 stack screens and 2 link
   entries, chart entries, dashboard clearing sheet, Settings rows, notification targets, local
   reminder. Don't edit the anesthesia panels (`feat/anes2-phone-drips` is open there).
3. Guard test `apps/mobile/src/utils/__tests__/modules.guard.test.ts` (new), with an allow-list.
4. Simulator screenshots before/after (Home, chart, dashboard, Settings), one simulator from
   `sim-pick`, no web dev server running beside it.
5. `pnpm --filter mobile test` and `check-types`; no store build (it rides the next one).

**6A, `docs/org-modules-tags`**
1. `modules:` frontmatter read by the docs page; badge `apps/docs/components/module-tag.tsx` (new),
   names in `apps/docs/lib/modules.ts` (new), greyscale like the Beta badge.
2. Tag the 4 surgical pages and the 9 anesthesia pages (list in the plan's appendix).
3. Badge links to `/admin/modules/`; until that page exists (Phase 1), link to
   `/admin/beta-features/` and leave a note for Phase 1.
4. Touch only frontmatter on the anesthesia pages (`feat/anes2-phone-drips` edits their bodies).
5. `node apps/docs/scripts/code-refs.mjs` and the docs build; two screenshots.

## Side by side

| Pair | Can run together? | Why |
| --- | --- | --- |
| 0A (web/server) and 0B (phone) | Yes | No shared file once 0-contract is on `main` |
| 0A and 6A | Yes | 6A touches only `apps/docs` |
| 0B and 6A | Yes | Same |
| 1 and 0B | Yes, for 1's web and server part | 1's phone admin section starts after 0B merges (both touch phone admin files) |
| 2 and 3 | Yes, with care | 2 owns nav, pages, gates, `NotificationService.ts`, sweep; 3 owns enums, dashboard status files, patient routes. Neither edits `DashboardView.tsx` beyond 0A's gate |
| 3 and 4 | No | Both edit `TakeCaseCell.tsx` and the specialty cell; 4 after 3 |
| 5 and any web package | Yes | Phone worktree only; it reads the server contract from `main` |
| Migrations (1, 3, 4, 7A) | One at a time | Generated numbers collide otherwise; each pushes alone |

On the 24 GB Mac: at most one web dev server and one simulator at once; 0A's browser look and 0B's
simulator look go one after the other.

## What released phone builds see

| Stage | Phones without 0B (today's builds, up to 1.0.149) | Phones with 0B | Phones with Phase 5 |
| --- | --- | --- | --- |
| Wave 1 merged | Today's app | Today's app (every server says surgery on) | — |
| Phase 1 merged, a server switched to Telehealth | Surgery screens still show; surgical saves refused with the "switched off" sentence | Surgical entry points hidden; status and specialty pickers still surgical | — |
| Phases 2 to 4 merged | Same; surgical statuses refused on telehealth patients | Same; telehealth statuses show as grey text | — |
| Phase 5 build released | Same; a telehealth server sets the minimum phone build to Phase 5's build (ORG16) | Same | The telehealth org as on the web |
| Surgical servers at every stage | Today's app | Today's app | Today's app |

## Questions that block the first wave

None of Kyle's open questions (ORG11 to ORG18) block it: wave 1 changes nothing anyone sees. Two
checks for the lead before dispatch:

1. Item `mc-p2` (thread 9206) still says "working" at step 1 although `feat/my-cases-p2`, `-p2b`
   and `-p2c` are on `main`: ask that lead whether a phone My cases package is still running before
   0B starts.
2. ORG11 (phone in the Gxza demo?) decides whether Phase 5 is inside M1. It does not change wave 1:
   0B is cheap and worth riding the next store build either way.

## Decided by the plan, say if you disagree

- Module switches live in a new table `org_modules`, not in `org_feature_flags` (D2): different
  default, restored from backups, not re-seeded like the Beta switch.
- The anesthesia record keeps its Beta switch where it is and needs surgery on (D1).
- Clients learn modules from `modules` in the organisation profile; a missing field means today's
  app (D2).
- Work style stays and the preset writes it; modules never read it (D3).
- Per-mission picks are exclusions on the mission row, after M1 (D4).
- Telehealth statuses are four new values in the same status column; the server swaps a surgical
  default for `New` (D5).
- The care-team lead keeps its stored key and reads "Lead clinician" with surgery off; "Assistant"
  is not offered (D8).
- No new column for the start screen (D9).
- "Off" refusals reuse 403 `feature_off`; reads, exports and backups stay complete (D10).
- Sync rules don't change (D11).
- Notice kinds carry their module; one check in the sender (D12).
- Docs: a `modules:` frontmatter field and a badge on 13 pages; filtering later (D13).
- The demo server keeps everything on (D14).
- Medevac is not a module; its leftover labels go (D16).
- One setup checklist step for the preset, which also answers programs PRG8 (D18).
- Mental health and orthopedics are specialty fields, not modules (D1).
