# Sample client for the FHIR API

A small client for Firstline's read-only FHIR API (SMART Backend Services and Bulk Data), in
TypeScript with nothing but `node:crypto` and `fetch`. Use it to try the API, or read
`client.ts` as an example for your own system. `scripts/openemr-test/e2e/phase-7.ts` drives the
API end to end with it.

## Steps

1. Make a key pair. The private key stays in `.keys/` next to this file (git-ignored, readable
   only by you); the command prints the public key set to paste:

   ```sh
   bun scripts/fhir-api-client/cli.ts keygen            # ES384 (EC P-384)
   bun scripts/fhir-api-client/cli.ts keygen --alg RS384 --force
   ```

2. In Firstline: **Admin → Data exchange → API clients → Register a client**. Paste the public key
   set, choose the record types and patients, and save. Note the client id and the FHIR base URL
   it shows.

3. Set them and get a token (the client signs a short-lived assertion with the private key and
   asks the token URL named in `<base>/.well-known/smart-configuration`):

   ```sh
   export FHIR_BASE=https://<your server>/api/fhir FHIR_CLIENT_ID=<client id>
   bun scripts/fhir-api-client/cli.ts token
   ```

4. Read a patient's problems, search with paging, run a bulk export:

   ```sh
   bun scripts/fhir-api-client/cli.ts problems <patient id>
   bun scripts/fhir-api-client/cli.ts search Condition patient=<patient id> _count=10
   bun scripts/fhir-api-client/cli.ts export --type Patient,Condition --out ./export-1
   bun scripts/fhir-api-client/cli.ts export --group <mission id> --since 2026-12-01T00:00:00Z
   ```

   `export` polls until the export is ready and writes the `output`, `deleted` (only with
   `--since`) and `error` files to the folder. Without `--group` or `--patients` it is a
   system-level export.

## Settings

| Variable | What |
|---|---|
| `FHIR_BASE` | `<server>/api/fhir` |
| `FHIR_CLIENT_ID` | the client id Firstline shows after registering |
| `FHIR_CLIENT_DIR` | where the key lives (default `scripts/fhir-api-client/.keys`) |

## Good to know

- Tokens last 5 minutes; the client asks for a new one when needed. There is no refresh token.
- Every assertion has a new `jti`; one sent twice is refused.
- Searches return 50 records a page by default (`_count` up to 200); follow the `next` link.
- A deleted record answers `410 Gone` on read. To follow deletions, run exports with `_since`
  and read the `deleted` files.
- Too many requests answer `429` with `Retry-After` (error `rate_limited` from the token URL,
  issue code `throttled` elsewhere); wait that many seconds.
