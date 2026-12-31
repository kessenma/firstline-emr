# Organisation modules: work order

Companion to [the plan](README.md). Each package below is one worker run: code, tests, one browser
or simulator look, docs in the same merge. Branch names are suggestions; every branch starts from
`main` (0A, 0B and 6A from `main` after 0-contract is merged). Updated 30 Dec 2026 with Kyle's
ORG11 to ORG20 answers.

## Packages

| Package | Phase | Worktree | Size | Pushes alone? | Can start |
| --- | --- | --- | --- | --- | --- |
| 0-contract | 0 | web/server | small (shared list, profile type, tests) | Yes, first: 0A and 0B import it | Now |
| 0A | 0 | web/server | large (entry points, two gates, guard test, screenshots) | No | After 0-contract |
| 0B | 0 | phone | medium (entry points, guard test, simulator screenshots) | No | After 0-contract |
| 6A | 6 | docs | small (frontmatter field, badge, 13 pages) | No | After 0-contract (needs the module names) |
| 1 | 1 | web/server (+ phone admin section) | medium | **Yes**: a migration and a new admin route (demo policy) | After 0A |
| 2 | 2 | web/server | medium (includes the `pharmacyMode()` switch point, ORG14) | No | After 1 |
| 3 | 3 | web/server | medium | **Yes**: a migration that adds enum values | After 0A (ORG13 answered: no longer waits) |
| 4 | 4 | web/server | medium | **Yes**: a migration that adds built-in specialty rows | After 3, once the specialties thread answers on T2/T3; names from the picked source, cited and credited, no Beta mark (ORG20) |
| 5 | 5 | phone | large; ends in the 1.0 App Store build | No (the build is the release) | After 2, 3, 4 (inside M1, ORG11) |
| 6B | 6 | docs | medium (shared pages, screenshots, link check) | No | After 5 |
| 4B | 4B | web/server | medium, no migration | No | Right after M1 (ORG19) |
| 7A / 7B | 7 | web/server, then phone | medium each | 7A **yes** (migration) | After M1 (ORG18 answered) |
| 8 | 8 | web/server + phone | small | No | Waits for Kyle's demo redesign |
| 9 | 9 | web/server | medium | Yes (a setting column) | Waits for Kyle's talk with Gxza (ORG14) |

Dropped since the first version: the minimum-phone-build step and the "what released phone builds
see" table. Phone and server ship together as 1.0 (ORG16).

## First wave

Start in this order: 0-contract alone, then 0A, 0B and 6A side by side.

**0-contract, `feat/org-modules-contract`**
1. Add `packages/shared/src/modules/index.ts` (new): `MODULES` with `surgery` (default on) and
   `anesthesia_record` (Beta, requires surgery), `modulesOn()`, `isModuleOn()`, presets, wording.
2. Add `modules?: string[]` to `PublicOrgProfile` in `packages/shared/src/org/types.ts`.
3. A missing `modules` means the defaults (today's app); anesthesia is on only with surgery and its
   Beta key. Tests for each case. No channel or Telegram key: channels are not modules (D17).
4. No caller yet. `pnpm --filter @firstline/shared test`.
5. Push; tell the lead the commit so 0A, 0B and 6A can branch from `main` after it merges.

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
5. `pnpm --filter mobile test` and `check-types`; no store build (Phase 5 makes 1.0).

**6A, `docs/org-modules-tags`**
1. `modules:` frontmatter read by the docs page; badge `apps/docs/components/module-tag.tsx` (new),
   names copied into `apps/docs/lib/modules.ts` (new) with a test against the shared list;
   greyscale like the Beta badge.
2. Tag the 4 surgical pages and the 9 anesthesia pages (list in the plan's appendix).
3. Badge links to `/admin/beta-features/` until Phase 1 adds `/admin/modules/`; leave a note for
   Phase 1 to change the link.
4. Touch only frontmatter on the anesthesia pages (`feat/anes2-phone-drips` edits their bodies).
5. `node apps/docs/scripts/code-refs.mjs` and the docs build; two screenshots.

## Second wave (after 0A merges)

- **1** (`feat/org-modules-switches`, pushes alone) and **3** (`feat/org-modules-statuses`, pushes
  alone) can be built side by side but merge one at a time (each has a migration).
- **2** follows 1. **4** follows 3 and the specialties thread's answer. **5** follows 2, 3 and 4,
  ends in the 1.0 build, and closes M1 with 6B.

## Side by side

| Pair | Can run together? | Why |
| --- | --- | --- |
| 0A (web/server) and 0B (phone) | Yes | No shared file once 0-contract is on `main` |
| 0A and 6A, 0B and 6A | Yes | 6A touches only `apps/docs` |
| 1 and 0B | Yes, for 1's web and server part | 1's phone admin section starts after 0B merges (both touch phone admin files) |
| 1 and 3 | Build yes, merge one at a time | Both add a migration |
| 2 and 3 | Yes, with care | 2 owns nav, pages, gates, `NotificationService.ts`, sweep, pharmacy routes; 3 owns enums, dashboard status files, patient routes |
| 3 and 4 | No | Both edit `TakeCaseCell.tsx` and the specialty cell; 4 after 3 |
| 4 and 4B | No | 4B grows Phase 4's card |
| 5 and any web package | Yes | Phone worktree only; it reads the server contract from `main` |
| Migrations (1, 3, 4, 7A) | One at a time | Generated numbers collide otherwise; each pushes alone |

On the 24 GB Mac: at most one web dev server and one simulator at once; 0A's browser look and 0B's
simulator look go one after the other.

## Questions that block the first wave

None. The only open question, ORG21 ("Women's health" or "Obstetrics and gynecology" as the
built-in name), affects one row of Phase 4's migration; Phase 4 builds on the default. One check for the lead before dispatch: item `mc-p2` (thread
9206) still says "working" at step 1 although `feat/my-cases-p2`, `-p2b` and `-p2c` are on `main`.
Ask that lead whether a phone My cases package is still running before 0B starts.

## Decided by the plan, say if you disagree

- Module switches live in a new table `org_modules`, not in `org_feature_flags` (D2).
- The anesthesia record keeps its Beta switch where it is and needs surgery on (D1).
- Clients learn modules from `modules` in the organisation profile; no minimum-build rule and no
  old-build work (D2, ORG16); the server still refuses writes for a module that is off (D10).
- Work style stays and the preset writes it; modules never read it (D3).
- Telehealth statuses are four new values in the same status column; the server turns a surgical
  default into `New` because the database default is surgical (D5).
- New built-in specialty keys carry their field (`medicine_pediatrics`) because `pediatrics` is
  taken (D7).
- Patient channels are not modules; new code and words never name Telegram where a channel label or
  a neutral word works (D17).
- Organisations' own specialties: adding, retiring and switching off come here as Phase 4B, right
  after M1, with no migration; renaming waits for the specialties cutover in that plan's T6 (ORG19).
- Built-in specialty names come from the UK's statutory list of recognised specialties
  (SI 2010/473, Open Government Licence), cited in the commit and credited on the docs' Sources and
  credits page; the specialties plan's clinician rule is rewritten in Phase 4's own small commit
  (ORG20). Organisation-made names need no source.
- The pharmacist switch point (`pharmacyMode()`) lands in Phase 2 with no setting (D15, ORG14).
- Sync rules don't change (D11); notices carry their module (D12); docs get a `modules:` field and
  a badge on 13 pages (D13); the demo server keeps everything on (D14); Medevac is not a module
  (D16); one setup checklist step, which also answers programs PRG8 (D18).
