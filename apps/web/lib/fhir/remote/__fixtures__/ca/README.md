Made-up public certificates for `caCert.test.ts` (no private keys; the keys were thrown away
after signing). `.crt`, because the repo ignores `*.pem`.

- `ca.crt`: a CA (CA:TRUE), valid 2026-12-01 to 2036-12-01.
- `leaf.crt`: a server certificate (CA:FALSE) issued by `ca.crt`.
- `expired-ca.crt`: a CA that expired on 2021-01-01.
- `self-signed-server.crt`: a self-signed server certificate for `localhost` that marks itself CA:TRUE.
