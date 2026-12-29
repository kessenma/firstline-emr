# What Firstline has today for exchanging patients

Read from `origin/main` at `0a37cef0` (2026-12-29). The OpenEMR plan is
`docs/features/openemr-compatibility/README.md`; its user docs are at
https://docs.firstline.care/openemr/.

## The parts, and how tied each is to OpenEMR

| Part | What it does today | Where | Tied to OpenEMR? |
|---|---|---|---|
| FHIR mappers (out) | Firstline rows → FHIR R4: Patient, Condition, AllergyIntolerance, MedicationRequest/Statement, Procedure, FamilyMemberHistory, Encounter, Observation, DocumentReference, CareTeam | `apps/web/lib/fhir/mappers/` | No. Plain R4. |
| File export | One chart or every chart as a FHIR bundle / NDJSON | `apps/web/lib/fhir/export/` (3 of 11 files mention OpenEMR) | No |
| Import mapper | Incoming resource → a write intent, a skip with a reason, or "not taken". Pure function | `apps/web/lib/fhir/import/mapResource.ts`, `import/mappers/` | Mostly no. Accepts OpenEMR's ICD-10 OID as well as the standard system; keeps identifiers typed `MR`, `PT`, `PI` only (`KEPT_IDENTIFIER_TYPES`) |
| Import run | Preview, report, undo, no duplicates on a rerun (`external_identifiers`) | `apps/web/lib/fhir/import/` | No |
| Discovery | Reads `/metadata` and `.well-known/smart-configuration`; every endpoint must sit on the base URL's origin | `apps/web/lib/fhir/remote/discovery.ts` | Partly: `sendSupport()` has an OpenEMR version rule; other software passes when metadata lists `create` on Patient |
| Connect | Generates an RS384 key pair, then **registers two clients through the server's dynamic registration endpoint** | `remote/connection.ts` (`prepareConnection`), `remote/register.ts` | **Yes.** Connect refuses a server with no `registration_endpoint`, and its error text names an OpenEMR setting |
| Pull | SMART Backend Services token (`client_credentials` + RS384 signed assertion), then **system-level `GET [base]/$export`**, polled; medicines fetched per patient because OpenEMR's export leaves them out | `remote/auth.ts`, `remote/keys.ts`, `remote/client.ts`, `apps/web/lib/fhir/pull/` | Partly: no Group-level export, RS384 only, the per-patient medicines workaround is an OpenEMR quirk |
| Send | Authorization code + PKCE once, refresh token after; one resource per request in dependency order; read back after each write | `remote/auth.ts`, `apps/web/lib/fhir/send/` (14 of 20 files mention OpenEMR) | **Yes, heavily.** Create answers are read with OpenEMR's own keys (`uuid`, `pid`, `eid`); notes, surgeries and prescriptions go through **OpenEMR's own non-FHIR API**; scopes include `api:oemr` and OpenEMR list scopes (`SEND_SCOPES_V2`) |
| Automatic send | Changes go to the connected server about 15 min after the last one | `apps/web/lib/fhir/autosend/` | Yes (version gate in `autosend/tick.ts`) |
| Connection store | **One row only** (`singleton` unique index): base URL, trust choice, pull key, send sign-in, `documentCategory` (an OpenEMR term) | `apps/web/db/schema/dataExchange.ts` → `fhirConnections` | Yes: one server, OpenEMR fields |
| Links between records | `external_identifiers` keyed by `system` (the other server's base URL), with `external_alt_id` for OpenEMR's numeric id | same file | No: already keyed per system, so several servers can share it |
| Read-only FHIR API | Other systems read Firstline (SMART backend services, bulk export) | `apps/web/lib/fhir/api/` | No |
| Admin screens | Data exchange section: connect, pull, send, status | `apps/web/components/adminDashboard/sections/data-exchange/` (24 of 33 files mention OpenEMR) | Yes in wording |
| Command line | Export, import and OpenEMR exchange | `apps/cli` | Partly |

## What another EHR would need that Firstline lacks

| Need | Today |
|---|---|
| Connect with a client id issued by the other side (no dynamic registration) | **none**: connect requires `registration_endpoint` |
| More than one connected server (an org that sends home to an Epic hospital and also runs OpenEMR) | **none**: one row |
| Group-level bulk export (`[base]/Group/<id>/$export`) | **none**: system-level only |
| Signing algorithms other than RS384 (ES384) | **none** |
| A JWKS URL Firstline publishes for its pull key (instead of pasting the key) | **none** for outgoing connections; the FHIR API (C4) reads clients' JWKS, not the other way round |
| Sending through FHIR only (DocumentReference for notes, no vendor API) | **none**: notes and surgeries go through OpenEMR's own API |
| Per-server rules for what each resource may carry (required fields, allowed categories) | One OpenEMR readiness check (`send/readiness.ts`) |
| Patient-mediated pull (a patient signs in to their own hospital portal and shares their record) | **none** |
| C-CDA documents in or out | **none**; a non-goal of the OpenEMR plan |

## In plain words

About half of the exchange code is plain FHIR R4 and would work with any server: the mappers,
file export and import, the import run with its undo, the record links and the read-only API.
The other half was built around one OpenEMR server: connecting assumes the server lets Firstline
register itself, pulling assumes a whole-server export, and sending leans on OpenEMR's own API
for notes and surgeries. Supporting another EHR is mostly about the connection layer (how
Firstline gets a client id and token, which export it starts, which writes the server takes),
not the clinical mapping.
