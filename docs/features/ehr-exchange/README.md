# Plan: exchanging patients with Epic, Oracle Health and open-source EMRs

Status: **research done, nothing built.** Written 2026-12-29 from the research in
[`research/`](research/). Open questions for Kyle are in [`questions.md`](questions.md), each with
the default the plan uses until he answers.

| File | What it is |
|---|---|
| `README.md` (this file) | How possible it is, what to build, in what order |
| [`questions.md`](questions.md) | Open questions, each with a default |
| [`research/00-app-today.md`](research/00-app-today.md) | What Firstline's OpenEMR exchange code does, and which parts are tied to OpenEMR |
| [`research/01-epic.md`](research/01-epic.md) | Epic: access, reads, writes, sandbox, cost, terms (cited) |
| [`research/02-oracle-health.md`](research/02-oracle-health.md) | Oracle Health (Cerner Millennium): the same, plus a live probe of the open sandbox |
| [`research/03-open-source-emrs.md`](research/03-open-source-emrs.md) | OpenMRS, Bahmni, Medplum, GNU Health, Open Hospital, OSCAR, VistA, OpenSRP, DHIS2 and others, ranked |
| [`research/04-sample-mapping.md`](research/04-sample-mapping.md) | Oracle and OpenMRS test records run through Firstline's import: what came through, two gaps |

## Short answer

- **Reading patients from Epic or Oracle Health is possible, and it can be built and tested now**
  on their free public sandboxes. Both speak FHIR R4 with the same sign-in standard (SMART
  Backend Services, RS384 signed keys) that Firstline already uses for OpenEMR.
