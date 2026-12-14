# Phase 7: read-only FHIR API

> Planned 2026-12-14 from a read of `openemr` at 4e8e709, checked against SMART App Launch 2.2.0
> (Backend Services) and Bulk Data Access 3.0.0. Kyle answered Q129–Q138 on 2026-12-14 (tenth
> round); Q134 and Q136 changed the plan (deletion records, Group export). Q139–Q141 carry
> defaults. Packages start after P7-0, and after the Phase 6 phase check.

**Read first: lines elsewhere that this plan changes** (updated in the same commit):

- **D18** said "SMART backend services on the existing oidc-provider. Admins register a client by
  pasting its public key." The `/api/oidc/*` endpoints are hand-written for the Zitadel sign-in;
  the library's own handler isn't mounted (RF1). The API gets its own token route next to the FHIR
  routes (RD2, Q129), and a client registers a pasted key set **or** a key set URL, because the
  spec requires servers to accept both (S2, RD4, Q130).
- **F16** said Firstline "already runs `oidc-provider` 9". Reworded: the package is configured,
  the endpoints are hand-written (RF1).
- **The outline** (`phase-4-to-7-outline.md` → Phase 7) is replaced by a pointer to this file.
  It said "rate limit per client; every call logged": calls are counted per client and hour, not
  one log row each (RD13, Q133).
- **This file's first draft** left out a `deleted` list (Q134) and Group export (Q136). Kyle
  said yes to both: records deleted outright are kept as content-free deletion records and listed
  in `_since` exports (RD18–RD20), and a mission can be exported as a FHIR Group (RD21).

---

An admin registers another system (a district reporting server, a research warehouse, a second
Firstline) under **Data exchange → API clients**: a name, its public key, the record types it may
read, and which patients (all, or chosen missions). That system then gets a five-minute token
with a signed request and reads Firstline over FHIR R4: one record by id, a patient's records by
type, changes since a time, or everything at once as NDJSON files (bulk `$export`), for the
whole server or one mission (a FHIR Group). It reads exactly what the FHIR file export holds,
through the same mappers. A "changes since" export also lists records deleted outright since
then, so a copy kept elsewhere can drop them. Nothing can be written. An admin can revoke a
client at any time; its next request fails.

- Depends on: Phase 2 (mappers, export-all job), Phase 4 (visits, vitals, labs, prescription rows
  in export). Phase 6 only for ordering (its phase check first). Not on Phase 3 or the phone.
- Read: README → F12, F13, F16, D7, D11, D12, D18, D19, Data model, Edge cases (Privacy);
  `fhir-mapping.md` → What moves, Ids and identifiers; `phase-6-auto-send.md` (house style, AD4
  leases); `apps/web/lib/fhir/export/{exportAll,sources,patientBundle}.ts`, `lib/fhir/ids.ts`,
  `lib/fhir/support.ts`, `lib/fhir/jobs/{types,registry,runner,files}.ts`;
  `apps/web/app/api/oidc/[...oidc]/route.ts`; `apps/web/proxy.ts`;
  `apps/web/lib/patient/chartAccess.ts`; `apps/web/lib/backup/tables.ts`; skill
  `firstline-web-verify`.
- Not in this phase: writes of any kind; SMART app launch (a person signing in through another
  app) and patient-facing access (README non-goals); `_include`, `_revinclude`, `_sort`, chained
  or `_has` searches; name or birth-date patient search; `_typeFilter`; POST kick-off (so no
  `patient` parameter, S5), `_elements`, `organizeOutputBy`, `includeAssociatedData`, partial
  manifests (each answers 400 unless `Prefer: handling=lenient`); `_history` and `vread` (no
  versions are kept); Groups other than missions, and creating or changing Groups; dynamic
  client registration; XML.

## Decisions from Kyle (tenth round, 2026-12-14)

| Q | Question | Decision |
|---|---|---|
| Q129 | Token route | Its own route (`/api/fhir/auth/token`); nothing shared with admin sign-in |
| Q130 | How a system gives its key | Pasted or as a key set URL (the standard requires both) |
| Q131 | Which patients a new client reads | Starts at chosen missions; "All patients" asks to confirm |
| Q132 | Staff names and care teams | Offered per client, unticked by default |
| Q133 | Record which patients each client read? | No: counts only, no patient ids |
| Q134 | Records deleted outright in "changes since" exports | **Yes, list them** (changed from the default): deletion records, RD18–RD20 |
| Q135 | How long bulk export files stay | 24 hours, or until the client deletes them |
| Q136 | Export one mission as a FHIR Group | **Yes, in Phase 7** (changed from the default): RD21 |
| Q137 | Rate limits | 300 requests a minute per client (bursts of 60), 30 sign-ins a minute, 1 export per client, 2 per server |
| Q138 | "What leaves your server" page | A row in the Phase 7 docs; Kyle reviews after |

## Spec facts this plan relies on

Fetched 2026-12-14. Anything a decision hinges on that isn't in this table is marked **verify**.

