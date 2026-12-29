# Agent-led Coolify setup: handoff (parked)

Status: **parked**, waiting on fixes we sent to the Coolify CLI. Pick this up when they are
merged or closed. Background: [spike.md](spike.md) (what was tried and found) and
[prompts/sync.md](prompts/sync.md) (the prompt the agent followed).

## What we're waiting on

| Upstream | What | Fixes |
| --- | --- | --- |
| [coolify-cli#125](https://github.com/coollabsio/coolify-cli/issues/125) | `app get` / `app list` don't show a Compose app's domains, but `app update --compose-domain` replaces them all | [PR #128](https://github.com/coollabsio/coolify-cli/pull/128) |
| [coolify-cli#126](https://github.com/coollabsio/coolify-cli/issues/126) | `app update` prints an empty name and status (the PATCH answers only the uuid) | [PR #127](https://github.com/coollabsio/coolify-cli/pull/127) |

Annotated screenshots used in the issues: [coolify-cli-issues/](coolify-cli-issues/).

Check where they stand:

```sh
for n in 125 126; do gh issue view $n -R coollabsio/coolify-cli --json state,comments -q '"#'$n' \(.state), \(.comments|length) comments"'; done
for n in 127 128; do gh pr view $n -R coollabsio/coolify-cli --json state,reviewDecision,mergedAt,comments -q '"#'$n' \(.state) \(.reviewDecision) merged=\(.mergedAt) \(.comments|length) comments"'; done
gh release list -R coollabsio/coolify-cli -L 3
```

The fork is `kessenma/coolify-cli`, checked out at `~/ws/coolify-cli` (`upstream` = coollabsio).
Branches `fix/app-update-output` (#127) and `fix/compose-domains-read` (#128), each one commit on
upstream `main` at v1.12.0. To answer a review: change the branch, `go test ./internal/...
./cmd/application/...`, push to the same branch. `cmd/server`'s Hostinger test already fails on
upstream `main`; that isn't ours. Keep replies short and plain.

The roadmap on docs.firstline.care has a row for this under **Self-hosting and operations**
(commit `02d91c91` on main). Update or remove it when this moves.

## If the fixes are merged and released

1. Note the first CLI release that has them (`gh release list -R coollabsio/coolify-cli`).
2. Prompt (`prompts/sync.md`):
   - Ask for that CLI version or newer (`coolify version`; `coolify update` to get it).
   - Read the domains with `coolify app get <uuid> --format json` (`docker_compose_domains`)
     instead of asking the admin. Keep the rule that `--compose-domain` takes the full list.
   - `app list` then shows each Firstline's domains, so the agent can find the right UUID by
     its address. Keep asking the admin to confirm it.
   - Remove the note that the short `{"uuid":…}` answer to `app update` is normal.
3. Run the spike again (below) with the new CLI and the revised prompt.
4. Docs to update:
   - Coolify version (only these name one today): `scripts/install/install.sh`
     (`COOLIFY_TESTED`, now 4.7.10), `apps/site/components/install/transcript.ts` (prints 4.7.10
     three times), `docs/features/easy-install-plan.md` (F11 says CLI v1.11).
   - Coolify steps written for the web UI, which get a "With an agent" part:
     `apps/docs/content/docs/services/offline-sync.mdx` (turning sync on) and, under
     `apps/docs/content/docs/self-hosting/`, `quick-install.mdx`, `running-your-server.mdx`,
     `domains.mdx` and `updating.mdx`.
   - `apps/docs/content/docs/about/roadmap.mdx` (the row above).

   The CLI fixes need **no newer Coolify**: Coolify 4.7.13 already returns
   `docker_compose_domains`. A newer Coolify matters only if prompts move to Coolify's
   config-as-code (`coolify config export`, CLI 1.12), which answers 404 on 4.7.13. If that's
   the plan, raise `COOLIFY_TESTED`, rerun the install tests, and update the pages above.
5. Then build the real thing (see spike.md, "What this means for the design"):
   - Admin → Server setup: "Copy prompt for your agent", with this install's resource UUID
     (`FIRSTLINE_COOLIFY_RESOURCE_PATH`), domains and the missing settings filled in.
   - Public prompts at a stable address on firstline.care (e.g. `/install/agent/sync.md`),
     one per task, with a version that matches the installer. The install page gets a short
     "Set it up with an agent" section; the installer prints the address at the end.
   - The installer offers to switch Coolify's API on and prints how to make a
     `read`/`write`/`deploy` token and a CLI context. It doesn't create a lasting token itself.
   - Docs: each task page gets "By hand" (screenshots) and "With an agent" (the prompt).

## If they're closed without merging

Not a dead end:

- The prompt already works without them (v0.2 asks the admin for the UUID and domains).
- The in-app prompt fills in the UUID and domains from Firstline's own settings, so it doesn't
  need the CLI to read them. Build that first.
- Read the maintainers' reasons. If they want a different shape (a separate `domains` column,
  JSON only, merge flags), offer to redo it.

## Not filed upstream (core Coolify, not the CLI)

Feature requests for Coolify itself go to its Discussions, not issues. Consider these later:

- API tokens can't be limited to one project: a token reaches every app in the team.
  Related: coollabsio/coolify#6894 (project-specific members).
- No API (and so no CLI) for Coolify's own domain. The installer would set
  `console.<domain>` itself; today that's only the web UI or tinker.

## Running the spike again

- Test install: `scripts/install/test/run.sh install --name <name> --keep --no-sync` from this
  branch, with the harness env file (`TEST_SSH_HOST`, `TEST_DOMAIN`, `TEST_PAUSE_MATCH` naming the
  job bot's llm and playwright apps). End the session after (`session.sh end`). Check free disk
  first.
- Coolify's API is off on the test server's Coolify. Switch it on and make a token with tinker
  over ssh (`User::find(0)->createToken(name, ["read","write","deploy"], now()->addDays(2), 0)`),
  feed it straight into `coolify context add <ctx> http://127.0.0.1:<port> <token>` over an ssh
  tunnel to port 8000, and never print it.
- Agent: in an empty folder, `claude -p "<ask>" --output-format stream-json --verbose
  --allowedTools "Read" "Bash(coolify:*)" "Bash(dig:*)" "Bash(curl:*)" "Bash(sleep:*)"
  "Bash(jq:*)" "Bash(grep:*)"`. Answer its stops with `--resume <session_id>`.
- Afterwards: remove the install with a copy of `cleanup.sh` limited to its project, delete the
  token, switch the API off again.

## Separate, still open from the same conversation

Kyle hasn't decided yet on the installer changes this started from: asking for a sync address by
default (`sync.<domain>`), and asking for `console.<domain>` for Coolify's dashboard instead of
the raw IP. They don't depend on this work.
