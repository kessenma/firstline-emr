- 2026-12-14: The web app signs the ID tokens it gives Zitadel with one stored key, published at `/api/oidc/jwks`. (82fb2c38)
- 2026-12-14: Backups that include authentication carry that signing key. (67ec4c38)
- 2026-03-18: Staff sign in with a second step from an authenticator app. (Fajr EMR)
- 2026-01-26: A Zitadel sign-in service guards the admin tools, with the web app as its sign-in provider. (Fajr EMR)
- 2025-07-07: Staff can sign in with a passkey. (Fajr EMR)

Entries before November 2026 come from dated migration names and from the predecessor projects MedFlow and Fajr EMR: the public repository's git history starts on 2026-11-16.