| # | Fact | Source |
|---|---|---|
| S1 | Backend Services: `client_credentials` with `client_assertion_type` `urn:ietf:params:oauth:client-assertion-type:jwt-bearer` and a signed `client_assertion`, form-encoded. The answer has `access_token`, `token_type` `bearer`, `expires_in`, `scope` (may differ from what was asked). `expires_in` SHOULD NOT exceed 300. Refresh tokens SHOULD NOT be issued. The server SHALL check the requested scope is within what the client was pre-authorized for | [backend-services](https://hl7.org/fhir/smart-app-launch/backend-services.html) (SMART 2.2.0) |
| S2 | Asymmetric client auth: servers SHALL accept a client's keys both as a **JWK Set URL** ("strongly preferred") and as a **JWK Set given directly**. Each JWK has `kty` and `kid`. Clients sign with `RS384` or `ES384`; the server SHALL validate at least one. JWT header `alg`, `kid`, `typ: JWT`, optional `jku` (must equal the registered URL, else fail). Claims `iss` = `sub` = `client_id`, `aud` = the token URL, `exp` at most 5 minutes ahead, `jti`; the server SHALL reject a `jti` seen before for that `iss` within the JWT lifetime. Key chosen by `kid` and `kty`; none or several → fail. Errors are `invalid_client`. A fetched key set SHALL NOT be cached longer than its `Cache-Control` allows | [client-confidential-asymmetric](https://hl7.org/fhir/smart-app-launch/client-confidential-asymmetric.html) |
| S3 | Scopes: `system/<Type>.<perms>` with perms an in-order subset of `cruds` (`.rs` = read + search). v1 `.read` means v2 `.rs`; a server SHOULD advertise `permission-v1`, SHOULD return v1 scopes when v1 was asked. Out-of-order or unknown suffixes MAY be ignored or rejected. `?param=value` suffixes narrow a scope (`permission-v2`) | [scopes-and-launch-context](https://hl7.org/fhir/smart-app-launch/scopes-and-launch-context.html) |
| S4 | Discovery: `[base]/.well-known/smart-configuration`, JSON whatever the `Accept`, absolute URLs. REQUIRED: `grant_types_supported`, `token_endpoint`, `capabilities`, `code_challenge_methods_supported` (`S256`, never `plain`). `token_endpoint_auth_methods_supported` and `scopes_supported` optional/recommended; `client-confidential-asymmetric` is the capability; `token_endpoint_auth_signing_alg_values_supported` lists `RS384`/`ES384` | [conformance](https://hl7.org/fhir/smart-app-launch/conformance.html), S2 page |
| S5 | Bulk Data 3.0.0 (STU 3, 2025-12-11; valid STU 2 servers are valid STU 3 servers): kick-off `GET [base]/$export`, `[base]/Patient/$export`, `[base]/Group/[id]/$export` (GET SHALL, POST MAY). Server-required params: `_outputFormat` (NDJSON; accept `application/fhir+ndjson`, `application/ndjson`, `ndjson`) and `_since`. `_type` optional; an unsupported param SHOULD get an OperationOutcome error unless `Prefer: handling=lenient`. `patient` is POST-only | [export](https://hl7.org/fhir/uv/bulkdata/STU3/en/export.html) |
| S6 | Kick-off answers 202 with `Content-Location` (status URL). Status: 202 while running (optional `X-Progress` under 100 characters, `Retry-After`); 200 with the manifest when done (`transactionTime`, `request`, `requiresAccessToken`, `output[{type,url,count}]`, `error[]`, optional `deleted[]`), `Expires` SHOULD be sent; 4xx/5xx with OperationOutcome on failure. A server MAY answer a second kick-off with 429 and `Retry-After`, and SHOULD answer too-frequent polling with 429. `DELETE` on the status URL cancels (202) | same |
| S7 | `transactionTime`: the export SHALL include matching resources changed up to it and SHOULD NOT include later changes. `deleted[]` SHOULD list removed resources when `_since` was given. Output files with `requiresAccessToken: true` need the same token; a server MAY limit status and files to the client that started the export. Files are served plain or gzip per `Accept-Encoding` | same |
| S8 | The CapabilityStatement SHALL reflect the bulk operations offered and SHOULD list exportable types | same, "Server Capability Documentation" |
| S9 | `deleted` (manifest, optional): "an array of deleted file items following the same structure as the output array". When `_since` is given it SHOULD hold NDJSON files whose every line is a Bundle of `type` `transaction` with one or more entries; each entry SHALL have `request.url` and `request.method`, and `request.method` SHALL be `DELETE` (example: `{"method": "DELETE", "url": "Patient/123"}`). The file items carry `type` `Bundle`. Without deletions or without `_since` the key MAY be left out or empty. A resource in `deleted` SHALL NOT also be in `output`. Same wording in Bulk Data 2.0.0 (STU 2) and 3.0.0 (STU 3) | [export](https://hl7.org/fhir/uv/bulkdata/STU3/en/export.html) → Response - Complete Status → `deleted`; [STU 2](https://hl7.org/fhir/uv/bulkdata/STU2/export.html) |
| S10 | Group level: `GET [base]/Group/[id]/$export` returns data of the Group's members; a server that offers it SHOULD support reading and searching Group resources; it SHOULD refuse Groups the client may not read (e.g. `system/Group.rs`) and SHALL apply its own business rules. How Groups are made is out of the guide's scope. With `_since`, a server MAY also return older resources of patients who joined the Group after `_since`, and SHOULD document whether it does | same page, "Endpoint - Group of Patients", `_since` |
| S11 | FHIR R4 RESTful API: a read of a deleted resource answers `410 Gone` when the server tracks deletions; servers that don't, treat it as unknown (404). Deletions show only in `_history` Bundles; a search returns `searchset` entries whose `search.mode` is `match`, `include` or `outcome`, so a search has no way to say "deleted" | [http](https://hl7.org/fhir/R4/http.html) → read, delete, history; [search](https://hl7.org/fhir/R4/search.html) |

## Who will read it (brief, not verified with any of them)

| Reader | What it needs | Covered by |
|---|---|---|
| OpenEMR | Nothing here: OpenEMR has no way to load data from another FHIR server (O2: no batch, no FHIR import screen). Firstline already sends to it (Phases 3, 6) | — |
| A district or national reporting system (DHIS2 behind middleware such as an OpenHIE mediator or FHIR pipeline tooling) | Periodic pulls of new and changed records for one area: patients, encounters, vitals, labs, problems | `_since` bulk export, mission scope (RD6) |
| A research or analytics warehouse | Everything once, then changes; NDJSON | bulk export, `_type`, `_since` |
| Another Firstline, HAPI, or a monitoring script | Read one patient's records by search | read, search by `patient`, paging |

DHIS2's own docs describe FHIR work through middleware (Apache Camel, the DHIS2 integration
toolkit), not a built-in FHIR client: **verify** with a real reader before promising one in docs.

## Findings (recon, December 2026)

| # | Finding | Where | Consequence |
|---|---|---|---|
| RF1 | `oidc-provider` 9.6 is a dependency and is configured, but `/api/oidc/*` is hand-written in one route (the library's Koa handler isn't mounted; `handleOidcRequest` in the lib only throws). The token branch serves `authorization_code` for one Zitadel client and checks that client first, for every grant type. Grant types advertised: `authorization_code`, `refresh_token` | `apps/web/lib/oidc-provider.ts`, `apps/web/app/api/oidc/[...oidc]/route.ts` | "Reuse the provider" would mean adding a branch to the admin sign-in path. The API gets its own token route (RD2) |
| RF2 | That route signs ID tokens with an RSA key made in process memory; access tokens are random strings stored in `oidc_access_tokens` with an expiry | same; `apps/web/db/schema/oidc.ts` | JWT access tokens signed by the app would need a shared key; opaque tokens in the database work across processes (RD3) |
| RF3 | `proxy.ts` sends every `/api/*` request on to its handler; only pages are gated by the public list. `/api/oidc` isn't on the list and works | `apps/web/proxy.ts` | The FHIR routes check their own bearer token. P7-0 still adds `/api/fhir` to `publicRoutes` with a comment like the video-call ones, so the intent is written down |
| RF4 | The chart rule is per staff member: admins and non-Doctor accounts open every chart; Doctors open charts in their specialty or on their care team. Helpers are `checkChartAccess`, `denyUnlessChartAccess`, `checkPatientAccess` (there is no `requireChartAccess`) | `packages/shared/src/care-team/chart-access.ts` (`evaluateChartAccess`), `apps/web/lib/patient/chartAccess.ts`, `chartAccessDb.ts`, `lib/clinical/access.ts` | A system client has no account type, specialty or care team. It gets its own scope: record types plus all patients or chosen missions (RD6) |
| RF5 | Export-all is a job step over 18 sources grouped by resource type, each read by keyset on its row id, mapped by the same mappers as the chart download, written as NDJSON to object storage. Sources take no filter (all patients, no time) | `lib/fhir/export/exportAll.ts`, `sources.ts` | Search and bulk reuse the sources once they take a filter (patients in scope, patient id, changed since/until) (RD7) |
| RF6 | Several resources have no row of their own: patient-row diagnosis and chief complaint (Condition), smoking/drinking/other drugs (Observation), care team (CareTeam), each visit's BMI (Observation), med-order lines without a uuid. Their ids are uuid v5 of `<owner id>:<field>`, which can't be reversed | `lib/fhir/ids.ts` (`patientFieldId`), `mappers/observation.ts` (`bmiObservationId`), `mappers/medOrder.ts` | Read by id needs a way to find the owner (RD8) |
| RF7 | `meta.lastUpdated` is the source row's `updated_at` (set by app code). The 8 tables send reads have an `updated_at` index (Phase 6); the 7 with a `patient_id` column each have an index leading with it; `patients` has a `mission_id` index | `mappers/common.ts` (`resourceMeta`), `db/baseline/schema.sql` | `_lastUpdated`, `_since` and search by patient are index reads. Clock skew between processes needs an overlap (RD10) |
| RF8 | Jobs advance only when something calls "step" (the admin page, or Phase 6's ticker for automatic sends). `claimJob` locks a job for `STEP_LOCK_MS` | `lib/fhir/jobs/runner.ts`, `types.ts` (`DEFAULT_STEP_BUDGET_MS` 8 000, `STEP_LOCK_MS` 20 000) | A bulk export has no admin page open: the client's status polls step it (RD9) |
| RF9 | Export files are deleted after `UPLOAD_RETENTION_DAYS` (7) by a sweep run on the next job list call; download links last 1 hour. `storageService` has `getSmallObject` (whole object in memory) and `getSignedUrl`, no streaming read | `lib/fhir/jobs/files.ts` (`sweepExpiredFiles`), `lib/storage/storage-service.ts` | API files stream through the app with the client's token (RD9); P7-C adds a streaming read |
| RF10 | Rate limits in the app today are in-memory maps per process (`lib/auth-db-helpers.ts`, `lib/setup/setupCode.ts`) or database counters (`lib/rx-access-gate.ts`). `express-rate-limit` is in `package.json` but not imported anywhere | grep, December 2026 | Per-client limits live in the database so two containers share them (RD12) |
| RF11 | `data_exchange_log` holds who, action, counts and a content-free detail; it has `user_id` and `connection_id`, no column for a system client. It is in backups; `fhir_jobs` too | `db/schema/dataExchange.ts`, `lib/backup/tables.ts` (`SERVER_ONLY_BACKUP_TABLES`) | P7-0 adds `api_client_id` to both. Client and token tables stay out of backups (RD14) |
| RF12 | The FHIR base for `meta.source` and `fullUrl` comes from `getServerBaseUrl()` (`NEXTAUTH_URL`, then `NEXT_PUBLIC_SITE_URL`); the OIDC issuer from `OIDC_ISSUER_URL` | `lib/org/serverUrl.ts`, `lib/oidc-provider.ts` | The API uses `getServerBaseUrl()` for its base, token URL and `aud`, so they match `meta.source` |
| RF13 | Admin sections: Data exchange already has panels and a `MissionSelect` component | `components/adminDashboard/sections/data-exchange/` | The API clients panel reuses `MissionSelect` and the panel pattern; no new section id |
| RF14 | `scripts/fhir-validate/validate.sh` runs the HL7 validator on JSON and NDJSON | `scripts/fhir-validate/README.md` | The CapabilityStatement and bulk files are checked with it (P7-E) |
| RF15 | Notes export as DocumentReference with the text inline (`attachment.data`), so no Binary resource is needed | `mappers/note.ts` | Matches S5's rule for patient documents in bulk output |
| RF16 | Hard deletes of rows the API serves, outside tests (grep of `.delete(<table>)` and `DELETE FROM`, December 2026): patients in 4 places (`app/api/admin/patients/delete` (Clear Test Data), `app/api/patient/[id]/delete`, `DELETE app/api/patient/[id]`, import undo `lib/fhir/import/undo.ts`); notes in 2 routes (`app/api/patient/notes/[id]`, `app/api/patient/[id]/notes/doctor-notes`) and import undo; visits and vitals/labs in import undo; list items in `deleteImportedListItems` (`lib/clinical/listItems.ts`, called by import undo); prescription lines in `writeRxItems` (`lib/rx/items.ts`, a line removed from an order); missions in `app/api/admin/POST/delete-mission`. Restore empties tables in destructive mode (`lib/backup/restoreService.ts`). No route deletes staff accounts, medicine orders, prescriptions or care-team rows (removed care-team members get `removed_at`; visits and readings removed in the app are soft) | listed paths | Each path writes deletion records in its own transaction (RD18). Restore stays a restore (RD10), not deletions |
| RF17 | Deleting a patient cascades in the database to its list items, notes, medicine orders, prescriptions and their lines, visits, readings and care-team rows; deleting a visit cascades to its readings. Deleting a mission sets `patients.mission_id` to null (the patients stay) | `db/baseline/schema.sql` (FKs) | A patient delete must record every resource of that patient, including derived ones (patient-row Conditions, social history, care team, BMI), before the cascade removes them. A mission delete leaves its patients in place with no mission |
| RF18 | One patient's resources, derived ones included, come from `loadPatientExportData` + `patientResources` (the chart download's code); export-all uses the same mappers | `lib/fhir/export/load.ts`, `patientBundle.ts` | The deletion helper diffs one patient's resource ids before and after the removal, in memory, so it never disagrees with what the API served (RD18) |

## Decisions

| # | Decision | Why | Rejected |
|---|---|---|---|
| RD1 | **Read-only, server to server, FHIR R4 JSON.** Base `<server>/api/fhir`. One catch-all route (`app/api/fhir/[[...path]]/route.ts`) and a pure router (`lib/fhir/api/router.ts`), like the OIDC route | D18; one place for auth, rate limit and counting; `$export` and `.well-known` paths need no special folders | A route folder per type (auth repeated in each) |
| RD2 | **Own token route `POST /api/fhir/auth/token`** for `client_credentials` with `private_key_jwt` only. It shares no code path with `/api/oidc/*` (Q129) | RF1: the OIDC route checks the Zitadel client first; a mistake there breaks admin sign-in | A branch in `/api/oidc/token`; mounting the library's Koa handler (a rewrite of admin sign-in) |
| RD3 | **Opaque tokens, stored hashed.** 32 random bytes, base64url; `fhir_api_tokens` keeps the SHA-256, client, granted scopes, expiry (300 s, S1). No refresh tokens. Every request reads the token and the client row: revoking or narrowing a client works at once | RF2; works across processes and restarts | JWT access tokens (shared signing key, no instant revocation) |
| RD4 | **Keys: a pasted JWK Set or a JWK Set URL** (S2 requires both; Q130). Pasted: a JWKS or one JWK, public parts only (a private member is refused with "paste the public key only"), each with `kid`; RSA ≥ 2048 bits or EC P-384. URL: HTTPS, the D12 address rules (no metadata or link-local; a private address needs the same explicit tick), 5 s timeout, 64 KB cap, cached per `Cache-Control` up to 1 hour, refetched once on an unknown `kid`. `alg` `RS384` or `ES384` only. Rotation: paste a set holding old and new keys, or update the hosted set | Spec; key rotation without an admin for URL clients | Paste only (the outline; not what the spec asks of servers) |
| RD5 | **Assertion checks** (S2): `iss` = `sub` = a known, unrevoked `client_id`; `aud` = the token URL exactly; `exp` in the future and at most 5 minutes ahead (60 s leeway for clocks); `jti` unseen for that client (`fhir_api_assertions`, unique, pruned after expiry); `jku`, if present, equal to the registered URL; one key by `kid` + `kty`. Every failure answers `invalid_client` with a short reason that names no key material | Spec; replay protection across processes | An in-memory `jti` cache (per process) |
| RD6 | **Who a client may read: its own scope, not the chart rule.** Each client has resource types (Q132) and patients: all, or chosen missions (patients whose `mission_id` is in the list; patients with no mission only under All). Checked in every query, by join, at request time. A patient moved out of a mission disappears from the client's reads at once | RF4: a system has no account type, specialty or care team. Missions are how organizations already split work (Phase 6 scope). A district reader must see only its district (Q131) | Treating a client as an admin (every chart); binding a client to a user and applying that user's rule (non-Doctor users see everything anyway, and deactivating the user would cut the feed silently) |
| RD7 | **Same data as the file export, same mappers.** Exported types come from `support.ts` rows with `fileExport` `yes`; no new column. `ExportSource.fetch` gains a filter (`ApiFilter`: patient ids, mission scope, since, until); export-all passes none and its output doesn't change (its tests are the check). Search and bulk both read sources | D11: one list of what moves; the API can't drift from the file export | A separate API mapper layer |
| RD8 | **Read by id.** Row-backed resources: look up by id in the source table, then the scope check. Derived ids (RF6): an in-process index from derived id to owner, built from patient and visit ids on first use and extended with rows created since on a miss (at most once a minute); a miss after that is 404. Med-order lines: JSON containment on `_id`/`id`, then the index. P7-0 measures the build on 10 000 seeded patients; over 300 ms means the lead switches to a server-only table filled the same way (**verify**) | Keeps derived ids readable without write hooks (Phase 6 AF5: 63 write calls) | A table written by every write path; a `uuid-ossp` expression index (an extension on every install) |
| RD9 | **Bulk export is a `fhir_jobs` row of a new kind, `api_export`, stepped by the client's status polls.** Each poll runs one step (5 s budget) and answers 202 with `X-Progress` and `Retry-After: 5`; the step is `createExportAllStep` over filtered sources, files under `fhir-api-export/<job>/`. Files are served by the app with the same token, only to the client that started the export (`requiresAccessToken: true`), streamed, gzip when asked. Kept 24 hours after done, or until the client's `DELETE` (Q135) | RF8, RF9; S6, S7; storage may not be reachable from outside | A worker process (F13); signed storage URLs as capability URLs (storage may be internal; a link in a log is a key) |
| RD10 | **Time.** `_lastUpdated` (`gt`, `ge`, `lt`, `le`, `eq` by day) and `_since`/`_until` compare the source row's `updated_at`. `transactionTime` = the kick-off time minus 10 minutes, so a slow transaction or another process's clock can't fall in the gap; clients re-receive at most 10 minutes of records. A `_since` before the last backup restore returns everything, with an information line in `error[]` | RF7; S7 SHALL include up to `transactionTime`; a restore puts old `updated_at` values back | Exact `transactionTime` (misses late commits) |
| RD11 | **Paging is keyset, not offset.** `_count` default 50, max 200. `next` links carry an opaque `_cursor` (source index + last id + a hash of the query); a cursor used with a different query is refused. Every page re-checks scope. No `total` | Stable under inserts and deletes; cheap | Offset paging (skips and repeats as rows change) |
| RD12 | **Rate limits in the database, per client.** A token bucket on the client row, moved by one `UPDATE … RETURNING` per request: 300 requests a minute, bursts of 60. Token route: 30 tokens a minute per client (counted from its `fhir_api_tokens` rows of the last minute), checked after the signature checks, so failed attempts by anyone else can't use up a client's budget. Bulk: one running export per client, two per server (429 + `Retry-After`, S6); status polls faster than every 2 s get 429. Answers carry `Retry-After` (Q137) | RF10: two containers share one limit; a burst of searches can't starve the clinic's own use | Per-process memory |
| RD13 | **What is logged (D19).** `data_exchange_log`: client registered, edited, key changed, revoked (by the admin); bulk export started, finished, failed, cancelled (by the client, with counts). Per request: one upsert into `fhir_api_usage` (client, hour, interaction, resource type: requests, resources returned, refused by reason). No patient ids or content anywhere; console lines carry the error class only (Q133) | A log row per request would flood `data_exchange_log`; admins still see who reads how much | One `data_exchange_log` row per request (the outline) |
| RD14 | **Backups.** `fhir_api_clients`, `fhir_api_tokens`, `fhir_api_assertions`, `fhir_api_usage` and `fhir_deleted_resources` are left out. A restore must not bring back a client revoked since, and tokens are short-lived anyway; on a new server the admin registers the clients again (their keys don't change). `fhir_jobs` stays in; a restore hook cancels `api_export` jobs and writes a `restore` row to `data_exchange_log` (RD10 reads it) | Same reasoning as `fhir_connections` (README) | Backing up clients (a revoked client could come back) |
| RD15 | **Off until set up.** While no unrevoked client exists, every `/api/fhir/*` path answers 404. No env var is needed (D12): the API uses the database and object storage already required by export-all; without storage, bulk answers 501 with an OperationOutcome and the rest works | D12; nothing new is exposed on installs that don't use it | A server setting switch (one more thing to forget) |
| RD16 | **Scope language.** Accepted: `system/<Type>.rs`, `.r`, `.s`, `system/*.rs` (and v1 `system/<Type>.read`, `system/*.read`, answered in v1 words, S3). Granted = asked ∩ registered. Write permissions and anything with `?` are dropped, never widened; nothing left → `invalid_scope`. Discovery lists `permission-v1`, `permission-v2`, `client-confidential-asymmetric` (**verify** that listing `permission-v2` while dropping `?` scopes is read as intended by real clients; if not, list v1 only) | S3; a client asking `Observation.rs?category=laboratory` must not get all observations | Ignoring the `?` part (would widen access) |
| RD17 | **Errors are FHIR-shaped and content-free.** OperationOutcome with a fixed message per case; a missing or out-of-scope record is 404 (the same as the chart routes, RF4); a type outside the token's scopes is 403; an expired or revoked token is 401 with `WWW-Authenticate: Bearer error="invalid_token"` | Doesn't reveal which patients exist outside scope | 403 for out-of-scope patients |
| RD18 | **Deletion records (Q134).** `fhir_deleted_resources` keeps, per resource the API served and that is deleted outright: resource type, FHIR id, patient id, the patient's mission at that moment, and when. No content, no names, no who. One helper (`lib/fhir/api/deletions.ts`) is called inside the deleting transaction on every path in RF16: it loads the patient's resources the way the chart download does (RF18), takes away the rows being deleted in memory (with the RF17 cascades), and records the ids that disappear, derived ones included (a patient's diagnosis Condition, a visit's BMI). Missions record their Location. Written always, whether or not a client exists, so a client registered later can still be told; kept a year (RD22) | Exactly what the API served is what is listed; one helper, one test per path; the delete and its record commit together | A database trigger (can't compute derived ids, fires inside restore); per-table hand-written id lists (drift from the mappers); recording only while a client exists (a client registered after a deletion would never hear of it) |
| RD19 | **`deleted[]` in `_since` exports (S9).** With `_since`, the manifest lists one NDJSON file per export (`<base>/bulk/<job>/deleted.ndjson`, item `type` `Bundle`): each line a `transaction` Bundle of up to 500 entries `{request: {method: "DELETE", url: "<Type>/<id>"}}`. Chosen: records with `_since` < `deleted_at` ≤ `transactionTime`, of the requested and granted types, in the client's scope (all patients; or the record's mission in the client's missions; Location by its own id; Group export: that mission only; Patient level: records with a patient). A type/id that is also in `output` (a backup restore brought it back) is left out of `deleted`. No `deleted` key without `_since` | Spec; the same time window as `output`, so nothing falls between two exports and at most the 10-minute overlap repeats | One Bundle per deletion (needlessly many lines) |
| RD20 | **Read and search with deletions (S11).** Read of a deleted id that is in the client's scope answers `410 Gone` (OperationOutcome, no content); out of scope or never seen: 404. Search with `_lastUpdated` doesn't report deletions: FHIR search has no entry kind for them, and `_history` needs versions Firstline doesn't keep. The CapabilityStatement and docs say: to follow deletions, use `$export` with `_since` | Spec-shaped; no history store | `_history` at type level with only delete entries (half a history interaction; clients expect versions) |
| RD21 | **A mission is a Group (Q136).** `Group/<mission id>`: `type` `person`, `actual` true, `name` the mission's name, `quantity` its patient count, no `member` list (thousands of entries; clients use `Group/<id>/$export?_type=Patient`). Read and search (`_id`, `name`, `_lastUpdated`) need `system/Group.rs`; only missions in the client's scope exist for it (all missions for All-patients clients). `GET /api/fhir/Group/<id>/$export` works like Patient level, limited to patients whose `mission_id` is that mission at each step. `_since` doesn't add older records of patients who joined the mission since (S10 MAY); the CapabilityStatement says so (Q141). A deleted mission: Group read 410, export 404 | Spec SHOULDs; missions are how organizations split work (RD6) | Member lists in the Group (size); a Group table (missions already are groups) |
| RD22 | **Deletion records are kept 365 days** (`DELETION_KEEP_DAYS`, Q139), then removed by the same bounded sweep as usage rows. A `_since` older than that gets an information line in `error[]` ("deletions before <date> are not listed; run an export without _since and replace your copy"). Not backed up; a restore doesn't remove them | Ids only, but a deleted patient's id shouldn't stay forever; a year covers any sane sync interval | Keeping them forever |

## Data model (P7-0)

`fhir_api_clients` (server-only, not backed up):

| Column | Notes |
|---|---|
| `id` | uuid; also the `client_id` the client uses |
| `name`, `contact` | shown to admins; `contact` free text (who runs it) |
| `jwks` | jsonb, the pasted public key set (null when `jwks_url` is used) |
| `jwks_url`, `allow_private_address` | RD4, D12 |
| `resource_types` | text array of allowed types (Q132) |
| `bulk_allowed` | boolean, default true |
| `patient_scope`, `mission_ids` | `all` or `missions`; jsonb array of mission ids |
| `rate_tokens`, `rate_at` | RD12 bucket |
| `created_by_id`, `created_at`, `updated_at` | |
| `revoked_at`, `revoked_by_id` | revoked rows stay listed (greyed) so the log still reads |
| `last_used_at`, `last_token_at` | for the admin list |

`fhir_api_tokens` (server-only): `token_hash` (primary key), `client_id` (cascade), `scopes`,
`expires_at`, `created_at`. Expired rows are deleted on the next token request (bounded batch).

`fhir_api_assertions` (server-only): `client_id`, `jti` (unique together), `expires_at`.

`fhir_api_usage` (server-only): `client_id` (cascade), `hour`, `interaction` (`token`, `read`,
`search`, `export`, `status`, `file`), `resource_type` (or `-`), `requests`, `resources`,
`refused` (jsonb counts by reason: `scope`, `rate`, `not_found`, `bad_request`). Unique on the
first four. Rows older than 90 days are deleted by the same bounded sweep.

`fhir_deleted_resources` (server-only, not backed up; RD18, RD22):

| Column | Notes |
|---|---|
| `id` | bigserial (keyset for the `deleted` file) |
| `resource_type`, `resource_id` | as the API served it (`resource_id` text: derived ids are uuids too, but keep it plain) |
| `patient_id` | uuid, no foreign key (the patient is gone); null for Location |
| `mission_id` | uuid, no foreign key: the patient's mission when deleted, or the mission itself for Location; null for a patient with no mission |
| `deleted_at` | timestamptz, default now(); index (`deleted_at`) and (`mission_id`, `deleted_at`) |

No unique key: a restore can bring an id back and a later delete records it again; the `deleted`
file dedupes by type and id.

Changes: `fhir_job_kind` gains `api_export`; `fhir_jobs.api_client_id` and
`data_exchange_log.api_client_id` (uuid, set null). **Verify** that adding the enum value works
inside the migration's transaction on the Postgres version in use.

Checklist (README → "Checklist for every new table"): migration and journal, baseline: yes.
`TABLE_COLUMN_MAPS` and restore: no for the five new tables (RD14, RD22; said in
`lib/backup/tables.ts`). The two new `api_client_id` columns stay out of the column maps
(their key points at a table that isn't backed up): a restored job or log row has no client. Sync rules, phone
schema, upload route: no. Patient delete cascade: nothing references patients (deletion records
keep the id without a key, on purpose). Seed: one demo client in the scratch e2e only, never in
`seed-demo.ts`. PDF: no. FHIR mapper: no (RD7). `support.ts`: no new column (RD7).

## Flows

**Token**

```
client: JWT {iss=sub=client_id, aud=<server>/api/fhir/auth/token, exp≤5 min, jti}, signed RS384/ES384
  → POST /api/fhir/auth/token (form): grant_type=client_credentials, scope=…, client_assertion_type, client_assertion
server: client known, not revoked → key by kid (+ jku rule) → verify signature, aud, exp
  → jti unused (insert) → token budget (30/min per client) → granted = asked ∩ registered (RD16)
  → nothing left: 400 invalid_scope  |  else store hash, 200 {access_token, token_type: "bearer",
    expires_in: 300, scope}; usage +1 (token); last_token_at
  failures: 400/401 invalid_client (reason without key material); usage refused +1
```

**Every FHIR request** (`requireApiClient` in `lib/fhir/api/guard.ts`)

```
Bearer token → hash → token row not expired → client row not revoked (same query)
  → rate bucket (one UPDATE … RETURNING) → 429 + Retry-After when empty
  → interaction allowed by granted ∩ current client scopes → else 403
  → handler with ApiFilter {patientScope, missionIds} → usage upsert (counts only)
```

**Read**: `GET /api/fhir/<Type>/<id>` → resolver (RD8) → owner patient in scope? → mapped
resource, `ETag`/`Last-Modified` from `updated_at` (no `vread`, no history) → else 404.

**Search**: `GET /api/fhir/<Type>?patient=<id>&_lastUpdated=ge2026-12-01&_count=50` → the type's
sources with the filter, keyset by source then id → `searchset` Bundle with `self` and `next`.

| Type | Search parameters |
|---|---|
| Patient | `_id`, `identifier` (record number, `<system>\|<value>`), `_lastUpdated` |
| Condition, AllergyIntolerance, MedicationRequest, Procedure, FamilyMemberHistory, Encounter, DocumentReference, CareTeam | `patient`, `_id`, `_lastUpdated` |
| Observation | `patient`, `category` (`vital-signs`, `laboratory`, `social-history`), `_id`, `_lastUpdated` |
| Organization, Location, Practitioner | `_id`, `_lastUpdated` (Location limited to scoped missions under a mission scope) |
| Group (missions, RD21) | `_id`, `name`, `_lastUpdated` (only missions in the client's scope) |

All also take `_count` and `_cursor`. An unknown parameter answers 400 with an OperationOutcome
naming it, unless `Prefer: handling=lenient` (then ignored and listed in an OperationOutcome
entry with `search.mode` `outcome`). Searches never list deleted records (RD20); a read of a
deleted id in scope answers 410.

**Bulk export** (`GET /api/fhir/$export`, `/api/fhir/Patient/$export`,
`/api/fhir/Group/<mission id>/$export`)

```
kick-off: bulk_allowed, scopes cover the requested types (_type ∩ allowed; none given = all allowed),
  _outputFormat ndjson variants, _since/_until valid, no other params (unless lenient)
  Group: system/Group.rs granted and the mission in the client's scope, else 404
  → one running per client, two per server, else 429 + Retry-After
  → fhir_jobs(api_export, options {level: system|patient|group, group?, types, since, until,
     scope snapshot of the client's missions}, transactionTime = now − 10 min)
  → 202, Content-Location: <base>/bulk/<job id>
status GET <base>/bulk/<job>: same client only (else 404)
  running → one step (5 s) → 202, X-Progress "Observation: 1 200 lines", Retry-After: 5
  done → 200 manifest {transactionTime, request, requiresAccessToken: true,
          output [{type, url: <base>/bulk/<job>/<Type>.ndjson, count}],
          deleted [{type: "Bundle", url: <base>/bulk/<job>/deleted.ndjson, count}] (only with _since),
          error [...]}, Expires
  failed → 500 OperationOutcome (content-free)
DELETE <base>/bulk/<job> → cancel or forget; files deleted → 202; later status → 404
file GET <base>/bulk/<job>/<Type>.ndjson: same client, token scopes cover the type
  → streamed from storage, gzip if Accept-Encoding allows
sweep (on any bulk request, bounded): files of api_export jobs done > 24 h ago, cancelled or failed
  → deleted; job keeps its counts. Deletion records > 365 days and usage rows > 90 days → deleted
```

The client's mission scope is read again on each step (a patient moved mid-export may be partly
in it). The kick-off records it in `options` only for the log. The `deleted` file is written by
the export's last step (RD19), after the output files, so it can leave out ids that are in them.

**Deleting** (every path in RF16, inside its transaction)

```
before the delete, same transaction:
  recordPatientDeletions(tx, patientId, removal {patient | listItemIds | noteIds | encounterIds
                                                 | observationIds | rxItemIds})
    → lock the patient row (FOR UPDATE: no child row can be added meanwhile)
    → load its resources as the chart download does (RF18), drafts left out
    → apply the removal in memory, cascades included (RF17) → ids that disappear
    → insert fhir_deleted_resources rows {type, id, patient, patient's mission, now}
  recordMissionDeletion(tx, missionId) → one Location row (its patients stay, mission cleared)
then the existing delete; both commit or neither
```

## Admin screen

A panel **API clients** in Data exchange, under the connection and automatic sending (P7-D):

- List: name, client id (copy), record types ("All 13" or a count), patients ("All" or
  mission names), bulk yes/no, last used, requests in 24 hours, refused in 24 hours, state
  (active, revoked).
- **Register a client**: name, contact; key: paste a JWK Set (or one JWK) or give its URL (with
  the private-address tick of D12); record types (checkboxes, Practitioner and CareTeam unticked,
  Q132; Group, meaning the client's missions as Groups, ticked); patients: chosen missions
  (`MissionSelect`, at least one) or All patients (asks to
  confirm: "This system will read every patient on this server"); bulk export on/off. Saving
  checks the key set (parses, has public keys only, `kid`s unique, sizes) or fetches the URL once.
- After saving: the client id, the FHIR base URL, the token URL (= the `aud` value), and a line
  pointing to the docs page. Shown again on the client's row.
- Edit: name, contact, record types, patients, bulk, key set or URL. Narrowing applies to the
  next request (RD3). Key shown only as `kid` list and a fingerprint hint (Kyle's rule: secrets
  as hints only; a public key isn't secret, but long blobs don't help anyone).
- **Revoke** (confirm naming the client): tokens deleted, running export cancelled, its files
  deleted. Revoked clients can't be re-enabled; register again.
- Deliberately not there: secrets of any kind (Firstline never holds a client's private key or a
  shared secret), per-patient grants, write access, showing tokens, dynamic registration,
  choosing fields, rate limit settings (constants).

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P7-0 | Contract: tables, types, scopes, router, filters, guard shape, capability builder, deletion records | lead | after the Phase 6 check | schema, migration, baseline, `lib/backup/tables.ts` comment, `apps/web/lib/fhir/api/{types,api,constants,scopes,rules,router,errors,capability,filter}.ts` and tests, `guard.ts` (token lookup + scope; rate and usage stubs), `deletions.ts` and its calls on every RF16 path (the routes, `listItems.ts`, `rx/items.ts`, `import/undo.ts`), `export/load.ts` (an optional executor), `export/exportAll.ts` + `sources.ts` (the filter, signature and queries), `app/api/fhir/[[...path]]/route.ts` + `lib/fhir/api/handlers.ts` (one slot per route kind, 501 until filled), `jobs/types.ts` + `registry.ts` (`api_export` slot), `proxy.ts` entry + test, a test helper inserting a token directly |
| P7-A | Token route, key sets, assertions, discovery | auth | after 0 | `lib/fhir/api/auth/**` (exports the token and discovery handlers; the lead wires them into `handlers.ts`), the D12 URL rules reused from `lib/fhir/remote/urlRules.ts` (`checkServerUrl`, `addressAllowed`; import, don't move) |
| P7-B | Read, search, paging, scope filter, derived-id index, metadata, Group read and search, 410 for deleted ids, rate limit, usage | read | after 0 | `lib/fhir/api/{read,search,resolve,derivedIndex,group,rate,usage,metadata}.ts` (exports the read, search and metadata handlers) |
| P7-C | Bulk export: system, Patient and Group level; the `deleted` file | bulk | after 0 | `lib/fhir/api/bulk/**` (exports the export, status, cancel and file handlers, and the `api_export` step), `lib/storage/storage-service.ts` (streaming read), `lib/backup/restoreService.ts` (cancel hook, restore log row) |
| P7-D | Admin API and panel | web UI | after 0 | `app/api/admin/data-exchange/api-clients/**`, `lib/fhir/api/admin.ts`, `components/adminDashboard/sections/data-exchange/ApiClients*.tsx`, `useApiClientsViewModel.ts`, `apiClientsApi.ts` |
| P7-E | Sample client and end-to-end | test infra | after A–D | `scripts/fhir-api-client/` (sample client), `scripts/openemr-test/e2e/phase-7.ts`, `phase-7-test-install.sh`; reports for `testing.md` |
| P7-F | Docs | docs | with E | `openemr/api.mdx`, status row, shots `fhirapi-*` (`docs-section.md` → Phase 7) |

A, B, C and D at once (four workers). B and C test with tokens inserted by the P7-0 helper, so
neither waits for A. E after all four merge; F with E.

### P7-0 · Contract (lead)

- [x] Schema in `db/schema/dataExchange.ts` and one migration (the API clients migration): the
  five tables, `api_export`, the two `api_client_id` columns. Baseline; `db:check`; journal.
- [x] `api/types.ts` (shared shapes: `ApiClient`, `ApiScope`, `GrantedScopes`, `ApiInteraction`,
  `ApiFilter`, `PatientScope`, `ApiError` codes, `DeletedResource`, `ExportLevel`) and
  `api/api.ts` (route shapes: `TokenRequest`/`TokenResponse`, `SmartConfiguration`,
  `BulkManifest` with `deleted`, `DeletedBundle`, admin `ApiClientView`, `ApiClientRequest`,
  `GroupResource`). Shapes only.
- [x] `api/constants.ts`: `TOKEN_TTL_S` 300, `ASSERTION_MAX_S` 300, `CLOCK_LEEWAY_S` 60,
  `ALGS` [`RS384`, `ES384`], `RSA_MIN_BITS` 2048, `JWKS_FETCH_MS` 5 000, `JWKS_MAX_BYTES` 65 536,
  `JWKS_CACHE_MAX_S` 3 600, `PAGE_DEFAULT` 50, `PAGE_MAX` 200, `RATE_PER_MIN` 300,
  `RATE_BURST` 60, `TOKEN_RATE_PER_MIN` 30, `BULK_PER_CLIENT` 1, `BULK_PER_SERVER` 2,
  `BULK_STEP_MS` 5 000, `BULK_RETRY_AFTER_S` 5, `POLL_MIN_S` 2, `BULK_KEEP_H` 24,
  `TRANSACTION_OVERLAP_MS` 10 min, `USAGE_KEEP_DAYS` 90, `DELETION_KEEP_DAYS` 365,
  `DELETED_PER_BUNDLE` 500.
- [x] `api/scopes.ts` (pure, tested): parse v1 and v2, drop write and `?` scopes, intersect with
  the client's types, answer in the words asked (S3, RD16).
- [x] `api/rules.ts` (pure, tested): rate bucket math (RD12), token expiry and assertion `exp`
  window (RD5), `_since`/`_until` window and `transactionTime` (RD10, RD22), which deletion
  records a client may see (RD19), `deleted` Bundles and manifest items (S9).
- [x] `api/router.ts` (pure, tested): path + method → `{ kind: token | discovery | metadata | read
  | search | export | status | cancel | file, type?, id?, job?, file?, level? }`; unknown → 404.
- [x] `api/capability.ts` (pure, tested): the CapabilityStatement from `SUPPORT` rows with
  `fileExport` `yes` plus Group, the search table above, `$export` at system, Patient and Group
  level, `instantiates` the Bulk Data server statement (canonical: **verify**), `security.service`
  SMART-on-FHIR, JSON only, a line on deletions (RD20) and on Group `_since` (RD21). Validated with
  `scripts/fhir-validate/validate.sh`.
- [x] `api/filter.ts` and `ExportSource.fetch(after, limit, ctx, filter?)`, with the queries:
  patient ids, mission scope (join on `patients.mission_id`; Location by scoped missions), since
  and until on `updated_at`. Export-all passes no filter; its tests unchanged and passing; a DB
  test that filtered output is the matching subset of unfiltered output. B and C both build on it.
- [x] `app/api/fhir/[[...path]]/route.ts` and `api/handlers.ts`: the router's kinds mapped to
  handler slots that answer 501 until a package's handler is wired in at its merge (the
  `StepRegistry` pattern), and 404 for everything while no client exists (RD15).
- [x] `api/guard.ts`: `requireApiClient(request, interaction, type)` with token lookup and scope
  check; rate and usage as no-op hooks P7-B fills. Test helper `insertTestToken(db, client,
  scopes)`.
- [x] `jobs/types.ts` `FHIR_JOB_KINDS` + `registry.ts` `apiExport?` slot (absent = kind not
  creatable).
- [x] `proxy.ts`: `/api/fhir` in `publicRoutes` with a comment ("server-to-server; each request
  checks its own bearer token, see app/api/fhir/").
- [x] `api/deletions.ts` (RD18): `recordPatientDeletions(tx, patientId, removal)`,
  `recordMissionDeletion(tx, missionId)`, the pure diff (`deletedResourceIds`) with unit tests;
  called inside the transaction of every RF16 path (Clear Test Data, both patient delete routes,
  both note delete routes, mission delete, `deleteImportedListItems`, `writeRxItems`, import
  undo). A DB test per path (env-gated, `DELETIONS_TEST_DATABASE_URL`) that the path writes the
  expected rows and nothing for drafts.
- [x] `lib/backup/tables.ts`: says the five tables stay out of backups, and why.
- [x] Derived-id index timing on 10 000 seeded patients (RD8), written in the log.
- Done on `openemr-p7-contract` (2026-12-14). Notes for the packages:
  - `ExportAllDeps.filterFor(job)` (read at every step) rather than a fixed filter, so a narrowed
    client applies mid-export (P7-C).
  - Deletion helpers: `recordPatientDeletions`, `snapshotPatient` + `recordFromSnapshot` (when the
    deleted rows are known only after the delete), `deletePatientRecorded`, `deleteNoteRecorded`,
    `deleteMissionRecorded`. A deleted mission is recorded as its Location only; P7-B answers 410
    for `Group/<id>` from that record. `deletions.paths.test.ts` fails on any new hard delete of a
    served table outside the helpers.
  - Guard hooks `guardHooks.rate` / `guardHooks.usage` are empty until P7-B; handlers are wired
    into `API_HANDLERS` by the lead at each merge.
  - Derived-id index (RD8) on 10 000 made-up patients and 20 000 visits (80 000 entries): 54–60 ms
    per build on this Mac (5 runs: read 4–8 ms, derive 49–53 ms), well under 300 ms: keep the
    in-process index.
  - CapabilityStatement: HL7 validator 0 errors, 1 warning (dom-6 narrative, expected).
- **Done when:** merged; a scratch DB from baseline has the tables; a DB migrated from `openemr`
  HEAD has no client and every `/api/fhir/*` path answers 404; export-all output byte-identical
  to before on the seed; web types at baseline; tests pass.

### P7-A · Token route, key sets, assertions, discovery

- [ ] Key set parsing (JWKS or one JWK; public members only; `kid` unique; RSA ≥ 2048, EC
  P-384) with node `crypto.createPublicKey({ format: "jwk" })`; signature check with the
  existing `jsonwebtoken` (`algorithms: ["RS384", "ES384"]`). No new dependency.
- [ ] JWKS URL fetch: D12 rules, timeout, size cap, `Cache-Control` (S2), one refetch on an
  unknown `kid`; per-process cache.
- [ ] Token route per the Token flow; `jti` insert; expired tokens and assertions pruned in small
  batches; usage rows for tokens.
- [ ] `GET /api/fhir/.well-known/smart-configuration` (S4): `token_endpoint`,
  `grant_types_supported` [`client_credentials`], `token_endpoint_auth_methods_supported`
  [`private_key_jwt`], `token_endpoint_auth_signing_alg_values_supported`, `scopes_supported`
  (`system/*.rs` and the per-type list), `capabilities`, `code_challenge_methods_supported`
  [`S256`] (required field even with no authorization endpoint: **verify** a validator accepts
  it).
- [ ] Tests: every RD5 failure answers `invalid_client`; replayed `jti`; wrong `aud`; `exp` too
  far; unknown `kid`; RS256 refused; `jku` mismatch; key rotation (set with two keys, old then
  new); revoked client; scope intersection and v1 wording; a private key pasted is refused.
- **Done when:** the tests pass; a token from the route works with P7-0's guard.

### P7-B · Read, search, paging, scope filter, derived-id index, metadata, rate limit, usage

- [ ] Read by id (RD8), search per the table, `_lastUpdated` prefixes, `_count`, keyset `_cursor`
  (RD11), `searchset` Bundles with `self` and `next`, `Prefer: handling=lenient`.
- [ ] Group read and search over missions in the client's scope (RD21); read of a recorded
  deletion in scope answers 410, otherwise 404 (RD20).
- [ ] `GET /api/fhir/metadata` (P7-0's builder; no token needed, 404 while off, RD15).
- [ ] Rate bucket (RD12) and usage upsert (RD13) in the guard hooks.
- [ ] Tests (scratch DB): a mission-scoped client never sees a patient of another mission, by
  read, search or derived id; moving a patient out of the mission hides it at once; revoked →
  401; type outside scopes → 403; derived ids (diagnosis, smoking, care team, BMI, a med-order
  line without uuid) readable; paging through 3 pages returns each row once while rows are added;
  `_lastUpdated` boundaries; entered-in-error rows present with that status; drafts never; 429
  with `Retry-After` past the burst; no patient name in the server log while running the tests.
- **Done when:** the tests pass; each read and search result validates with the HL7 validator.

### P7-C · Bulk export

- [ ] Kick-off (system, Patient and Group level), status, cancel, files per the flow; one per
  client, two per server; `transactionTime` with the overlap (RD10); `error[]` lines; `Expires`.
- [ ] `api_export` step: `createExportAllStep` over filtered sources, `_type`, `_since`,
  `_until`; files under `fhir-api-export/<job>/`; counts on the job; log rows (RD13).
- [ ] The `deleted` file (RD19, S9) with P7-0's rules: written last, ids already in `output`
  left out; the RD22 information line for a `_since` older than the kept records.
- [ ] Streaming read in `storage-service.ts`; gzip on `Accept-Encoding`.
- [ ] Sweep (24 h, cancelled, failed, orphaned prefixes older than 24 h after a restore).
- [ ] Restore hook: running `api_export` jobs cancelled, files deleted, a `restore` log row;
  `_since` before it returns everything plus an information line.
- [ ] Tests: two kick-offs → 429; another client's status or file → 404; polls step the job to
  done; `_since` returns only changed rows plus the overlap; revoked mid-export → next poll 401
  and files gone; cancel; storage missing → 501; a patient deleted after `_since` is in
  `deleted` (with its records) and not in `output`; a Group export never holds another mission's
  patient or deletion.
- **Done when:** the tests pass; an export of the seed validates line by line.

### P7-D · Admin API and panel

- [ ] Routes: list, create, update, revoke (admin only, 401/403, a route test); key set checked
  or URL fetched once on save; log rows (RD13).
- [ ] Panel per the Admin screen above (View + ViewModel like the other panels; `MissionSelect`
  reused); usage counts from `fhir_api_usage`.
- [ ] Browser pass on a scratch stack, light and dark, as admin and as non-admin (403).
- **Done when:** an admin registers a mission-scoped client with a pasted key, sees its id and
  URLs, edits its types, revokes it, and sees the log lines.

### P7-E · Sample client and end-to-end

- [ ] `scripts/fhir-api-client/`: a small Bun script with no dependencies beyond the repo's:
  make a key pair (ES384 and RS384) and print the public JWKS; get a token; read a patient's
  problems; search with paging; run a bulk export with `_since`; write files to a folder. README
  with the commands. Keys only under the scratch folder.
- [ ] `phase-7.ts` against a scratch stack: register (through the admin route) one mission-scoped
  and one all-patients client; the Done-when list below; the HL7 validator on `metadata`, one
  search Bundle and every export file; a grep of the dev server log for the seed's made-up names
  (none).
- [ ] Try one outside client too, if it runs without accounts (for example SMART's open-source
  bulk data client): **verify** which one; note the result in `testing.md`.
- [ ] Rerun `phase-1.ts` … `phase-6.ts`.
- [ ] `phase-7-test-install.sh` against the test install over HTTPS.
- **Done when:** `phase-7.ts` passes twice in a row locally and once on the test install.

### P7-F · Docs

- [x] `openemr/api.mdx` (Developers; may carry code): registering a client, the key, getting a
  token, what can be read (links to `what-moves`), search parameters, bulk export, limits, what
  it doesn't do. `<Source path="apps/web/lib/fhir/api/capability.ts" />`.
- [x] Status row "Read Firstline data from another system (FHIR API)" → Being built; the lead
  flips it at the phase check. A link from `about/how-it-works`.
- [x] `leadership/data-and-privacy.mdx`: a row for registered API clients (Q138); before/after in
  `questions.md` → Wording.
- [x] Admin data-exchange page: the API clients panel. Shots `fhirapi-*` from the seeded stack.
- Done on `openemr-p7-docs` (P7-F): also the IT admin guide's "Letting another system read from
  Firstline", backups (not backed up; a restore stops API exports) and the security checklist
  (nothing to set, 404 until a client exists). Shots `fhirapi-01…05`, `dataex-02`. Q151 (staff
  names as text on records) asked.
- **Done when:** code-refs, shots and docs build pass; no dead internal links.

## Phase check (lead)

- [ ] Web types at baseline, web tests, shared tests, DB suites on scratch DBs; `db:check`,
  `db:baseline:check`; commitlint.
- [ ] A DB migrated from `openemr` HEAD with seed data: no client, `/api/fhir/*` 404, export-all
  unchanged.
- [ ] `phase-7.ts` twice locally, then `phase-1` … `phase-6`.
- [ ] Deploy to the test install, `SOURCE_COMMIT` equal to HEAD, seed; `phase-7-test-install.sh`
  once over HTTPS, from this Mac (a real outside caller).
- [ ] Two web containers (deploy overlap on the test install): a client polling an export across
  the redeploy finishes it; rate limit shared (burst counted once).
- [ ] Browser pass on the test install, light and dark, admin, non-admin and signed out.
- [ ] No server log line holds a made-up patient name, a token or a key during the run.
- [ ] Every edge case below has a test or a `testing.md` line; the lead adds them to the README.
- [ ] Tell Kyle: the privacy row (Q138) is published for his review; which reader was tried.

## Done when

- The sample client gets a token with a signed JWT and reads a patient's problems; a second page
  of a search works; a bulk export with `_since` returns only what changed (plus the overlap).
- A mission-scoped client never receives a patient from another mission, by any route.
- A revoked client gets 401 on its next request, and its export files are gone.
- A `_since` export after a patient was deleted lists that patient and its records under
  `deleted`; a mission's Group export holds only that mission's patients.
- `metadata`, a search Bundle and every bulk file validate with the HL7 validator.
- Deploying this phase exposes nothing until an admin registers a client.

## Edge cases for the README (lead adds them in the commits that handle them)

| Theme | Case | Handling | Package |
|---|---|---|---|
| Identity, keys | Pasted key set includes a private key | Refused at save: "Paste the public key only" | D |
| | Client rotates keys | Set with old and new `kid`s; or the hosted set changes (refetch on unknown `kid`) | A |
| | Two keys with the same `kid` | Refused at save; for URLs, a token request fails `invalid_client` | A |
| | Key set URL unreachable or slow | `invalid_client` "couldn't fetch the key set"; cached keys used only within their `Cache-Control` time | A |
| | Server address changes | `aud` and URLs change; clients get `invalid_client` with the expected `aud`; docs say so | A, F |
| | Same JWT sent twice | Second refused (`jti`), across containers | A |
| | Client clock off by over a minute | `invalid_client` "check the clock" | A |
| Scopes | Asks for a type it wasn't given | Not granted; if nothing is left, `invalid_scope` | A |
| | Asks `Observation.rs?category=laboratory` | Dropped, never widened (RD16) | A |
| | Asks write scopes | Not granted | A |
| | Admin narrows types while a token is live | Next request checks the client row; 403 for the removed type | B |
| | Practitioner and CareTeam | Off unless ticked (Q132) | D |
| Patients | Patient in another mission | 404 on read; absent from search and bulk | B, C |
| | Patient moves mission mid-export | Steps after the move follow the new mission; partial records possible; documented | C |
| | Patient with no mission | Only for All-patients clients | B |
| Groups | Group of a mission outside the client's scope | 404 on read, search and `$export` | B, C |
| | Patient moves into a mission after `_since` | Group `_since` export returns only its records changed since (S10 MAY not taken; documented in the CapabilityStatement, Q141) | C, F |
| Revocation | Revoked during a search | Next page 401 | B |
| | Revoked mid-export | Job cancelled, files deleted, next poll 401 | C |
| | Revoked client re-registered | New client id; old tokens never work again | D |
| Removed records | Item entered in error | Present with that status (as in files) | B |
| | Patient, note, list item, visit or reading deleted outright; prescription line removed | Deletion records written in the deleting transaction (RD18), derived records and cascades included; read 410 in scope; listed in `deleted` of later `_since` exports; absent from search (RD20) | 0, B, C |
| | Mission deleted | Location (and its Group) recorded as deleted; its patients stay with no mission, so they leave a mission-scoped client's view without a deletion (Q141) | 0, C |
| | Deleted during an export | Deletions up to `transactionTime` are in this export's `deleted`; later ones in the next export's (its `_since` is this `transactionTime`). A record read before its deletion is in `output` now and in `deleted` next time | C |
| | Deleted, then brought back by a backup restore | Left out of `deleted` when it is in `output` (S9); a `_since` before the restore returns everything with a note (RD10) | C |
| | Record that disappears without a delete (diagnosis or smoking cleared, last care-team member removed, staff deactivated, medicine-order line removed) | Not listed in `deleted` (nothing was deleted outright); docs say a copy should run a full export now and then (Q140) | C, F |
| | `_since` older than the kept deletion records (365 days) | Information line in `error[]`: run a full export and replace the copy (RD22, Q139) | C |
| | Draft note | Never | B |
| Paging and time | Rows added between pages | Keyset: no repeats; a new row may land on a page already read; use `_lastUpdated` to catch up | B |
| | Cursor reused with another query | 400 | B |
| | A slow transaction commits after `transactionTime` | The 10-minute overlap re-sends it next time (RD10) | C |
| | Backup restored | API exports cancelled; a later `_since` before the restore returns everything with a note | C |
| Rate limits | Burst over the limit | 429 + `Retry-After`; counted as refused | B |
| | Second export while one runs | 429 + `Retry-After` (S6) | C |
| | Polling every second | 429 + `Retry-After` | C |
| Logging, privacy | Any error | OperationOutcome with a fixed message; console: class name only | all |
| | Who read what | Counts per client, hour, interaction and type; no patient ids (Q133) | B |
| | Files in storage | Under the job's prefix; deleted after 24 h, on DELETE, revoke or failure | C |
| Lifecycle | No clients registered | Every `/api/fhir/*` path 404 (RD15) | 0 |
| | No object storage | Bulk 501; read and search work | C |
| | Two web containers | Tokens, `jti`, buckets and job locks are rows; JWKS cache per process within `Cache-Control` | A–C |
| | Restore onto a new server | No clients (not backed up); the admin registers them again with the same keys | D, F |

## Open questions (in questions.md)

Q129–Q138 are answered (top of this file). New ones:

| # | Question | Default being used | Needed by |
|---|---|---|---|
| Q139 | How long deletion records (type, id, patient id, mission, time; no content) are kept | 365 days; a `_since` older than that gets a note to run a full export | P7-C |
| Q140 | Records that disappear without being deleted (a cleared diagnosis or smoking answer, a care team's last member removed, a staff account deactivated, a medicine-order line removed): list them under `deleted` too? | No, only records deleted outright; docs say a copy should run a full export now and then | P7-C |
| Q141 | Patients moving between missions, for a mission-scoped client or a Group export: tell the client? | No: a patient who leaves a mission isn't listed as deleted, and one who joins sends only records changed since `_since`; documented. A full Group export now and then catches both | P7-C |
| Q151 | Records name staff as text (author, recorder, prescriber) even when Staff isn't ticked (Q132): keep? | Yes, as in the file export; docs and the privacy row say so | Phase check |

---
