# Spike: an AI agent sets up Coolify from a Firstline prompt

29 Dec 2026. Question: can an admin point an AI agent at a prompt from Firstline and have it do
the Coolify work through the Coolify CLI, safely? Task tried: turn on offline sync on an
existing quick install.

## What was run

- A fresh quick install from `main` on the test server, with sync off (`run.sh install --no-sync`).
- A Coolify API token with `read`, `write` and `deploy` (no `root`, no `read:sensitive`), in a
  CLI context on the Mac, reaching Coolify through an SSH tunnel.
- Claude Code, headless (`claude -p`), in an empty folder, allowed only `coolify`, `dig`, `curl`,
  `jq`, `grep`, `sleep` and reading files. It got [`prompts/sync.md`](prompts/sync.md) and the
  admin's answers, with changes approved in advance.

## Result

Sync on, done by the agent: domain added with the other two kept, `PUBLIC_POWERSYNC_URL` set,
redeployed (3.5 min), and all checks green, checked again by hand afterwards (sync liveness 200,
`services.powersync` in `/api/org/profile`, Firstline and storage 200). No secret value appears
anywhere in the transcripts. Three runs, about $1.30 in total; the last, full run was 17 turns
and 5 minutes, most of it the redeploy.

Twice the agent stopped safely where the prompt didn't match reality. Both times the prompt was
wrong, not the agent. Those stops are what you want from it.

## Findings

1. **A token without `read:sensitive` is a real fence.** Environment values come back as
   `********`, even with `--show-sensitive`. It can still set values and deploy. So the safety
   doesn't depend on the agent obeying the prompt. Recommend exactly these permissions.
2. **The token reaches every resource in the Coolify team**, not just Firstline: on a shared
   server the agent could change other apps. Coolify tokens can't be limited to one project.
   Say so in the docs; the prompt names the one UUID it may touch.
3. **The CLI can't read a resource's domains.** `coolify app get` has no `docker_compose_domains`
   (its read model leaves the field out, also in CLI 1.12.0), but `app update --compose-domain`
   replaces all of them. An agent that passes only the new domain takes Firstline and storage
   offline at the next redeploy. The prompt has to get the current list from the admin. Worth an
   issue or PR upstream in coollabsio/coolify-cli.
4. **The CLI can't tell two Firstline installs apart** (no domain or project in `app list`). The
   admin has to give the resource UUID. The web app already knows it
   (`FIRSTLINE_COOLIFY_RESOURCE_PATH`).
5. **The compose file is hidden too** (`docker_compose_raw` needs `read:sensitive`). Checking it
   in the public repo at the resource's branch worked.
6. **`app update` answers `{"uuid":…,"name":"","status":""}` on success.** That looked like a
   failure to the agent until the prompt said so.
7. **`PUBLIC_POWERSYNC_URL` already exists, empty, on a quick install** (it comes from the
   compose file). Update, not create.
8. **Coolify's API is off after a fresh install.** The installer switches it on for its own
   token and back off at the end. An admin who wants the CLI has to switch it on (Settings →
   Advanced → API) or the installer has to offer it.
9. **What the CLI can't do at all:** set Coolify's own domain (`settings` covers only email), the
   firewall, the first Coolify login. Those stay in the installer.
10. Claude Code's own permission rules blocked loops and `$(…)` even inside allowed commands, so
    the agent ran one command at a time. Fine, and easy for the admin to follow.

## What this means for the design

- **The in-app prompt is the important part.** Findings 3 and 4 mean a generic prompt has to
  ask the admin for the UUID and every domain. Admin → Server setup already knows both (and
  what's missing). A "Copy prompt for your agent" there can fill them in, so the admin only
  pastes it. The public file at firstline.care stays the general version, for installs without
  a working web app.
- **One prompt per task**, small enough to read before running. Sync took about 120 lines,
  mostly rules and checks.
- **The installer** could offer: switch the API on, and print the steps to make a
  `read`/`write`/`deploy` token and a CLI context. It shouldn't create a long-lived token itself.
- **Every prompt ends with checks anyone can run** (`curl`), not just "the CLI said ok".
