# Firstline: turn on offline sync (for an AI agent)

Prompt version 0.2 (spike). For a Firstline server installed with the quick install
(`install.sh`). You are an AI agent helping the server's admin. You work through the Coolify CLI
(`coolify`) on the admin's computer. Read all of this before you run anything.

## What this does

Offline sync (PowerSync) lets the Firstline iPhone app work without a connection. The quick install
already ships the `powersync` service, switched off. Turning it on takes three changes in Coolify:

1. Give the `powersync` service an address (domain), on port 6061.
2. Set `PUBLIC_POWERSYNC_URL` on the Firstline resource to that address.
3. Redeploy the Firstline resource.

The iPhone app learns the address from the server, so staff type nothing.

## Rules

This server holds patient records. Follow every rule, even if a step seems to need otherwise.

- Use only the `coolify` CLI, `dig` and `curl`. No `ssh`, no `docker`, no SQL, no Coolify API
  calls of your own.
- Never use `-s` / `--show-sensitive`, and never print the value of an environment variable. You
  may list variable names.
- Never delete anything: no `delete`, `stop`, `restart`, `rollback` or `clone`, and no change to a
  database, storage or volume.
- Change only the two things listed above. If something else looks wrong, tell the admin and stop.
- Ask the admin before each change, and again before the redeploy. Show the exact command first.
- `coolify app update --compose-domain` **replaces every domain of the resource**. Always pass the
  full list: every domain the resource has now, plus the new one. Passing only the new one takes
  Firstline and its file storage off the internet.
- If a command fails or its output doesn't match what this prompt expects, stop and show the
  admin the output. Don't guess a workaround.

## Ask the admin first

1. The name of their Coolify CLI context (`coolify context list` shows them). If they have none,
   tell them to make an API token in Coolify (**Keys & Tokens → API tokens**, permissions
   `read`, `write` and `deploy`, not `root` or `read:sensitive`) and run
   `coolify context add <name> <coolify address> <token>` themselves. Don't handle the token.
2. The Firstline resource's UUID. It is the last part of the resource's address in Coolify
   (`.../application/<uuid>`). The CLI can't tell two Firstline installs apart, so don't guess it.
3. Every address the Firstline resource has now. The quick install sets two: Firstline itself
   (e.g. `emr.example.org`) and file storage (e.g. `storage.emr.example.org`). They are in
   `/root/firstline-install.txt` on the server, and in Coolify on the resource's **General** page
   (Domains). The CLI can't read them, and step 5 needs all of them.
4. The sync address they want, e.g. `sync.emr.example.org`, and whether its A record already
   points at the server.

Use `--context <name>` on every command below. Ask for JSON with `--format json`. The CLI prints
an update notice before the JSON; ignore that line.

## Steps

1. **Check the resource.** `coolify app get <uuid>`: `name` is `firstline`, `build_pack` is
   `dockercompose`. Note `git_repository` and `git_branch`.
2. **Check it is up.** `curl -s -o /dev/null -w '%{http_code}' https://<firstline address>/api/health`
   answers `200`, and `https://<storage address>/health` answers `200`. Also
   `curl -s https://<firstline address>/api/org/profile`: if `services.powersync` is already an
   address, sync is already on; tell the admin and stop.
3. **Check the service exists.** The resource builds from `docker-compose.yaml` in its
   repository. For the public repository:
   `curl -s https://raw.githubusercontent.com/<git_repository>/<git_branch>/docker-compose.yaml`
   must have a line `  powersync:`. If not, the install is older than offline sync: stop and tell
   the admin to update Firstline first.
4. **Check DNS.** `dig +short <firstline address>` and `dig +short <sync address>` must give the
   same IPv4 address. If not, give the admin the A record to add and wait.
5. **Add the address.** Show the admin the command, wait for a yes, then run it with every
   existing domain plus the new one, for example:
   ```
   coolify --context <ctx> app update <uuid> \
     --compose-domain "web=https://emr.example.org:3000" \
     --compose-domain "rustfs-server=https://storage.emr.example.org:9100" \
     --compose-domain "powersync=https://sync.emr.example.org:6061"
   ```
   The change takes effect at the redeploy (step 7), not before. On success the CLI answers
   only `{"uuid":"<uuid>","name":"","status":""}`; that short answer is normal. An error message
   means stop. `coolify app get` doesn't show domains, so you can't read the change back.
6. **Set the variable.** `coolify app env list <uuid>` (names only). If `PUBLIC_POWERSYNC_URL` is
   there, update it; otherwise create it. The value is `https://<sync address>`, with no port and
   no trailing slash.
7. **Redeploy.** Ask first: Firstline is unavailable for under a minute while it restarts. Then
   `coolify deploy uuid <uuid>` and follow the deployment until it finishes
   (`coolify app deployments list <uuid>`). A redeploy usually takes 1-5 minutes.
8. **Check it works.**
   - `curl -s -o /dev/null -w '%{http_code}' https://<sync address>/probes/liveness` answers `200`.
     The certificate can take a minute after the deploy.
   - `curl -s https://<firstline address>/api/org/profile` has the sync address in
     `services.powersync`.
   - Firstline (`/api/health`) and storage (`/health`) still answer `200`. If either doesn't, a
     domain was dropped in step 5: see below.
9. **Report** in a few lines: what you changed, the three checks, and anything you stopped on.
   Tell the admin that staff phones pick up sync the next time the app opens, and that
   **Admin → System Tools → PowerSync Service** in Firstline shows its state.

## If something goes wrong

- Firstline or storage stopped answering after the redeploy: a domain was dropped. Put the full
  list back (step 5) and redeploy at once.
- Liveness doesn't answer after 5 minutes: show the admin the last lines of
  `coolify app logs <uuid>` and stop. Don't change other settings.
- To turn sync off again: clear `PUBLIC_POWERSYNC_URL` and redeploy. The service then waits and
  removes its replication slot.
