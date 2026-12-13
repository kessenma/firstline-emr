# Phase 3: connect to OpenEMR, pull, send

An admin connects an OpenEMR server. Firstline can pull its patients (the Phase 2 import, fed by
OpenEMR's bulk export) and send picked patients to it, with their lists, medicine orders and
notes.

- Depends on: Phase 2 merged; the test OpenEMR from Phase 0; every V-row in `fhir-mapping.md`
  filled in.
- Read: README → O1–O9, F16, D7, D9, D10, D12, D19, Flows (Send), Edge cases (Identity, Privacy,
  Connection and delivery); all of `fhir-mapping.md`; `apps/web/lib/totp.ts` (the pattern for
  secrets at rest); `~/ws/openemr/Documentation/api/AUTHENTICATION.md` and `AUTHORIZATION.md`.
- Not in this phase: automatic sending (Phase 6), visits, vitals and prescriptions (Phase 4).

**Before starting:** if V5 or V12 showed that sending doesn't work with an authorization-code
token carrying both sets of scopes, stop and rewrite P3-A with what does work. If V13 or V14
showed that text uploads don't work or don't read well, stop and rework P3-G (PDF is the
fallback; it needs a way to make one on the server, which doesn't exist today).

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P3-0 | Contract: connection table, secrets, client interface | lead | first | schema, migration, `apps/web/lib/fhir/remote/types.ts`, `lib/fhir/secrets.ts` |
| P3-A | OpenEMR client | server | after 0 | `apps/web/lib/fhir/remote/**` |
| P3-B | Pull | server | after 0 | `apps/web/lib/fhir/pull/**` |
| P3-C | Send | server | after 0 | `apps/web/lib/fhir/send/**` |
| P3-G | Notes and surgeries through OpenEMR's own API | server | after 0 | `apps/web/lib/fhir/remote/openemrApi.ts`, `apps/web/lib/fhir/send/notes.ts`, `send/surgeries.ts` |
| P3-D | Admin API and screens | web UI | after 0 | `app/api/admin/data-exchange/connection/**`, `components/adminDashboard/sections/data-exchange/**` |
| P3-E | End-to-end | test infra | after A–D | `scripts/openemr-test/e2e/phase-3.ts` |
| P3-F | Docs and privacy wording | docs | after D | pages named in `docs-section.md` → Phase 3 |

A, B, C, D and G run in parallel; B, C and G code against the client interface and a stub until A
merges.

### P3-0 · Contract (lead)

- [x] Schema: `fhir_connections` (one row; README → Data model). Migration, baseline. It is
  server-only and **not** in backups by default (a restored backup must not start sending to a
  server chosen long ago); log the decision.
- [x] `lib/fhir/secrets.ts`: encrypt and decrypt with a key read the way `lib/totp.ts` reads its
  key (D12). If the key isn't set, `isConfigured()` is false and every connection route answers
  "not set up" with the name of the setting. Register the setting in
  `packages/shared/src/server-config/registry.ts`, read it with a literal `process.env.NAME`, and
  add it to the starter `docker-compose.yaml` environment list as optional.
- [x] `lib/fhir/remote/types.ts`: the client interface (capabilities, export start / poll /
  download, read, create, update, typed errors: auth, version, validation with the server's
  message, transient).
- [x] `lib/fhir/remote/urlRules.ts` (pure, unit-tested): HTTPS only; refuse link-local, loopback
  and cloud-metadata addresses; a private address needs an explicit "this server is on our
  private network" flag; the test server on localhost is allowed only when `NODE_ENV` isn't
  production.
- **Done when:** merged; the secrets module round-trips in a unit test; URL rules tested.

### P3-A · OpenEMR client

- [x] Discovery from the base URL (`/fhir/metadata`, `.well-known/smart-configuration`): server
  version, which resources accept create and update. Registration differs by version (V8): 7.0.x
  offers SMART v1 scopes only (`.read`/`.write`), has no `private_key_jwt` method (register the
  `jwks` without it) and answers 200, not 201.
- [x] Pull auth: `client_credentials` with a signed JWT. Firstline generates the key pair; the
  admin pastes the public key into OpenEMR. Use the web crypto API or a small JOSE library; say
  which and why.
- [x] Send auth: authorization-code flow with PKCE, `offline_access`, the `user/` write
  scopes for the resources we send, and the scopes of OpenEMR's own API (`fhir-mapping.md` → Auth). Refresh on expiry; a revoked refresh token surfaces as a
  typed auth error.
- [x] Bulk export: start, poll with backoff honouring `Retry-After`, download each file as a
  stream. 8.6.0's export has no MedicationRequest lines and ignores `_type` (V16): after the
  export, fetch `GET /fhir/MedicationRequest?patient=<id>` for each exported patient and add the
  results to the same import.
- [x] Create and update one resource; map OpenEMR's error bodies to the typed errors. Error text
  goes back to the caller, never to `console`. Creates answer with OpenEMR's own keys, not a FHIR
  resource and no `Location` header (V1): the FHIR id is `uuid` (Encounter: `euuid`), OpenEMR's
  row id is `pid`/`id`/`eid`. Refusals are `{"validationErrors": …}` JSON; "not supported" and
  unparseable bodies are OperationOutcome (V11). Refresh tokens rotate on every use (V6): store
  the new one before using the access token.
- [x] Tests: against a ~40-line stub server for the error paths (401, 400 with OperationOutcome,
  429, 500, slow export), and against the test OpenEMR for the happy paths.
- **Done when:** a script pulls an export and creates then updates a Patient on the test server
  using only this module.

### P3-B · Pull

- [x] A `pull` job kind: step 1 start export, step 2 poll, step 3 download to object storage,
  then hand over to the Phase 2 import steps unchanged (preview, confirm, apply, report, undo).
- [x] `_since` on later pulls, from the last successful pull time on the connection. First pull
  is everything.
- [x] `system` in `external_identifiers` is the connection's base URL, so file imports and pulls
  from the same server match each other.
- **Done when:** pull → preview → apply on a scratch DB gives the same rows as importing the
  Phase 0 fixture file, and a second pull adds nothing.

### P3-C · Send

- [x] `send/readiness.ts` (pure): the check in `fhir-mapping.md`; returns per patient "ready" or
  the list of reasons in plain words an admin can act on ("no date of birth").
- [x] `send/plan.ts` (pure): a patient + their rows + known external ids → an ordered list of
  create/update requests. Applies the OpenEMR rules: titles cut to 255 with the rest in the note,
  a missing start date filled with the recorded date and a note, a Patient name with `use`
  official (V1), reported medicines through OpenEMR's own medication list (O7, V3; Q19),
  medicine-order lines as orders (`fhir-mapping.md` → Medicine orders),
  surgeries and notes handed to P3-G's functions, skipped kinds listed with the reason from
  `support.ts`.
- [x] A `send` job kind: one patient per step; store each returned id and version in
  `external_identifiers` right after the response, so a crash never causes a second create.
- [x] Ownership (D10): only update records whose external id Firstline created. Before an
  update, compare the stored `meta.lastUpdated` with the server's (8.6.0 keeps `versionId` at "1"
  and ignores `If-Match`, V7; store `lastUpdated` in `external_version`); on a difference mark
  the item "changed in OpenEMR" and skip it unless the admin chose "overwrite" for this run.
  Re-read the record after each write to store the new `lastUpdated`.
- [x] `entered_in_error` rows that were sent before are sent as that status; never-sent ones are
  skipped.
- [x] Validation errors (4xx) are recorded per item and the job moves on; transient errors retry
  three times with backoff inside the step, then the job pauses.
- [x] Tests with the stub: crash between response and id write (simulate), version conflict,
  mixed success and refusal in one patient.
- **Done when:** sending two demo patients to the test OpenEMR creates them with their problems
  and allergies; sending again updates and creates no duplicates (count in OpenEMR before and
  after).

### P3-G · Notes and surgeries through OpenEMR's own API

- [x] `remote/openemrApi.ts`: read a patient's numeric id once and keep it
  (`external_alt_id`; the Patient create answer carries it as `pid`, V1); upload a document
  (form field `document`, numeric `pid`, V13; the success body is `true` and carries no id);
  list a category's documents (an empty category answers 404 with no body: treat it as empty);
  create and update a surgery entry (`begdate` as `Y-m-d H:i:s` or left out, V17); add a
  reported medicine to the medication list (`POST /api/patient/:pid/medication`, V3). Same typed
  errors as the FHIR client.
- [x] `send/notes.ts`: for each finished note of the patient, build the file name and text
  (`fhir-mapping.md` → Notes; text from Phase 2's `renderText`), skip it when a document with
  that name is already listed, otherwise upload. Record the note id, version and file name in
  `external_identifiers`. A note edited since its last send gets the next version number.
- [x] Drafts never go. Call transcripts go, labelled as unreviewed machine transcripts in the
  file name and first line (`fhir-mapping.md` → Notes).
- [x] The category comes from the connection (default `medical_record`; the display name
  "Medical Record" with its space answers `true` but files the document under no category, so it
  never shows: V13). Check it when saved by listing it. When it doesn't exist
  or uploads of that type are refused, every note for that run is marked "not sent" with one
  clear reason; don't retry per note.
- [x] `send/surgeries.ts`: create or update the surgery list entry; keep its id.
- [x] Never log note text or file contents. File names carry no patient name.
- [x] Tests with the stub (already-present file, refused type, missing category, patient id
  lookup fails) and against the test OpenEMR.
- **Done when:** sending a demo patient with three notes and a call transcript puts four
  documents in that patient's OpenEMR chart, the transcript clearly labelled; sending again adds none; editing one note and sending adds exactly
  one `v2`; a note in Arabic reads correctly in OpenEMR.

### P3-D · Admin API and screens

- [x] Connection setup as short steps: (1) enter the server address → checks and the version
  found; (2) pulling: show the public key and the exact OpenEMR menu path to paste it, then
  "Test"; (3) sending: "Sign in to OpenEMR" opens its sign-in and comes back, then "Test".
  Each step names the OpenEMR setting to turn on when a check fails.
- [x] Status: connected server, version, last pull, last send, counts, failures with reasons,
  and "not sent" read from `support.ts`.
- [x] One connection setting: the OpenEMR document category notes go into, checked when saved.
- [x] **Send to OpenEMR**: pick patients (search) or a mission → readiness list → confirm, which
  names the server the data will go to → progress → per-patient results.
- [x] **Disconnect** forgets the key and tokens and keeps `external_identifiers`.
- [x] Secrets shown as a hint only (first and last two characters). All routes admin-only and
  logged (D19).
- [x] Browser pass, both themes, against the test OpenEMR.
- **Done when:** an admin can connect, pull, send and disconnect using only the screen.

### P3-E · End-to-end

- [x] `phase-3.ts`: reset the test OpenEMR, seed it, connect (keys from the script, not typed),
  pull, apply, send two Firstline-made patients with notes, a surgery and a medicine order,
  re-send (nothing new, no second copy of any note), pull again (the sent notes don't come back
  as new records), edit one in OpenEMR and re-send
  (expect "changed in OpenEMR"), revoke the token (expect "sign in again").
- [x] Rerun `phase-1.ts` and `phase-2.ts`.
- [x] Repeat on the test install with the test OpenEMR on the same server, over HTTPS (P0-F's
  runbook). Screenshots of a sent patient's chart and Documents in OpenEMR go to Kyle.
- **Done when:** all three pass twice in a row locally and once on the test install.

### P3-F · Docs and privacy wording

- [x] Pages listed in `docs-section.md` → Phase 3. The setup page's screenshots of OpenEMR come
  from the test server.
- [x] Draft, in `questions.md`, the new row for the "What leaves your server" table on
  `leadership/data-and-privacy` and a sentence for the privacy policy template naming the
  organization's own OpenEMR as a recipient. Kyle approves the wording before either changes.
- **Done when:** docs build passes; the drafts are in `questions.md`.

## Phase check (lead)

- [x] With no encryption key set: the app boots, the section says what to set, nothing else
  changes.
- [x] No server log line contains a patient name during a failing send (grep the dev server log
  after `phase-3.ts`).
- [x] The connection can't point at an address the URL rules refuse (try three).
- [x] Status rows flipped in the docs overview page.
- [x] **Q17, parked by Kyle on the condition it isn't forgotten:** send him the screenshots of
  note documents in OpenEMR and ask whether each sent patient should also get a "Firstline
  summary" document (family history, smoking, drinking, other drugs). Record the answer; if
  yes, add it as a package before Phase 6. The phase stays "done, Q17 pending" in Tracking
  until he has answered. That doesn't hold up later phases.

## Done when

- With the test OpenEMR connected: a pull imports its patients; a send of two Firstline patients
  creates them there with their notes as documents; sending again updates instead of duplicating.
- An admin sees, per patient and per item, what went and what didn't, with reasons.