- **Sending patients into Epic or Oracle is much narrower than sending to OpenEMR.**
  - Epic takes only a new patient, problems and allergies (held for a clinician to accept), and
    notes and vitals filed to an Epic visit that already exists. Visits, surgeries, medicines and
    labs can't be created, and nothing can be updated
    ([01-epic.md §3](research/01-epic.md#3-write-paths)).
  - Oracle takes more: visits, surgeries, problems, allergies, vitals and notes. But medicines
    only as patient-reported, vitals need a Millennium practitioner, and writes are tied to that
    hospital's users and codes
    ([02-oracle-health.md §3](research/02-oracle-health.md#3-write-paths-what-oracle-documents)).
- **Nothing reaches a real hospital until that hospital switches Firstline on.** Neither vendor
  lets an app register itself. Each hospital downloads or provisions the app, maps it to one of
  its users, and normally wants a BAA and a security review. Integrators report 6 to 18 months to
  a first live customer (not Epic's figure). This is the real limit, not the code.
- **One exception reaches every US hospital on Epic or Oracle without any of that:** a read-only,
  patient-facing app. The patient signs in to their own portal (MyChart or Oracle's) and Firstline
  pulls their record. Both vendors switch such apps on for all US customers automatically.
- **Open source: OpenMRS first.** It runs 8,100+ sites in 80+ countries, mostly low- and
  middle-income ones, and one adapter also covers Bahmni, Ozone, KenyaEMR and UgandaEMR. It needs
  more than OpenEMR did (no backend sign-in, no bulk export, CIEL codes instead of ICD-10).
  **Medplum** is the cheapest second target: it matches Firstline's current code almost exactly and
  makes a good stand-in for "any standard FHIR server" in tests.
- **The clinical mapping mostly carries over.** Oracle's and OpenMRS's test records went through
  Firstline's existing import with two small gaps
  ([04-sample-mapping.md](research/04-sample-mapping.md)). The work is in **connecting**: how
  Firstline gets a client id and token, which export it starts, which writes each server takes.

## How possible, system by system

| System | Pull patients in | Send patients out | Test without a customer | Blocker |
|---|---|---|---|---|
| OpenEMR | Works today | Works today | Docker, done | — |
| Epic | Yes: per-patient search, `$match`, IPS `$summary`; bulk only for a Group the hospital defines, once a day | Small, create-only subset | Yes: free sandbox (writes wiped weekly) | Each hospital's activation; hosted key URL |
| Oracle Health | Yes: per-patient search; bulk by Group or a list of patients | Most of the chart, with conditions | Read: open sandbox, no account. Write: free secure sandbox | Each hospital's service requests; small "shared domain" hospitals need paid validation for write apps |
| OpenMRS (+ Bahmni, Ozone, KenyaEMR) | Yes, by paging searches (no bulk export) | Patient, problems, allergies, visits, vitals over FHIR; medicines, surgeries, notes through its REST API | Yes: public dev server, Docker image | CIEL concept codes; no backend sign-in |
| Medplum | Yes, as today | Yes, full create/update | Yes: Docker, or a free account | Few mission partners run it |
| GNU Health, Open Hospital, OSCAR, VistA, DHIS2, openEHR | — | — | — | Not worth it now ([03 §verdicts](research/03-open-source-emrs.md#plain-verdicts)) |

## What a mission team would really use

The research keeps landing on the same point: for a small organization working abroad, a live
hospital integration is the slowest route. In rough order of how soon each could work:

1. **A summary the patient carries.** Firstline already exports a chart as PDF and FHIR. Adding
   the **International Patient Summary** (IPS, a standard FHIR document of problems, allergies,
   medicines and procedures) gives receiving hospitals something their systems know. Epic itself
   produces IPS through `Patient/$summary`.
2. **The patient shares their own record.** For a patient coming *in* who has a US portal:
   the patient-facing app above, or Epic's Share Everywhere (a one-time code; no integration at
   all, and a note written there goes back to the patient's chart at the hospital).
3. **A partner hospital on Epic or Oracle that agrees to connect.** Backend pull, and a small
   send. Needs that hospital's IT team.
4. **The local hospital abroad on OpenMRS or Bahmni.** The likeliest "send them home" partner for
   missions in Africa and South Asia.

## Architecture decisions (proposed)

| # | Decision | Why |
|---|---|---|
| A1 | **One connection layer, several server profiles** (`openemr`, `epic`, `oracle`, `openmrs`, `generic`). A profile says how to register, which export to start, which writes the server takes and with which rules. The FHIR mappers stay shared. | The mappers are already plain R4; what differs is the connection ([00-app-today.md](research/00-app-today.md)). Avoids copying the OpenEMR send code three times |
| A2 | **Manual registration** next to dynamic registration: the admin pastes a client id (and secret where needed) issued by the vendor or the hospital. | Neither Epic nor Oracle offers dynamic registration for backend apps |
| A3 | **Each Firstline server publishes its public keys at a JWKS URL** (`/.well-known/jwks.json` or similar). | Epic no longer accepts pasted keys for backend apps; Oracle accepts JWKS. The private key never leaves the server, as today |
| A4 | **Allowed sign-in hosts per connection**, taken from the server's own `smart-configuration` and shown to the admin, instead of "same origin as the FHIR address". | Oracle's token server is on another host; so is 1 of 25 Epic production servers probed |
| A5 | **Pull without system-wide export:** per-patient search (and `$match` where offered) as the main path; Group or patient-list export as an option when the hospital gives a Group. | Epic and Oracle have no system-wide export; OpenMRS has none at all |
| A6 | **Send is create-only for Epic**, and asks per item before sending; no automatic sending to Epic or Oracle at first. | No updates on Epic; holding-tank writes need a clinician on the other side anyway |
| A7 | **More than one connection.** `fhir_connections` becomes one row per server. `external_identifiers` is already keyed by server. | An organization may send home to an Epic hospital and to an OpenMRS hospital |
| A8 | **No vendor data in the public repo.** Test fixtures are synthetic records shaped like each vendor's (same code systems, extensions, identifier layout). Client ids are per-install settings, never committed. | Epic's terms allow links, not copies; Oracle's keep its data and client ids confidential |

## Phases

Each phase ends with something that works and can be checked on its own. Phases 0 to 4 need no
hospital and no account from Kyle except where marked.

| Phase | What | Needs | Size (estimate) |
|---|---|---|---|
| **0. Import fixes** | The two gaps from [04-sample-mapping.md](research/04-sample-mapping.md): keep record numbers when `MR` is not the first coding; take OpenMRS `exam` vitals and their CIEL codes. Synthetic fixtures for both | Nothing | Small |
| **1. Connection layer** | A1, A2, A3, A4, A7: profiles, manual registration, JWKS URL, allowed hosts, several connections. OpenEMR keeps working unchanged and its tests stay green. Medplum (or HAPI) in a local container as the "generic" profile's test server | Nothing | Medium–large |
| **2. Pull from Epic and Oracle (sandboxes)** | A5: per-patient search, `$match`, Group / patient-list export, IPS `$summary` import; tokens with RS384; scopes as each vendor grants them. Through the same preview, report and undo | Kyle registers free apps at fhir.epic.com and Oracle's code Console (Q3) | Medium |
| **3. Patient summary out (IPS)** | Chart export adds an IPS document next to the PDF and FHIR files | Nothing | Small–medium |
| **4. OpenMRS adapter** | Pull by paging searches; send Patient, problems, allergies, visits, vitals over FHIR, and medicines, surgeries, notes through its REST API (as with OpenEMR's own API); concept mapping for codes; Bahmni checked on its demo | Nothing (public dev server, Docker) | Medium–large |
| **5. Patient-facing pull** | A patient signs in to their own MyChart or Oracle portal from Firstline; Firstline reads their record into the import preview | Q4 (one shared app or one per install) | Medium |
| **6. Send to Epic and Oracle (sandboxes)** | A6: create-only send for Epic (patient, problems, allergies, notes and vitals to an existing visit), the wider set for Oracle; per-server readiness checks | Phase 1, 2 | Medium |
| **7. A real hospital** | Activation, user mapping, BAA, security review, Group for bulk | A hospital that wants it (Q2) | Outside our control |

Docs follow each phase, in the house style of the [OpenEMR section](https://docs.firstline.care/openemr/):
a status table where a row becomes **Available** only after it was tried against a real server
(or a named sandbox).

## Non-goals

- Billing, insurance, claims, scheduling (as for OpenEMR).
- Live two-way sync with Epic or Oracle. Neither supports it for an outside app.
- HL7 v2 interfaces, Carequality, CommonWell or TEFCA membership: hospital interface teams and
  network contracts, out of reach for a small organization for now.
- Certification claims of any kind.
- C-CDA documents, unless Kyle reverses the OpenEMR decision (Q6).

## Risks

- **No hospital lined up.** Everything up to phase 6 can be built and tested, but "works with Epic"
  can only be claimed for the sandbox until a hospital connects. Docs must say so.
- **Self-hosted installs and vendor app registration.** A patient-facing app has fixed redirect
  addresses registered with Epic and Oracle. Every Firstline install has its own address, so
  either each organization registers its own app or a central redirect at firstline.care relays
  sign-ins (Q4).
- **OpenMRS codes.** Its demo problems carry CIEL and SNOMED codes and no ICD-10. Sending
  Firstline's ICD-10 problems may need a mapping table or free-text problems.
- **Vendor terms change.** Epic's key rules changed twice in 2026. Re-check before each phase.

## Tracking

| Step | State |
|---|---|
| Research: Epic, Oracle Health, open-source EMRs | Done 2026-12-29 |
| Test records through the import | Done 2026-12-29 (Oracle, OpenMRS; Epic waits for a sandbox app) |
| Plan | This file; waiting for Kyle's answers |
| Phase 0 | Not started |
