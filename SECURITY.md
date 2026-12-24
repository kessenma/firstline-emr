# Security Policy

## Reporting a vulnerability

Please do **not** open a public issue for security vulnerabilities.

Report privately through [GitHub Security Advisories](../../security/advisories/new).
Expect an initial response within a few days.

## Updating components with known problems

When a component Firstline depends on has a published vulnerability, we aim to release an update
within these limits, counted from when the fix is available upstream (severity as the advisory
rates it):

- Critical: 7 days
- High: 30 days
- Medium and low: 90 days

Dependabot opens grouped update requests weekly. Self-hosted servers get the update when they
[update](https://docs.firstline.care/self-hosting/updating/).

## Scope and status

Firstline EMR is pre-production software. It has not undergone a third-party
security audit, and it is **not** certified for HIPAA, GDPR, or any other
regulatory regime. Do not deploy it with real patient data without performing
your own security review and putting the appropriate legal and administrative
safeguards in place.

## Running it safely

- Generate every secret yourself. Never reuse a value from any example file.
  `openssl rand -base64 48` for signing keys, `openssl rand -hex 32` for API keys.
- Keep PostgreSQL off the public internet. Bind it to a private network.
- Terminate TLS in front of every service. Several compose files assume a
  reverse proxy is doing this.
- Rotate the JWT signing keys (`JWT_SECRET`, `NEXTAUTH_SECRET`, PowerSync keys)
  on any suspicion of exposure. Rotating invalidates all issued tokens.
