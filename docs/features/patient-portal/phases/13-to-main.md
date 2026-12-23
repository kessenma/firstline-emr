# Phase 13: onto `main` (lead)

On `patient-portal` itself, after every other phase is merged (Phase 12 may follow later: it
reaches phones only with a build). Pushes alone. Only in a turn Kyle started, after he says so.

Read: `feature-planning` skill → `references/multi-agent-runs.md` → "Getting the run's work onto
main"; `firstline-web-verify` → `references/proving-a-push-changed-nothing.md`.

## Checklist

- [ ] Merge `origin/main` into `patient-portal`; if `main` gained a migration meanwhile,
  regenerate this feature's migration after it (`firstline-web-verify` → Checks 3, "Two branches
  each added migration") and rerun the baseline check.
- [ ] Every check in `agents.md` → Checks, all DB suites, the Go checks, the docs build.
- [ ] Upgrade rehearsal: a database `main` built and seeded → apply → the synced-row proof of
  Phase 1 again (no synced row touched).
- [ ] With every mission on Telegram (the default), the recorded answers of Phase 0 and Phase 8 on `main` and on the
  branch are equal (the "Answers as on the base with the feature off" recipe).
- [ ] Deploy order: web first, then the notifications server (README → Edge cases "Lifecycle").
- [ ] After the deploy: `/portal` answers 404 for everyone (no mission switched); the staff chat sends as before; the
  notifications server's `/health` shows `patient_portal` ok.
- [ ] Docs deploy from `main`: confirm docs.firstline.care serves the new pages (grep
  `/admin/patient-portal/` for the country-rules heading and `/patients/portal/`), and that the
  in-app links on the live server open them.
- [ ] Update README → Tracking, `testing.md` (what Kyle tests), `log.md`.

## Done when

`main` holds the feature, with every mission still on Telegram; the live checks above pass; Kyle has the testing list.
