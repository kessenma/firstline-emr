# IT and admins as first-class users

## Goal

After the installer finishes, the people who run a Firstline server should always know three things
without opening a terminal or the docs: what is left to set up, whether the server is healthy and up
to date, and what to send when they need help.

## Why this is needed

The easy-install work (`easy-install-plan.md`) gets an admin to a running server. What comes after is
still scattered:

| Today | Where | Problem |
| --- | --- | --- |
| What to do after install | `self-hosting/next-steps.mdx`, `security-checklist.mdx` | A docs page; nothing in the app tracks it. |
| Which version is running | Nowhere in the app | Coolify sets `SOURCE_COMMIT` in the container, but nothing shows it. |
| Is there a newer version | GitHub | The admin has to compare commits by hand. |
| Something is wrong | Coolify logs, `docker ps` | No single place lists what's broken and how to fix it. |
| Asking for help | GitHub issues | No standard report, so the first replies are "which version? what does X say?". |

## Outcome we want

1. **Setup checklist** at the top of the admin dashboard: each step after install, ticked
   automatically from real state where the app can see it, with a button that opens the right section.
2. **Version and updates** in Server Setup: running commit and branch, whether the branch has newer
   commits, what changed, and how to update.
3. **Diagnostic report**: one button in Server Setup copies a plain-text report (no secrets, no patient
   data) for a support request.
4. **`install.sh --doctor`**: the same idea from the server's shell, for when the web app itself is
   down. It checks Coolify, the containers, disk, memory, certificates and DNS, and says how to fix each
   problem.
5. **"Running your server" docs page**: updating, backups, restoring, moving servers, rotating secrets,
   and a symptom → fix table.

## Non-goals

- Editing environment variables from the admin dashboard. The on-demand admin tools plan
  (`docs/features/on-demand-admin-tools/`) owns giving the web app a Coolify token; this plan doesn't.
- One-click updates from the dashboard (needs that token too). The page explains the two ways to update.
- The mobile admin dashboard. The API routes are shared, so it can add the checklist later.
- Collecting logs. Logs can hold patient data; `--doctor` only adds them with `--with-logs`, after a
  warning, and never by default.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Coolify puts `SOURCE_COMMIT` and `COOLIFY_BRANCH` in the running container's environment. | `printenv` in the web container on prod and the test server (2026-12-12) | The version needs no build change. Without Coolify both are empty: show "unknown". |
| F2 | GitHub's compare API answers `ahead_by` and the commit list without a token, 60 requests an hour per IP. | api.github.com `/repos/{owner}/{repo}/compare/{base}...{head}` | Check at most once an hour per server, cache in memory, allow turning it off. |
| F3 | The admin dashboard is a registry of sections with a grid; there's no "home" area above it. | `components/adminDashboard/AdminDashboardView.tsx`, `sectionRegistry.ts` | The checklist goes above the grid and opens sections through `useAdminSectionNav().selectSection`. |
| F4 | Most checklist steps can be read from existing tables: `organization_profile.name`, `staff_bot_settings` heartbeat, `totp_credentials` / `passkey_credentials`, `users`, `backups`. | `db/schema/*` | Only two steps need a manual tick: securing Coolify and testing a restore. |
| F5 | New tables need a migration, a snapshot and the baseline regenerated in the same commit. No other branch has pending migrations. | `scripts/generate-baseline.ts`, `db/migrations/meta/_journal.json` | One small server-only table for manual ticks and the dismissed state; not synced to phones. |
| F6 | The installer already knows how to read Coolify's database and containers from the host. | `scripts/install/install.sh` | `--doctor` reuses those helpers; no new tool to install. |

## Decisions

- **D1. Auto-detect first, tick by hand second.** A step the app can see is never ticked by hand, so the
  list can't drift from reality. Manual steps say who ticked them and when.
- **D2. The checklist hides itself** when every step is done, and any admin can hide it earlier. It
  comes back from Server Setup ("Show the setup checklist").
- **D3. The update check runs on the server**, not in the admin's browser, so the result is shared and
  cached. It sends GitHub only the commit and repository names. `FIRSTLINE_UPDATE_CHECK=off` turns it
  off; `FIRSTLINE_UPDATE_REPO` points it at a fork.
- **D4. The diagnostic report lists names, states and versions only**: which settings are set (never
  values or hints), check results, versions, memory and uptime. The admin sees the whole text before
  copying it.
