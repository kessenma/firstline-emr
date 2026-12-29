# Plan: set up a Firstline server with an AI agent

Branch: `agent-setup-spike` (one branch for this plan; one commit series per phase).
Background: [spike.md](spike.md) (what the first try found), [handoff.md](handoff.md) (the
upstream CLI fixes we're waiting on), [prompts/sync.md](prompts/sync.md) (the spike's prompt).

## Goal

An admin hands Firstline's own short guide (a "prompt") to the AI agent they already use, and the
agent does the Coolify work through the Coolify CLI: turning on offline sync, updating Firstline,
checking the server. Built now with what the CLI can do today. When the CLI fixes land
([coolify-cli#127](https://github.com/coollabsio/coolify-cli/pull/127),
[#128](https://github.com/coollabsio/coolify-cli/pull/128)), the prompts get shorter (Phase 6).

## Why this is needed

- Coolify's web UI is the only documented way to change a server after install. Every task in
  `apps/docs/content/docs/self-hosting/` and `services/` is a list of UI clicks.
- The spike showed an agent can do it safely with a token that can't read secrets, if the prompt
  gives it the resource UUID and every current domain (the CLI can't read either, spike F3/F4).
- Firstline already knows both: `FIRSTLINE_COOLIFY_RESOURCE_PATH` ends in the resource UUID, and
  `PUBLIC_URL`, `OBJECT_STORAGE_ENDPOINT` and `PUBLIC_POWERSYNC_URL` are the domains
  (`docker-compose.yaml`). So a prompt copied from Firstline's admin dashboard needs nothing from
  the admin.

## Outcome we want

- `https://firstline.care/install/agent/` lists the prompts, how to set up the Coolify CLI and a
  token, and the rules. Each prompt is a plain markdown file at a stable address.
- Admin → Server Setup in Firstline has an "AI agent" card: one "Copy prompt" per task, with this
  install's values already in it.
- The installer offers to leave Coolify's API on for the CLI, and writes the values a prompt needs
  into `/root/firstline-install.txt`.
- The docs say how, with the risks in plain words, next to the by-hand steps.

## Non-goals

- No agent runs inside Firstline, and Firstline never holds a Coolify token.
- No prompt asks for, carries or sets a secret (bot tokens, API keys, passwords). Tasks that need
  one stay by hand in Coolify's UI.
- No MCP server, no Coolify config-as-code (needs a newer Coolify than 4.7.x).
- Not a replacement for the by-hand docs and their screenshots: both stay.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The CLI can't read compose domains; `app update --compose-domain` replaces them all | spike F3; coolify-cli#125 | Prompts carry the full domain list; filled from Firstline's env in-app |
| F2 | The CLI can't tell two Firstline installs apart | spike F4 | Prompts carry the resource UUID |
| F3 | A `read`/`write`/`deploy` token gets `********` for every value, even with `-s` | spike F1 | Recommend exactly those permissions; safety doesn't rely on the prompt |
| F4 | Coolify's API is off after a fresh install | spike F8; `install.sh` `cleanup_token` | Installer offers to leave it on; docs say where to switch it on |
| F5 | The UUID and domains are in the web app's env | `docker-compose.yaml` web service; `packages/shared/src/server-config/coolify.ts` (`coolifyLinks`) | A shared builder fills the prompt from env, next to `coolifyLinks` |
| F6 | `apps/site` already depends on `@firstline/shared` and copies the installer into `public/` before build | `apps/site/package.json`, `apps/site/scripts/copy-installer.mjs` | Prompts get written to `public/install/agent/` the same way, from the same builder |
| F7 | Server Setup already has a Coolify card with links built from env | `apps/web/components/adminDashboard/coolify/CoolifyCard.tsx`, `/api/admin/GET/server-links` | The agent card sits under it and uses the same pattern (admin-only route, `no-store`) |
| F8 | Server Setup is blocked in demo mode | `apps/web/lib/demo/adminSections.ts` (`server-setup`) | New route goes on that section's blocked list |
| F9 | `feat/push-gateway*` branches also change `scripts/install/install.sh` and `packages/shared/src/server-config/registry.ts` | `git diff origin/main...origin/feat/push-gateway` | Keep installer changes small and in their own block; merge whichever lands second carefully |
| F10 | Coolify is still PHP (Laravel). No Go rewrite: v5 is unreleased (Laravel plus Rust parts); the Go projects are the CLI, Sentinel and the Terraform provider. Latest stable 4.7.13, 4.8.0 in release candidates. Coolify's own containers use about 340 MB on the test server (coolify 169, proxy 119, db 34, redis 8, sentinel 7 MiB) | `gh release list -R coollabsio/coolify`; `docker stats` | No "Go Coolify" to move to. A patch bump of `COOLIFY_TESTED` (4.7.10 → 4.7.13) is possible, Phase 7 |

## Architecture decisions

- **D1. One source for every prompt**: `packages/shared/src/agent-prompts/`, a builder
  `agentPrompt(task, values?)` that returns markdown. Without values it writes the general version
  (asks the admin for each value); with values it fills them in. Both the site and the web app call
  it. Rejected: markdown files with placeholders, because the two versions differ by whole
  sections (asking vs. stating), not just words.
- **D2. Values come from env on the server, admin-only.** `GET /api/admin/GET/agent-prompts`
  returns the filled prompts. It reads only non-secret env: `PUBLIC_URL`, `OBJECT_STORAGE_ENDPOINT`,
  `PUBLIC_POWERSYNC_URL`, `FIRSTLINE_COOLIFY_URL`, `FIRSTLINE_COOLIFY_RESOURCE_PATH`. A test fails
  if the builder's output contains any value of an env key matching
  `SECRET|PASSWORD|TOKEN|KEY` (other than the allow-listed `OBJECT_STORAGE_ENDPOINT`).
- **D3. Tasks in v1** (each checked against the CLI before it ships):
  - `sync`: turn on offline sync (from the spike, prompt v0.2 plus fixes).
  - `check`: read-only health check (resource status, last deployments, health endpoints,
    sync liveness, DNS). Changes nothing. Good first prompt to try.
  - `update`: redeploy to bring in the newest version (quick install deploys the public repo),
    with the backup reminder from `updating.mdx` and the checks after.
  More tasks only when they need no secret (see Non-goals).
- **D4. Forward-compatible with the CLI fixes.** Each prompt says: "if `coolify app get` shows
  `docker_compose_domains`, compare it with the list above; if they differ, stop and ask." On an
  old CLI the field isn't there and the step is skipped. Phase 6 then drops the list from the
  general version.
- **D5. Stable public addresses**: `/install/agent/` (index) and `/install/agent/<task>.md`. Each
  file starts with a prompt version and the CLI version it was tried with. Generated at site build
  (gitignored), like `install.sh`.
- **D6. Token guidance is the same everywhere**: Coolify → Keys & Tokens → API tokens, permissions
  `read`, `write`, `deploy`, never `root` or `read:sensitive`; on the admin's own computer;
  `coolify context add` run by the admin, never by the agent. Say plainly that the token reaches
  every resource in the Coolify team (spike F2).
- **D7. Installer**: one yes/no near the end, "Use the Coolify CLI or an AI agent with this
  server? [y/N]". Yes leaves Coolify's API on and prints the token steps and the
  firstline.care/install/agent/ address. It never creates a lasting token. Always writes resource
  UUID, project and the domains (Firstline, storage, sync) to `/root/firstline-install.txt` under
  "For the Coolify CLI".

## Admin and user experience

- **Server Setup → "AI agent" card** (web only; the iPhone admin screen gets nothing in v1): one
  line on what it is, the token rule (D6) in one sentence with a docs link, then a row per task:
  name, one line, "Copy prompt" (copies the filled markdown) and "View". Tasks that don't apply
  say why instead of a button (sync already on: "Offline sync is on"; no resource path: "Add
  FIRSTLINE_COOLIFY_RESOURCE_PATH, or copy the general prompt from firstline.care").
- **Install page** (`apps/site/components/install/InstallPageView.tsx`): a short "Set it up with an
  AI agent" block after the three steps: two sentences and a link to /install/agent/.
- **/install/agent/**: a plain page (not markdown): the three tasks, CLI and token setup, the
  rules, and "what an agent can't do here" (secrets, first login, Coolify's own domain, firewall).
- Copy is short and humble (Kyle's preference for site and docs). Plain captions, no rhymes
  (Firstline docs style).

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Install without `FIRSTLINE_COOLIFY_RESOURCE_PATH` (made by hand, or before the installer set it) | Card says so; general prompt asks the admin for the UUID | 3 |
| Domains changed in Coolify after install, env not updated | Filled prompt tells the agent to check each address answers (`curl`) before changing domains; D4 cross-check once the CLI can read them | 1 |
| Extra domains beyond web/storage/sync (e.g. a second address) | Prompt says "the domains Firstline knows about are below; if the Coolify UI shows more, add them" and the admin confirms the list before step 5 | 1 |
| Two Firstline installs in one Coolify | UUID in the prompt; agent checks `app get` name and git branch match | 1 |
| Sync already on | `sync` task shows "already on" in the card; prompt stops at its check step | 1, 3 |
| Agent tries `-s` or reads env | Token can't read values (F3); prompt forbids it anyway | 1 |
| Demo server | Route blocked with the server-setup section | 3 |
| Agent's own permission system blocks loops | Prompts use one command at a time | 1 |
| Agent runs several read-only commands at once despite the one-command rule (seen in the Phase 3 check run) | Rule now says "read its output before the next: no parallel calls"; harmless for reads, matters before changes | 3 |
| Test install has sync on, so the card offers no `sync` prompt | Correct per the UX; the UUID and the full domain list (`--compose-domain` form) were checked in the `check` and `update` prompts, which carry the same list | 3 |
| CLI older than the prompt expects | Each prompt names the CLI version it was tried with; differences → stop and show output | 1 |
| Prompt published before the code it describes is deployed | Site prompts describe the quick install on `main`; version line says so | 2 |
| Storage address in env is internal (`http://rustfs-server:9100`), an IP or has a port | `agentPromptValues` keeps only a public scheme + domain; otherwise the filled prompt asks the admin for that address | 1 |
| A value Firstline reads carries credentials or a query (`https://user:pw@host/?token=`) | Only scheme and domain are kept; the secret guard test covers it | 1 |
| Admin's CLI is newer and shows `docker_compose_domains` | Prompt compares it with the list and stops on a difference (D4) | 1 |
| Installer re-run without `--sync-domain` on an install with sync on | The "For the Coolify CLI" block reads the domains from Coolify's database, so sync is still listed | 4 |
| Coolify stores compose domains without the port (`https://host`, not `https://host:3000`) | The install file lists plain addresses, not the `--compose-domain` form; the prompt builder adds the ports | 4 |
| A service with two domains, or a service beyond web/storage/sync with a domain | The file lists every domain of a service (comma-separated) and an "Other domains" line | 4 |
| Coolify's API was already on before the install (other tools use it) | Left on whatever the answer; the "off again" line shows only when the installer switched it on | 4 |
| Install fails after the installer turned the API on, with `--agent` | Yes takes effect only at the very end, so a failed run puts the API back as it was | 4 |
| `--token` (the admin's own token) | The API was on already; the question and `--agent` only print the steps | 4 |
| `--keep-token` | Unchanged: keeps the installer's `root` token and the API. Not for agents (D6); the docs don't suggest it | 4 |

## Phases

### Phase 1: prompt builder (shared)

- [x] `packages/shared/src/agent-prompts/index.ts`: `agentPrompt(task, values?)`,
  `AGENT_TASKS` (id, title, one line, `needs`), `agentPromptValues(env)` (reads the env keys in D2,
  turns `FIRSTLINE_COOLIFY_RESOURCE_PATH` into the UUID with the same check as `coolifyLinks`).
- [x] Prompts `sync`, `check`, `update`, built from shared sections (rules, asking for or stating
  values, the domain list, checks after). Start from `prompts/sync.md` v0.2 and the spike's two
  fixes (the short `{"uuid"…}` answer, `PUBLIC_POWERSYNC_URL` already exists).
- [x] Export from the package the way `server-config` is exported (check `packages/shared/package.json`).
- [x] Tests (`bun test` in `packages/shared`): general and filled output for each task
  (snapshots), the secret guard (D2), the UUID parser, an install with no sync domain.
- Done when: `bun test` passes and the three general prompts read sensibly as files.
- Notes: each task's `needs` lists the values its prompt uses; the filled copy states the known
  ones and asks for the rest. `agentPromptsFor(values)` gives the card each task's prompt or why
  there is none (`no-resource`, `no-address`, `sync-on`). The UUID check moved into
  `coolifyResourcePath` in `server-config/coolify.ts`, shared with `coolifyLinks`. All three
  prompts are version 1.0, commands checked against CLI 1.11.0 (`check` run end to end in
  Phase 3; `sync` as in the spike; `update` not run against a server).

### Phase 2: publish on firstline.care

- [x] ~~`apps/site/scripts/write-agent-prompts.mjs` (or extend `copy-installer.mjs`): writes
  `public/install/agent/<task>.md` from the builder; gitignored like `public/install.sh`.~~
  Done instead as a static route handler, `apps/site/app/install/agent/[file]/route.ts`
  (`force-static`, `generateStaticParams`): `next build` writes `out/install/agent/<task>.md`.
  Why: a plain `.mjs` script can't import the TypeScript builder (its extensionless imports
  need a loader such as tsx); Next already compiles `@firstline/shared`. Same files, same
  addresses, nothing in git or `public/`. `nginx.conf` serves them as `text/plain; charset=utf-8`.
- [x] `apps/site/app/install/agent/page.tsx`: the index page (UX above), view in
  `components/install/AgentPageView.tsx`.
- [x] Install page block linking to it.
- [x] Check the site's Dockerfile copies what the script needs (`apps/site/Dockerfile`): nothing
  to add, `turbo prune site` already keeps `packages/shared`.
- Done when: `pnpm build` in `apps/site` produces the files and the page; the page looks right in
  a browser at desktop and phone width.

### Phase 3: "AI agent" card in Server Setup

- [x] `apps/web/app/api/admin/GET/agent-prompts/route.ts` (admin-only, `no-store`).
- [x] `apps/web/components/adminDashboard/coolify/AgentPromptsCard.tsx` under `CoolifyCard` in
  `ServerSetupView.tsx`; copy button; per-task state. The token line links to
  firstline.care/install/agent/#setup until the Phase 5 docs page exists.
- [x] Demo: add the route to `server-setup`'s `blockedRoutes` in `apps/web/lib/demo/adminSections.ts`
  and its tests (and a `block` rule in `lib/demo/policy.ts`, which every `/api/admin` route needs).
- [x] Route test: non-admin 401/403, admin gets prompts with values, no secret values (D2).
  `requireAdmin` answers 403 for both no session and non-admin.
- Done when: checks pass (types, tests) and, on the test install, the copied `sync` prompt has the
  right UUID and domains.
- Result (29 Dec 2026, tagent test install on this branch at `90b7d3a0`): route 200 `no-store` for
  the admin, 403 without a session; the card shows Copy prompt / View for `check` and `update`
  and "Offline sync is on." for `sync` (sync is on there, so no `sync` prompt to copy). Copy put
  exactly the route's markdown on the clipboard. The prompts carry the resource UUID and all
  three domains (`web=…:3000`, `rustfs-server=…:9100`, `powersync=…:6061`). The copied `check`
  prompt, run by headless Claude Code in an empty folder (allowed: Read, coolify, dig, curl,
  sleep, jq, grep), finished in 12 turns (~$0.33), all checks green, no permission denials; it
  ran only `get`/`list`/`env list` and curl/dig, and the resource's settings, env names and
  deployments were the same before and after. `sync` and `update` were not run against the
  server.

### Phase 4: installer

- [x] D7 question and output in `scripts/install/install.sh`, plus `--agent` / `FIRSTLINE_AGENT=1`
  for non-interactive runs; "For the Coolify CLI" block in the install file.
- [x] `apps/site/components/install/transcript.ts` shows the new question.
- [x] Install test on the test server (`scripts/install/test/run.sh install --name <n> --keep`),
  then `--doctor` still passes, then clean up.
- Done when: a test install with `--agent` leaves the API on and prints the steps; without it the
  API is off as before.
- Notes: section 7 at the end of `install.sh` holds the whole change apart from the flag, the usage
  lines and one condition in `cleanup_token` (`KEEP_API`), so a merge with `feat/push-gateway*`
  (F9) touches few shared lines. The question is the last thing the installer prints, after the
  summary and the setup code. `--doctor` needed no change.
- Result (29 Dec 2026, re-runs over the tagent test install, `--non-interactive` as the harness
  runs it): API switched off first; without `--agent` the run passed and the API was off again
  (`is_api_enabled=f`, no `firstline-installer` token left), with the line "Coolify's API is off
  again…". With `--agent` the run passed, the API stayed on (`t`), the token steps and the
  firstline.care address were printed and no installer token was left. Both runs wrote one
  "For the Coolify CLI" block (resource UUID, project, Firstline, storage and sync addresses).
  `--doctor` afterwards: no problems, one warning (Coolify has no domain, as before). The
  interactive question was checked locally with section 7 and stubbed helpers (y, Enter).

### Phase 5: docs

- [x] New page `apps/docs/content/docs/self-hosting/ai-agent.mdx` ("Using an AI agent"): what it
  is, CLI and token setup (D6) with a screenshot of the token form, the risks, the three tasks,
  what an agent can't do. Add to `self-hosting/meta.json` after `running-your-server`.
- [x] "With an AI agent" callouts: `services/offline-sync.mdx` (Turning it on),
  `self-hosting/running-your-server.mdx` (Updating), `self-hosting/quick-install.mdx` (after
  install), `self-hosting/updating.mdx` (quick install note).
- [x] Roadmap row: "Being built" on this branch; then the Phase 6 note.
- [x] Docs checks: `node scripts/code-refs.mjs` and the docs build in `apps/docs`.
- Done when: the docs build passes and the pages read well.
- Notes: the token-form screenshot is a `<Shot>` placeholder (`agent-01-coolify-token`) with a
  capture note: it needs a Coolify login, which an agent here doesn't have. The card's "How to set
  it up" link and the firstline.care page now point at the docs page (`AGENT_DOCS_PAGE` in
  `tasks.ts`); a shared test checks it and the prompts' docs links are pages in `apps/docs`. No
  `keyFiles` on the new page (each would need a `// Docs:` comment); candidates:
  `AgentPromptsCard.tsx`, `packages/shared/src/agent-prompts/index.ts`.

### Phase 6: after the CLI fixes are released (gated)

- [ ] Prompts ask for that CLI version or newer, read domains with `app get` (still compare with
  the filled list), find the UUID by domain with `app list`.
- [ ] General prompts stop asking the admin for domains.
- [ ] Docs and roadmap: remove "parked" wording. See [handoff.md](handoff.md).

### Phase 7: Coolify 4.7.13 (optional, independent)

- [ ] Raise `COOLIFY_TESTED` to 4.7.13 in `scripts/install/install.sh` and the three lines in
  `apps/site/components/install/transcript.ts`.
- [ ] Fresh-Ubuntu install test on a short-lived server in the hcloud `test` context (the existing
  Coolify path already passed on 4.7.13 on the test server).
- [ ] 4.8.0 when it's stable: read its breaking changes first, then the same test.

## Open questions

| # | Question | Default |
| --- | --- | --- |
| Q1 | Bump the tested Coolify to 4.7.13 now (needs a short-lived test server), or wait for 4.8.0 stable? | Wait for 4.8.0; keep 4.7.10 |
| Q2 | Which tasks in v1? | `check`, `sync`, `update` |
| Q3 | Card on the iPhone admin screen too? | Web only in v1 |
| Q4 | Installer question default | No (API stays off unless the admin says yes) |
| Q5 | Should the public prompts be versioned by URL (`/install/agent/v1/sync.md`)? | No: one address, version line inside |

## Rules for agents working on this

- Read `AGENTS.md` and the per-app guides first. Node isn't on PATH:
  `export PATH=$HOME/.hermes/tools/node-26.12.1-darwin-arm64/bin:$HOME/.bun/bin:$PATH`.
- Never put a secret in a prompt, a test fixture or a commit. Never print the test token.
- One phase per commit series on this branch; commit messages in the repo's commitlint style.
- User-facing docs travel with the code; copy is short and plain.
- Add new edge cases to the table above in the same commit.
- Test install work: the firstline-web-verify skill, `references/test-install-runs.md` and
  `references/agent-coolify-setup.md`. Clean up every test install you make.

## Tracking

| Phase | Status |
| --- | --- |
| 1 Prompt builder | Done: `packages/shared/src/agent-prompts/` (`@firstline/shared/agent-prompts`) |
| 2 firstline.care | Done: `/install/agent/` page, `<task>.md` files, install page block |
| 3 Server Setup card | Done; checked on the test install |
| 4 Installer | Done: `--agent` and the question; checked on the test install |
| 5 Docs | Done: `self-hosting/ai-agent`, callouts, roadmap row (token screenshot owed) |
| 6 After CLI fixes | Waiting on coolify-cli#127/#128 |
| 7 Coolify 4.7.13 | Waiting on Q1 |

Next task: Phase 6 (gated on coolify-cli#127/#128) or Phase 7 (waiting on Q1).
