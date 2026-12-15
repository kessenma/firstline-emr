# Install test scripts

Scripts for testing the Firstline installer on a real server. The plan, the
scenarios and the safety rules are in
[`docs/features/easy-install-plan.md`](../../../docs/features/easy-install-plan.md)
("Test environment").

They run on your computer and drive the test server over SSH. The test server
must already run Coolify, and a wildcard DNS record (`*.testing.firstline.care`)
must point at it.

```sh
cp scripts/install/test/.env.example scripts/install/test/.env.local   # then fill it in

scripts/install/test/run.sh smoke          # hello-world behind Coolify's proxy, HTTPS check, cleanup
scripts/install/test/run.sh install        # the installer (once scripts/install/install.sh exists)

scripts/install/test/session.sh status     # open session, memory, leftover test containers
scripts/install/test/cleanup.sh            # remove test leftovers
scripts/install/test/session.sh end        # resume paused apps (run.sh does this itself)
```

- `run.sh` pauses the apps in `TEST_PAUSE_MATCH` with `docker stop` and starts
  the same containers again on exit, after cleanup. Pass `--keep` to leave
  everything up; then finish with `cleanup.sh` and `session.sh end`.
- `run.sh install` also turns on offline sync (PowerSync) at
  `https://<name>-sync.testing.firstline.care` with `install.sh --sync-domain`, and checks its
  `/probes/liveness` over HTTPS. `--no-sync` leaves it off.
- Each run uses a new hostname (`t<MMDDHHMM>.testing.firstline.care`) so the
  Let's Encrypt limit of 5 certificates per exact name per week is never hit.
  Keep it to about 20 test certificates a week: the 50 per week limit for
  `firstline.care` is shared with production.
- Logs go to `runs/` (gitignored), with secret-looking values masked.
- Requires `bash`, `ssh`, `dig`, `curl` and `openssl` on your computer.