- **D5. `--doctor` never changes anything.** Every problem comes with the command or the Coolify screen
  that fixes it.

## Data model

`admin_setup_checklist` (server-only, not in sync rules):

| Column | Notes |
| --- | --- |
| `item_key` varchar(64) primary key | `coolify-secured`, `restore-tested`, `checklist-hidden` |
| `done_at` timestamptz not null | |
| `done_by` uuid → users, on delete set null | |

Side lists: baseline regenerated; not in backups' clinical export (operational, not clinical); no
delete paths need it.

## Checklist steps

| Step | Done when | Opens |
| --- | --- | --- |
| Name your organization | `organization_profile.name` is set | Organization profile |
| Connect the patient Telegram bot | `TELEGRAM_BOT_TOKEN` and `NEXT_PUBLIC_TELEGRAM_BOT_NAME` set, notifications server answers | Server Setup |
| Turn on the staff bot | staff bot heartbeat within 10 minutes | Staff bot |
| Set up email | `RESEND_API_KEY` and `EMAIL_FROM_ADDRESS` set | Server Setup |
| Turn on two-factor sign-in for your account | the signed-in admin has a verified TOTP or a passkey | `/auth/setup-2fa` |
| Add your staff | at least one authorized account besides the admins | Create user |
| Make a backup | a backup with status `available` in the last 7 days | Database backups |
| Secure Coolify | ticked by hand | docs: security checklist |
| Test a restore | ticked by hand | docs: backups |

## Phases

### Phase 1: setup checklist
- [x] Table + migration + baseline (`db/schema/adminSetupChecklist.ts`).
- [x] `lib/admin/setupChecklist.ts`: computes every step; unit tests for the pure parts.
- [x] `GET /api/admin/GET/setup-checklist`, `POST /api/admin/POST/setup-checklist` (tick, untick, hide, show).
- [x] `components/adminDashboard/setup-checklist/` View + ViewModel above the grid.
- **Done when** a fresh install shows the list with the right ticks, and ticking, hiding and showing
  survive a reload.

### Phase 2: version and updates
- [x] `lib/server-config/version.ts`: running version from F1, GitHub compare with a 1-day cache (Kyle: daily, on by default).
- [x] Shown at the top of Server Setup with "what changed" and how to update.
- [x] Registry entries for `FIRSTLINE_UPDATE_CHECK` and `FIRSTLINE_UPDATE_REPO`.
- **Done when** the test server (on an older commit) shows "N commits behind" with their titles.

### Phase 3: diagnostic report
- [x] `lib/server-config/report.ts` builds the text; test that no value or hint appears in it.
- [x] "Copy diagnostic report" in Server Setup, with a preview.

### Phase 4: `install.sh --doctor`
- [x] Checks: Coolify running and version, admin has logged in, Coolify has a domain, proxy, Firstline
  containers and their health, last deployment, disk, memory, certificate expiry, DNS.
- [x] `--support-bundle` writes the doctor output and container states to a root-only file;
  `--with-logs` adds recent logs after a warning.
- [x] Tested on the shared test server.

### Phase 5: docs
- [x] `self-hosting/running-your-server.mdx`: update, back up, restore, move, rotate secrets,
  troubleshooting table, the doctor command.
- [x] Quick install and Server Setup point to it.

## Open questions

| Question | Default |
| --- | --- |
| Should the update check be on by default? | On, with the off switch documented (it only sends the commit and repo name to GitHub). |
| Should the checklist also appear for non-admin roles (e.g. a clinic lead)? | No: admins only. |
| Should "Test a restore" be a step at all? | Yes: a backup nobody has restored is a guess. |

## Rules for agents working on this

- Use `pnpm`; the web app tests run with `bun test`.
- Regenerate `db/baseline/schema.sql` in the same commit as the migration (`pnpm db:baseline`).
- Admin routes check `verifySessionFromRequest(request)` and `session.isAdmin`.
- Secrets never leave the server, not even as hints, in the report.
- User-facing copy: short, plain, humble.

## Tracking

| Phase | Status |
| --- | --- |
| 1 Setup checklist | Done |
| 2 Version and updates | Done |
| 3 Diagnostic report | Done |
| 4 `--doctor` | Done |
| 5 Docs | Done |

**Next task:** Kyle's review (`admin-first-class-testing.md`). Ideas not built yet are listed there.
