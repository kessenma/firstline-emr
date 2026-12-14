# Phases 4 to 7, and later

These are outlines. What Phases 0–3 find will change the details, so they aren't split into work
packages yet. **The lead's first step in each of these phases** is to turn its outline into a
file like `phase-1-clinical-lists.md` (packages, owners, Done when, checks), commit that alone,
and only then hand out work.

Order for one agent alone: 5, then 4, then 6, then 7. Phase 5 only needs Phase 1, so with spare
agents it can run next to Phases 2 and 3 in its own worktree.

---

## Phase 5: lists on the phone, then drop the old columns

Expanded into [`phase-5-phone-lists.md`](phase-5-phone-lists.md) (packages, owners, Done when,
checks, and the Phase 5b section that waits for Kyle).

---

## Phase 4: visits, vitals, labs and prescriptions as rows

- Depends on: Phase 1 for web and server; Phase 5 for the phone part; Phase 3 for sending.
- Read: README → F3, F4, F5, F18, O6, O7, D14–D16; `fhir-mapping.md`.

Outline:

- [ ] `patient_encounters` replaces `visits` (D14); `patient_observations` for vitals and labs
  (and social history, if Kyle later moves it off the patient row). `notes.encounter_id`. Drop `visits`.
- [ ] Each video call creates a virtual encounter (Kyle: one per call).
- [ ] Notes sent to OpenEMR are tied to their visit (`eid`). Consider also writing SOAP notes as
  OpenEMR SOAP forms inside the visit (O11); decide from how the documents were received.
- [ ] `rx_order_items`: one row per drug, written by the prescription form; `rx_orders.prescriptions`
  stays readable for the patient link until the phone no longer needs it (D15). Keep
  `shared-types.contract.ts` passing. Prescriptions join medicine orders in sending.
- [ ] RxNorm and LOINC loaders for the `code_concepts` table Phase 1 made, from files an admin
  downloads (D16). Check each licence first and write what you found in the log. Vital-sign LOINC codes
  are constants so vitals work with nothing loaded.
- [ ] Web: Vitals and Labs sections; BMI computed from height and weight when both exist.
- [ ] Exchange: Encounter, Observation and prescription MedicationRequest in export and import;
  notes import; vitals and prescriptions in send (vitals need their visit sent first, O6).
  Update `support.ts`, `fhir-mapping.md` and the docs "what moves" page.
- [ ] Phone part (after Phase 5): sync, upload routes and screens for the new tables.
- **Done when:** a prescription with three drugs makes three rows and the patient link still
  works; vitals entered on web show on the chart, in the PDF, in the FHIR export, and in the
  test OpenEMR after a send; re-importing the Phase 0 fixture now brings in its visits and vitals.

---

## Phase 6: automatic sending

Expanded into [`phase-6-auto-send.md`](phase-6-auto-send.md) (planned 2026-12-14 with Kyle's
answers to Q111–Q121). The outline below is kept for history; where they differ, that file wins.

- Depends on: Phase 3 (and Phase 4 for the record types it adds).
- Read: README → F13, D10, D17, Edge cases (Connection and delivery);
  `apps/web/lib/staff-bot/outbox.ts` and `apps/notifications-server/outbox.go` as the pattern;
  `apps/notifications-server/CLAUDE.md`.

Outline:

- [ ] `fhir_outbox` (server-only): one pending row per changed record, latest change wins.
  Written from `lib/clinical/listItems.ts` and the patient write paths, only when a connection
  exists and automatic sending is on.
- [ ] A "tick" route on the web app that drains a bounded batch through the Phase 3 send code,
  guarded by the service key. The Go server calls it on a database notification and on a timer.
  Unhealthy only when automatic sending is on and the web app can't be reached.
- [ ] Admin choice: off (default), all patients, or chosen missions (Kyle). Turning it on asks
  for confirmation naming the server.
- [ ] Backoff up to 1 hour; per-patient ordering; a paused state when the token is revoked;
  the status page shows queue length and the oldest waiting item.
- [ ] Imported records are never sent back to where they came from.
- **Done when:** a patient created in Firstline with an allergy shows in the test OpenEMR within
  a minute; stopping OpenEMR for a while and starting it again drains the queue in order;
  switching the setting off stops sends at once.

---

## Phase 7: read-only FHIR API

- Depends on: Phase 2 (mappers out). Better after Phase 4.
- Read: README → F16, D18; `apps/web/lib/oidc-provider.ts`; `apps/web/proxy.ts` (public routes
  are an allow-list).

Outline:

- [ ] `fhir_api_clients` and an admin screen: name, pasted public key, scopes, revoke. Nothing
  secret is stored.
- [ ] Token: `client_credentials` with a signed JWT on the existing provider; tokens last 5
  minutes; scopes `system/<Resource>.rs`.
- [ ] `GET /api/fhir/metadata` (built from `support.ts`), read by id and search by patient for
  each exported resource, `_lastUpdated`, paging. Bulk `$export` reusing the Phase 2 job.
- [ ] Rate limit per client; every call logged without patient content (D19).
- [ ] A small sample client in `scripts/` used by the end-to-end test.
- **Done when:** the sample client gets a token and reads a patient's problems; a revoked client
  gets 401; the capability statement validates.

---

## Later: inviting imported staff (prototype with Kyle)

Kyle wants to try this before deciding. Starting point: an **Invite** action on a **People from
OpenEMR** row that pre-fills the existing invite flow with the person's name and email, then
links the row to the new user. Never automatic. Read `docs/features/app-invite-links-plan.md`
first and build on what it shipped.
