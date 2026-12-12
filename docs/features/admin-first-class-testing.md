# IT and admins as first-class users: testing

Branch `feat/admin-first-class`. Plan: `admin-first-class-plan.md`.

## Where to look

| Place | What |
| --- | --- |
| https://t2.testing.firstline.care/admin | Test server running this branch (shared ai-job-bot box). Test admin login in `~/.hermes/cache/scratch/easy/t2-admin.txt` on the Mac mini. |
| Admin dashboard, top | **Getting your server ready** checklist |
| Admin → Server Setup | Version card, Getting help (diagnostic report), "Show the setup checklist again" |
| `install.sh --doctor` / `--support-bundle [--with-logs]` | Server-side checks |
| `apps/docs/content/docs/self-hosting/running-your-server.mdx` | New docs page |

## Checked automatically

- Unit tests: web 117 pass (new: checklist rules and action parsing, update check with a fake
  GitHub, report never contains a value or hint); shared 38 pass. Type check clean. Docs code
  references resolve; site builds and serves the same `install.sh`.
- Migration `0052_admin_setup_checklist` (additive) applied by the deploy's migration gate on t2
  (53 migrations); baseline regenerated and `db:baseline:check` passes.
- On t2 (real Coolify deploy of this branch):
  - Checklist showed 0 of 9 with the right reasons; "Mark done" stored and showed "1 finished
    step"; hide / untick / show through the API; a step that can be detected can't be ticked by hand
    (400); no session gets 403. "Check" opened Server Setup inside the dashboard.
  - Version card: "3 newer commits" with their titles from GitHub while t2 was behind, "Up to date"
    after the redeploy.
  - Diagnostic report: names, states and versions only (checked by eye and by test).
- `--doctor` on the test server: every container, last deploy, both certificates (89 days), health
  route, and a warning that Coolify has no domain. `--support-bundle --with-logs` wrote a 600 file,
  4 log sections, no secret-looking strings left.
- Found and fixed while testing: re-running the installer ignored `--branch` on an existing
  resource; with no terminal at all (cloud-init) the installer crashed opening `/dev/tty`.

## Kyle's answers (Dec 12)

- Checklist: keep all nine steps as they are.
- Update check: daily (was hourly), on by default; `FIRSTLINE_UPDATE_CHECK=off` turns it off.
- Mobile: the app's admin screen shows the same checklist (built before merging).
- Done or hidden: the checklist goes away; "Show the setup checklist again" in Server Setup (web)
  and at the bottom of the app's admin screen brings it back, also when every step is done.
- Ship: resolve the merge conflict, retest on the test server, merge to main.

## Ideas not built

- Ask for a Coolify dashboard address during install and set it, so "Secure Coolify" is mostly done
  by the installer. Needs Coolify's own settings flow (proxy config), not a database write.
- One-click update and in-app setting edits: belong with the on-demand admin tools plan (needs a
  Coolify token in the web app).
- Email/Telegram alert to admins when the doctor-style checks fail (certificate about to expire,
  disk low).
- A weekly "server health" message to admins through the staff bot.
