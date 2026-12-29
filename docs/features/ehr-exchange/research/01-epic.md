# Briefing 01: moving patients between Firstline and Epic

For Kyle. Written 2026-12-29. Every claim links to the page it came from; quotes are copied from the fetched text. My own knowledge is marked [unverified]. Raw evidence (fetched pages, API spec JSON, sandbox probe output) is in `the local research folder (not in the repo) /raw/epic/`.

**Short answer.** Reading from Epic is very possible and mostly standard SMART/FHIR. You can build and test it this week against Epic's free public sandbox. Writing into Epic is narrow. Over FHIR you can create a patient, suggest problems and allergies for a clinician to accept, and file plain-text notes or vitals, but only to an encounter that already exists in Epic. Surgeries, medicines, family history, encounters and labs have no FHIR create API. Nothing runs at a real hospital until that hospital's IT team chooses to switch Firstline on.

---

## 1. Access: how a third-party app gets in

### Registration and client IDs

| Step | What happens | Source |
|---|---|---|
| Developer account | Free: "Membership Fees" are "None" for open.epic | [open.epic Developer Support](https://open.epic.com/EpicSupport) |
| Create an app | Pick a name, "app consumer type", APIs, FHIR version and redirect URIs. "When a developer registers an app, the website creates an app record in the Epic database and assigns the app production and non-production client IDs." The sandbox uses the non-production ID. Changes "may take up to 1 hour to sync with the Sandbox" | [App Creation & Request Process](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess) |
| Ready for Production | Needed before any customer environment, even non-production. After that, "Neither you nor Epic can make updates to an app once it has been marked Ready for Production", except redirect URIs and JWK Set URLs | [App Creation & Request Process](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess) |

**Audiences.** The tutorial offers "Patients - For patients and their caretakers authenticating with MyChart" and "Clinicians, Staff, or Administrative Users - For users with Epic Hyperspace accounts" ([OAuth 2.0 Tutorial](https://fhir.epic.com/Documentation?docId=oauth2tutorial)). Backend apps need "the Backend Systems radio button selected and the Use OAuth 2.0 box checked" ([OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)). Each API spec page lists the audiences it allows. For example, Patient.Create lists only "Backend Systems and Non-OAuth 2.0, Clinicians or Administrative Users" ([Patient.Create](https://fhir.epic.com/Specifications?api=930)).

### How a health system switches an app on

- **There is no central Epic switch.** Each customer runs its own instance. One person with the "Purchase Apps" security point downloads your client record using the client ID you give them ([App Creation & Request Process](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess)).
- **One agreement per organization.** "Community members who wish to use FHIR APIs with a third-party application registered on the Epic on FHIR website must sign the open.epic API Subscription Agreement." ([App Creation & Request Process](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess))
- **Backend apps always need the developer and the customer to act.** "Apps using the confidential client profile or backend OAuth 2.0 will require app developer action. All other applications should have their download approved automatically." ([App Creation & Request Process](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess)) The customer's admin must also map your client ID to an Epic user: "Your app will not be able to obtain an access token until this build is completed." ([OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)) An Epic engineer on HL7 Zulip calls that background user "the owner of your tokens" ([chat.fhir.org](https://chat-archive.fhir.org/stream/179170-smart/topic/Epic.20backend.20services.html)).
- **Auto-download only covers patient-facing, read-only apps.** USCDI apps download automatically when the app "Only reads data from Epic" and "Is patient-facing", among other conditions. Client records sync "on a rolling 12-hour cycle" ([Patient-Facing Apps Using FHIR](https://fhir.epic.com/Documentation?docId=patientfacingfhirapps)). "All US provider organizations currently receive client IDs that meet the automatic distribution criteria" ([Patient-Facing playbook](https://fhir.epic.com/Documentation?docId=patient_facing_apps)).
- **Showroom / Connection Hub and Vendor Services are both optional.** For Showroom: "a listing is not required for you to connect your software to organizations using Epic" ([Showroom](https://fhir.epic.com/Documentation?docId=chlistingrequest)). Vendor Services adds private APIs and paid support ([Developer Support](https://open.epic.com/EpicSupport)).

### Dynamic client registration

- Neither the sandbox nor the three production servers I probed list a `registration_endpoint` in `.well-known/smart-configuration` ([sandbox smart-configuration](https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/.well-known/smart-configuration); production list at [open.epic Endpoints](https://open.epic.com/Endpoints/R4)).
- Epic's DCR is for native or browser-based apps ("Offline Access for Native and Browser-Based Applications"). It starts from a user's standalone launch, and the request needs `software_id`, which "must contain the application’s client ID issued by Epic" ([OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)). The tutorial adds: "This app is only available for Patient-facing applications at this time" ([OAuth 2.0 Tutorial](https://fhir.epic.com/Documentation?docId=oauth2tutorial)).
- **Upshot:** Firstline's OpenEMR pattern of registering itself with the server through DCR has no backend equivalent at Epic. Registration is manual on fhir.epic.com, then each customer activates the app.

### Keys and signing algorithms

| Topic | Epic rule | Source |
|---|---|---|
| Algorithms | "RS256, RS384, and RS512" for all confidential clients. With a JWK Set URL, also "ES256, ES384" | [OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2) |
| JWKS URL vs uploaded key | Sandbox: "Static keys no longer supported in the sandbox for backend OAuth." Customers: "Static keys are no longer supported in customer environments for backend OAuth." Then, from August 2026: "Customers may configure local JWKs if provided .pem files." | [OAuth 2.0 Tutorial](https://fhir.epic.com/Documentation?docId=oauth2tutorial) |
| Customer mapping | "customers must manually configure the JWK Set URL (JKU) you specify for your backend OAuth 2.0 clients" (May 2026 on). For on-premises apps: "Unique private keys per Epic Community Members, hosted on separate JWKS URLs" | [OAuth 2.0 Tutorial](https://fhir.epic.com/Documentation?docId=oauth2tutorial) |
| Assertion claims | iss = sub = client_id, aud = token URL, exp ≤ 5 minutes, "The jti must be no longer than 151 characters". `nbf` is described | [OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2) |

---

## 2. Read paths

| Path | Who signs in | Fit for Firstline | Source |
|---|---|---|---|
| Backend Services (client_credentials + JWT) | Nobody; a background user per customer | Pulling patients that a hospital agrees to share. The documented token request has only grant_type, client_assertion_type and client_assertion. The example answer's scope is "Patient.read Patient.search", not `system/...` | [OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2) |
| Bulk FHIR `$export` | Backend | One-off loads of a set of patients the hospital defines | [Bulk Data Tutorial](https://fhir.epic.com/Documentation?docId=fhir_bulk_data) |
| Standalone patient launch (MyChart) | The patient | **Most realistic for a referred patient**: the patient signs in to MyChart and Firstline pulls their record. A read-only USCDI app auto-distributes to US Epic customers | [Patient-Facing playbook](https://fhir.epic.com/Documentation?docId=patient_facing_apps), [Patient-Facing Apps](https://fhir.epic.com/Documentation?docId=patientfacingfhirapps) |
| Standalone clinician launch | An Epic user | Needs a Hyperspace account at that organization | [OAuth 2.0 Tutorial](https://fhir.epic.com/Documentation?docId=oauth2tutorial) |
| EHR launch (inside Hyperspace) | Clinician inside Epic | Launch button built per customer. Only relevant if Epic users open Firstline | [Implementing Apps](https://fhir.epic.com/Documentation?docId=implementing) |
| IPS `Patient/$summary` | Backend or user | One bundle per patient: problems, allergies, meds, immunizations. Epic recommends "backend OAuth 2.0" plus "the FHIR $match operation for patient lookup" | [IPS Playbook](https://fhir.epic.com/Documentation?docId=internationalpatientsummary), [$summary spec](https://fhir.epic.com/Specifications?api=11219) |

**Bulk export, as Epic does it:**
- "Epic supports only the Group Export operation. We do not support _since or other bulk data operations at this time." ([Bulk Data Tutorial](https://fhir.epic.com/Documentation?docId=fhir_bulk_data))
- The hospital defines the Group: "Contact the organization you are integrating with to discuss what group of patients to use for your integration and to get the FHIR ID for that group." ([Bulk Data Tutorial](https://fhir.epic.com/Documentation?docId=fhir_bulk_data))
- Rate limit: "by default, a client can request a specific group of patients only once in a twenty-four-hour period." Files are kept for fourteen days. Binary only comes back if listed in `_type`. Epic lists "Data synchronization with data warehouses or other databases" as a poor use ([Bulk Data Tutorial](https://fhir.epic.com/Documentation?docId=fhir_bulk_data)).
- The sandbox's CapabilityStatement agrees: Group has the `group-export` operation, and no system-level operations are listed ([sandbox metadata](https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/metadata)).

**R4 read coverage for Firstline's resource list** (from Epic's public spec catalog, [Specifications](https://fhir.epic.com/Specifications), and the sandbox CapabilityStatement, [metadata](https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/metadata)):

Every resource on Firstline's list has an R4 read. Patient has Read/Search plus `$match` and `$summary`. Condition has Problems, Encounter Diagnosis, Health Concerns and Medical History. Procedure has Surgeries and Patient-Reported Surgical History. Observation has Vital Signs and Labs. DocumentReference has Clinical Notes, with Binary.Read for the text. AllergyIntolerance, Encounter, FamilyMemberHistory, Practitioner and Organization are covered too. Medicines come from MedicationRequest: "The R4 version of this resource also returns patient-reported medications" ([MedicationRequest.Search](https://fhir.epic.com/Specifications?api=997)). The catalog lists MedicationStatement only in DSTU2/STU3, although the sandbox metadata shows an R4 read.

---

## 3. Write paths

Epic's whole R4 Create/Update list for Firstline's resources, from the spec catalog ([Specifications](https://fhir.epic.com/Specifications)):

| Resource | Epic API | Backend allowed? | Restrictions (Epic's words) |
|---|---|---|---|
| Patient | [Patient.Create (Demographics)](https://fhir.epic.com/Specifications?api=930) | Yes (and clinicians; **not** patients) | Matches first. "If no matches are found, a single low-threshold match is found, or multiple high-threshold or low-threshold matches are found, a net new patient is created and returned." Only "a single given and middle name"; home address only. No Patient.Update in R4 |
| Condition | [Condition.Create (Problems)](https://fhir.epic.com/Specifications?api=949) | Yes | "Problem list items submitted by this API are not saved directly to the patient chart. Instead, they are saved to a temporary holding tank." Only "active" or "resolved"; verificationStatus only "provisional"; "ICD-10 and SNOMED codes are supported and preferred". **No R4 create for encounter diagnosis or health concerns** (only CDS Hooks variants) |
| AllergyIntolerance | [AllergyIntolerance.Create (Patient Chart)](https://fhir.epic.com/Specifications?api=945) | Yes | "Information in the holding tank is not yet in the patient's chart until reconciled by a clinician." verificationStatus: "Only a value of \" unconfirmed \" is supported" |
| Observation (vitals) | [Observation.Create (Vital Signs)](https://fhir.epic.com/Specifications?api=963) and [(Flowsheets)](https://fhir.epic.com/Specifications?api=49210) | Yes | "Must match to an existing encounter using an Encounter FHIR ID (no date or visit type based matching)." "Cannot write to closed encounters." One reading at a time. Uses Epic extensions such as `template-id` and `observation-flowsheet-id` |
| Observation (labs) | none | n/a | Epic's own design guide: "Observation (Labs) does not support a Create interaction" and points to HL7v2 Incoming Ancillary Results ([Design Overview](https://open.epic.com/DesignOverview)) |
| DocumentReference (notes) | [DocumentReference.Create (Clinical Notes)](https://fhir.epic.com/Specifications?api=1046) | Yes | Files to an open or closed encounter. context.encounter is required. contentType "must be \"text/plain\"" and "The decoded content must be plain text; it cannot be RTF or HTML." The only DocumentReference.Update is for scanning ("cannot be called outside of this workflow", [Document Information](https://fhir.epic.com/Specifications?api=10050)) |
| MedicationRequest / Statement | none for clinical meds (only MedicationRequest.Update (Prior Auth)) | n/a | n/a |
| Encounter | none | n/a | Sandbox metadata: Encounter read, search-type only ([metadata](https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/metadata)) |
| Procedure (surgeries) | none (only External Radiotherapy Summary) | n/a | n/a |
| FamilyMemberHistory | none | n/a | n/a |

Every Create above lists "Backend Systems" among its audiences on its spec page. Patient.Create is the only one that excludes patients ([Patient.Create](https://fhir.epic.com/Specifications?api=930), [Condition.Create](https://fhir.epic.com/Specifications?api=949)).

**What this means for sending a patient home to their Epic hospital:** you can make or match the patient and suggest problems and allergies. A note can only be filed if you know an Epic Encounter FHIR ID for that patient. Epic itself names the HL7v2 Incoming MDM interface as the alternative that can "create encounters on the fly, and fuzzy match to encounters" ([DocumentReference.Create](https://fhir.epic.com/Specifications?api=1046)).

---

## 4. Non-FHIR routes a hospital would really use

| Route | What it is | Realistic for a mission team? | Source |
|---|---|---|---|
| HL7v2 (ADT, MDM, ORU) | Event messages through the hospital's interface team. Epic supports MLLP and "HL7v2 over HTTP as defined by the HAPI Standard for HL7 over HTTP" | Only with a committed partner hospital. Needs their interface team; can't be tested on open.epic | [Interfaces (HL7v2)](https://fhir.epic.com/Documentation?docId=interfaces), [Testing Guide](https://fhir.epic.com/Documentation?docId=testingguide) |
| C-CDA via Care Everywhere / Carequality | Document query and push. "All US-based Epic customers are members of the Carequality network". "Epic's EHR can consume any valid C-CDA or CDA document." | Needs Carequality membership or an HIE/vendor on-ramp; heavy for a small NGO. C-CDA output is a non-goal in Firstline today ([docs.firstline.care](https://docs.firstline.care/openemr/)) | [External Health Records](https://fhir.epic.com/Documentation?docId=external_health_records_for_patient_treatment), [EHR to EHR](https://open.epic.com/clinical/EHRtoEHR) |
| Direct secure messaging | Push a C-CDA "works similar to email"; Epic supports XDR/XDM | Plausible through a commercial HISP [unverified; cost unknown] | [External Health Records](https://fhir.epic.com/Documentation?docId=external_health_records_for_patient_treatment), [EHR to EHR](https://open.epic.com/clinical/EHRtoEHR) |
| TEFCA | Epic connects via its QHIN, Epic Nexus. IAS apps join through a QHIN and patients complete "IAL2 verification" | Long-term; needs a QHIN contract | [TEFCA IAS](https://open.epic.com/Home/Interoperate/TEFCA/IAS) |
| Community Connect | A host health system lends its Epic instance to affiliates | Unrealistic for short trips abroad; built for US affiliates | [Lurie Children's](https://www.luriechildrens.org/en/for-healthcare-professionals/referrals/epic-community-connect/) |
| Share Everywhere (patient-mediated) | Patient makes a code in MyChart; anyone with a browser views the record. The code "is valid only until it’s used, up to 60 minutes". "Notes providers write in Share Everywhere are sent back to the healthcare organization from which the patient generated the share code, where they are filed to the patient’s chart." | **Highly realistic, zero integration.** Works for patients who have MyChart | [Share Everywhere FAQ](https://shareeverywhere.epic.com/FAQ) |
| Patient-authorized FHIR app | Firstline as a read-only patient app, auto-distributed | **Realistic** for receiving referred patients | [Patient-Facing playbook](https://fhir.epic.com/Documentation?docId=patient_facing_apps) |

**Scenarios.**
- *Patient sent home after a mission:* the realistic path today is a document the patient carries (PDF or FHIR/IPS file) plus, for a known partner hospital, a Share Everywhere-style note or Direct message. FHIR writes need that hospital to activate Firstline and give it an encounter to file to.
- *Referred patient coming in:* a patient-facing MyChart launch (pull USCDI data) or an IPS `$summary` from a partner hospital fits Firstline's existing import and preview.

---

## 5. Testing without a customer

### What I probed (no account, no auth)

- `GET https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/metadata` returned 200: FHIR 4.0.1, Epic "November 2026", 60 resource types, security OAuth, SMART-on-FHIR and Basic ([metadata](https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/metadata)). The create and update interactions match §3. Encounter, MedicationRequest, MedicationStatement and FamilyMemberHistory are read/search only. Group carries `group-export`.
- `.well-known/smart-configuration`: auth methods `client_secret_post`, `client_secret_basic`, `private_key_jwt`; grants include `client_credentials`; capabilities include `permission-v1`, `permission-v2`, `launch-ehr`, `launch-standalone`, `client-confidential-asymmetric`; PKCE `S256`; **no `registration_endpoint`** ([smart-configuration](https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/.well-known/smart-configuration)).
- `GET Patient/erXuFYUfucBZaryVksYEcMg3` and `Patient?family=Lin` without a token both returned **401**. So no sample resources could be saved, and `samples/epic/` is empty.
- Epic's public production list holds 476 R4 endpoints ([Endpoints](https://open.epic.com/Endpoints/R4)). Three probed servers run "May 2026" or "February 2026", behind the sandbox's November 2026, and also list only `group-export`. In 1 of 25 probed, the token endpoint sits on a different host from the FHIR base (UChicago Medicine). Details are in `raw/epic/probe-summary.md` and `endpoint-origin-check.json`.

### Sandbox facts

- Test patients with MyChart logins, and clinician test users, are listed on Epic's page ([Sandbox Test Data](https://fhir.epic.com/Documentation?docId=testpatients)). Logins are left out here: Epic's terms ask for links, not copies.
- Bulk test Group `e3iabhmS8rsueyz7vaimuiaSmfGvi.QwjVXJANlPOgR83`: "Your client record will automatically be granted access to the test FHIR Group below so long as you include all four bulk FHIR APIs" ([Sandbox Test Data](https://fhir.epic.com/Documentation?docId=testpatients)).
- Writes work in the sandbox but are wiped weekly: "any data you wrote to the Sandbox from the prior week will be erased." ([Testing Guide](https://fhir.epic.com/Documentation?docId=testingguide))
- The sandbox maps backend clients to a user automatically ([OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)). For anything beyond it, "collaborating directly with an Epic customer to test and build out your app in one of their Non-PRD environments will be required" ([Testing Guide](https://fhir.epic.com/Documentation?docId=testingguide)).

### Steps for Kyle (he does these himself; I created nothing)

1. Sign up at fhir.epic.com (free). Accept the terms.
2. **Pull app:** Build Apps → Create. Audience Backend Systems, Use OAuth 2.0 checked, FHIR version R4 ([OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)). Name it without "Epic" ("Don’t include “Epic” in your app name", [App Creation](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess)). APIs: Patient.Read/Search, Patient.$match, Patient.$summary, Condition.Search (Problems), AllergyIntolerance.Search, MedicationRequest.Search, Procedure.Search (Surgeries), Encounter.Search, Observation.Search (Vital Signs, Labs), DocumentReference.Search (Clinical Notes), Binary.Read (Clinical Notes), and the four Bulk Data APIs.
3. Host Firstline's public JWK (RS384 key from `keys.ts`) at a public HTTPS URL, e.g. a static file. Enter it as the non-production JWK Set URL, since static keys are refused for backend apps in the sandbox ([OAuth 2.0 Tutorial](https://fhir.epic.com/Documentation?docId=oauth2tutorial)). Save, then wait up to an hour.
4. Token: POST to `https://fhir.epic.com/interconnect-fhir-oauth/oauth2/token` with `grant_type=client_credentials` and a client assertion whose aud is that URL ([OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)). Record the `scope` string you get back.
5. Pull: `$match` Camila Lopez, then search each resource by patient. Kick off `Group/e3iabhmS8rsueyz7vaimuiaSmfGvi.QwjVXJANlPOgR83/$export?_type=Patient,Condition,AllergyIntolerance,MedicationRequest,Procedure,Encounter,Observation,DocumentReference` with `Prefer: respond-async`, poll, download, then DELETE ([Bulk Data Tutorial](https://fhir.epic.com/Documentation?docId=fhir_bulk_data)). Run the NDJSON through Firstline's import preview.
6. **Send test (Monday, after the Sunday wipe):** add Patient.Create, Condition.Create (Problems), AllergyIntolerance.Create, Observation.Create (Vital Signs) and DocumentReference.Create (Clinical Notes). Create a made-up patient, a problem and an allergy, then read them back to see the holding tank. For vitals and notes, take an Encounter FHIR ID from Encounter.Search.
7. **Patient-facing test:** a third app, audience Patients, read-only USCDI APIs, PKCE and an `http://localhost` redirect (allowed for testing, [OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)). Sign in as one of Epic's MyChart test patients.
8. Keep sandbox responses out of the public repo (§6). Write your own synthetic fixtures.

---

## 6. Cost, legal, timelines

| Item | Who pays | Amount | Source |
|---|---|---|---|
| open.epic / Epic on FHIR, sandbox, client IDs | Developer | None | [Developer Support](https://open.epic.com/EpicSupport) |
| Vendor Services (optional) | Developer | $1,900/year; support "invoiced at an hourly rate" | [Developer Support](https://open.epic.com/EpicSupport) |
| Connection Hub listing (optional) | Developer | "$500 per product per year" | [Showroom](https://fhir.epic.com/Documentation?docId=chlistingrequest) |
| USCDI FHIR APIs (g7/g9/g10) | Health system | "tier 0 instances is $4,500" up to "$47,000" per production instance per year; à la carte Level 1 API from $300 | [Epic ONC cost disclosure](https://www.epic.com/MU/) |
| How fees are counted | Health system | "fees are based on production usage, not on your client ID scope". Broad scopes still "make your app appear more expensive" | [App Creation](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess) |

**Terms that matter for an open-source project** ([open.epic Terms of Use](https://fhir.epic.com/Documentation?docId=terms)):
- Epic materials: "You may distribute them only by linking others directly to the Materials on the website." So link to specs and test data; don't copy them into the repo ([Terms](https://fhir.epic.com/Documentation?docId=terms)).
- Sandbox: "You agree not to put individually identifiable information in any Epic-provided sandboxes." ([Terms](https://fhir.epic.com/Documentation?docId=terms))
- Liability: developers "agree to indemnify, hold harmless and defend Epic". Liability examples include "mapping or saving data to patient records incorrectly" ([Terms](https://fhir.epic.com/Documentation?docId=terms)).
- Naming: follow the Trademark Usage Guidelines; "Epic" can't be in the app name ([App Creation](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess)).
- Publishing client code: nothing in the terms I read forbids open-sourcing your own client. Epic's sample private key "should never be used with a mutual customer" ([OAuth 2.0 Tutorial](https://fhir.epic.com/Documentation?docId=oauth2tutorial)). Client IDs aren't secrets in OAuth, but whether Epic objects to publishing them is [unverified].

**BAA.** For patient apps with persistent access (refresh tokens), Epic's guidelines require that "the developer has a HIPAA-compliant Business Associate Agreement with the Epic Community Member, or the app informs the patient user of the period of time" ([App Developer Guidelines](https://fhir.epic.com/Documentation?docId=developerguidelines)). For backend apps reading many patients, hospitals will normally want a BAA [unverified; standard HIPAA practice]. Integrators list "a signed Business Associate Agreement" among the security evidence health systems commonly ask for ([Nirmitee](https://nirmitee.io/blog/how-to-integrate-with-epic/)), along with SOC 2 or HITRUST and a penetration test.

**Timelines** (integrator reports, not Epic): "Plan 6 to 18 months to a first live customer" ([Nirmitee](https://nirmitee.io/blog/how-to-integrate-with-epic/)). "This takes weeks to months, and most of that time is waiting for the hospital" ([Medblocks](https://medblocks.com/training/courses/epic-integration-course/epic-backend-integration-production)). "90% waiting for the health system to approve your integration and 10% doing" ([Topflight](https://topflightapps.com/ideas/how-integrate-health-app-with-epic-ehr-emr/)). Epic's own documented minimums: up to 1 hour for sandbox sync, up to 12 hours for customer sync ([App Creation](https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess), [Patient-Facing Apps](https://fhir.epic.com/Documentation?docId=patientfacingfhirapps)).

---

## 7. Fit with Firstline's code

Code read: `apps/web/lib/fhir/remote/` (keys.ts, register.ts, discovery.ts, client.ts, types.ts, export.ts) at commit 0a37cef0.

| Area | Firstline for OpenEMR today | What Epic needs | Gap |
|---|---|---|---|
| Registration | DCR to OpenEMR, sending `jwks` inline (register.ts) | Manual registration on fhir.epic.com, then per-customer download and mapping; DCR is patient-facing only and needs an Epic client ID | New setup flow where the admin pastes a client ID; no DCR |
| Key delivery | Public JWK pasted or sent in DCR | A hosted JWK Set URL (static keys gone for backend) | **Serve `/.well-known/jwks.json`** from each Firstline server, reachable from the hospital |
| Client assertion | RS384, RSA 2048, iss=sub, aud=token URL, exp +240 s, UUID jti (keys.ts) | RS256/384/512 or ES256/384; exp ≤ 5 min; jti ≤ 151 chars; `nbf` described | Compatible. Add `nbf` cheaply (whether it's required is unverified) |
| Scopes | Sends `system/*.rs`, `system/*.$export`; v1 fallback; reads granted scopes | Grants come from the registered API list; example answer "Patient.read Patient.search" ([OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)); v1 and v2 supported from November 2024 ([OAuth 2.0 Tutorial](https://fhir.epic.com/Documentation?docId=oauth2tutorial)) | Don't rely on the `scope` request; don't parse granted scopes as `system/...` |
| Discovery | metadata + smart-configuration; all endpoints must share the base URL's origin (discovery.ts) | Usually the same host. 1 of 25 probed has the token endpoint on another host. Epic documents proxies and an `Epic-Client-ID` metadata header ([OAuth 2.0 Spec](https://fhir.epic.com/Documentation?docId=oauth2)) | Relax the same-origin rule to an allow-list per connection |
| Bulk export | System `GET /$export`, optional `_since`, no `_type` (client.ts) | `Group/{id}/$export` only, no `_since`, once per 24 h per group, `_type`/`_typeFilter` supported, Binary only via `_type` | Add a Group ID setting, send `_type`, drop `_since`. Raise the 30-minute wait, since Epic recommends polling "every ten minutes" for small groups and "every thirty minutes" for larger ones ([Bulk Data Tutorial](https://fhir.epic.com/Documentation?docId=fhir_bulk_data)) |
| Write coverage | Patient, Condition, AllergyIntolerance, MedicationRequest, Encounter, vitals; notes and surgeries via OpenEMR's own API | Patient, Condition (holding tank), Allergy (holding tank), vitals and notes (existing encounter only) | **No Encounter, MedicationRequest, Procedure or FamilyMemberHistory writes**; no lab results |
| Updates | PUT on change, about 15 min after the last edit | No R4 update for Patient, Condition, Allergy or clinical notes | Automatic sync of changes can't work. Send once, create only |
| Identifiers | MRN system `<server URL>/ns/mrn`; `external_identifiers` table | Per-organization OIDs (`urn:oid:1.2.840.114350...`); Patient.identifier mixes MRN, MyChart, CEID and FHIR IDs ([Patient.Read](https://fhir.epic.com/Specifications?api=931)) | Store the Epic FHIR ID per connection; never assume an MRN system |
| Matching | Firstline import rules | `$match` "returns a matching Patient resource only if one high-confidence match is found" ([$match](https://fhir.epic.com/Specifications?api=10423)). Epic's 3+1 rule: name, legal sex, DOB and one more identifier ([Patient Searching and Matching](https://fhir.epic.com/Documentation?docId=eof_patientsearching)) | Call `$match` before any write; send full demographics |
| Codes, versions | ICD-10-CM optional; feature detection from metadata | ICD-10/SNOMED preferred; customers lag the sandbox (Feb/May vs Nov 2026) | OK as is |

### Verdict

- **Feasible to build and test now, with the public sandbox:** backend pull (token, `$match`, per-patient searches, Group `$export` with `_type`), IPS `$summary` import, a patient-facing MyChart read app, and trial writes (Patient.Create, problem and allergy holding tank, vitals and notes to a sandbox encounter). Roughly: a JKU endpoint, a Group-export path, scope handling and a looser origin check. Most of the OpenEMR client carries over.
- **Needs a real Epic customer:** any production or customer non-production use; the background user and JKU mapping; a bulk Group; note types and flowsheet IDs; deciding which encounter to file to; HL7v2 MDM/ADT; a BAA and the subscription agreement. A US hospital must want it, and its IT team controls the calendar.
- **Unrealistic:** automatic two-way sync, or pushing a full mission chart (surgeries, meds, encounters, labs) into Epic over FHIR; DCR-style self-registration; Community Connect or Carequality membership for a small NGO in the near term. The practical path for sending a patient home is a patient-carried summary plus a note through the hospital's normal intake.

### The three facts that most change what to build
1. **Epic has no FHIR create for Encounter, Procedure, MedicationRequest or lab Observation.** Vitals and notes need an existing Epic encounter, and problems and allergies land in a holding tank for review. Sending to Epic can only be a small, create-only subset, not a mirror of the OpenEMR send.
2. **Bulk export is Group-only, with no `_since` and one run per day.** The hospital defines the Group. Pull means per-patient searches, `$match` and `$summary`, not system `$export` + `_since`.
3. **Backend apps need a hosted JWK Set URL and per-customer activation; there is no DCR.** Meanwhile a read-only, patient-facing USCDI app reaches every US Epic customer automatically. The cheapest way to get a referred patient's Epic record is a MyChart sign-in, not a hospital integration.

---

## Could not verify

- Whether Epic rejects, ignores or honours a `scope` parameter on backend `client_credentials` requests (the docs show none).
- Whether `nbf` is mandatory in Epic client assertions.
- Whether sandbox Encounters exist that are open and can take notes or vitals (needs a token).
- Whether Epic objects to a public repo containing non-production client IDs, or to synthetic fixtures modelled on sandbox responses.
- Production `$export` details at real customers (Group setup, run windows); only the documentation was available.
- Real activation times; the figures above are integrator blog estimates, not Epic data.
- Direct/HISP costs for a small NGO; Carequality or TEFCA on-ramp costs.
- Behaviour outside the US: Epic's spec pages mention the Netherlands and Singapore, but I did not research international customers.
- Reddit and vendor forum threads were not checked.

## Sources

1. https://open.epic.com/EpicSupport

2. https://fhir.epic.com/Documentation?docId=epiconfhirrequestprocess

3. https://fhir.epic.com/Documentation?docId=oauth2tutorial

4. https://fhir.epic.com/Documentation?docId=oauth2

5. https://fhir.epic.com/Specifications?api=930

6. https://chat-archive.fhir.org/stream/179170-smart/topic/Epic.20backend.20services.html

7. https://fhir.epic.com/Documentation?docId=patientfacingfhirapps

8. https://fhir.epic.com/Documentation?docId=patient_facing_apps

9. https://fhir.epic.com/Documentation?docId=chlistingrequest

10. https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/.well-known/smart-configuration

11. https://open.epic.com/Endpoints/R4

12. https://fhir.epic.com/Documentation?docId=fhir_bulk_data

13. https://fhir.epic.com/Documentation?docId=implementing

14. https://fhir.epic.com/Documentation?docId=internationalpatientsummary

15. https://fhir.epic.com/Specifications?api=11219

16. https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/metadata

17. https://fhir.epic.com/Specifications

18. https://fhir.epic.com/Specifications?api=997

19. https://fhir.epic.com/Specifications?api=949

20. https://fhir.epic.com/Specifications?api=945

21. https://fhir.epic.com/Specifications?api=963

22. https://fhir.epic.com/Specifications?api=49210

23. https://open.epic.com/DesignOverview

24. https://fhir.epic.com/Specifications?api=1046

25. https://fhir.epic.com/Specifications?api=10050

26. https://fhir.epic.com/Documentation?docId=interfaces

27. https://fhir.epic.com/Documentation?docId=testingguide

28. https://docs.firstline.care/openemr/

29. https://fhir.epic.com/Documentation?docId=external_health_records_for_patient_treatment

30. https://open.epic.com/clinical/EHRtoEHR

31. https://open.epic.com/Home/Interoperate/TEFCA/IAS

32. https://www.luriechildrens.org/en/for-healthcare-professionals/referrals/epic-community-connect/

33. https://shareeverywhere.epic.com/FAQ

34. https://fhir.epic.com/Documentation?docId=testpatients

35. https://www.epic.com/MU/

36. https://fhir.epic.com/Documentation?docId=terms

37. https://fhir.epic.com/Documentation?docId=developerguidelines

38. https://nirmitee.io/blog/how-to-integrate-with-epic/

39. https://medblocks.com/training/courses/epic-integration-course/epic-backend-integration-production

40. https://topflightapps.com/ideas/how-integrate-health-app-with-epic-ehr-emr/

41. https://fhir.epic.com/Specifications?api=931

42. https://fhir.epic.com/Specifications?api=10423

43. https://fhir.epic.com/Documentation?docId=eof_patientsearching

Local evidence (not URLs): `apps/web/lib/fhir/remote/{keys,register,discovery,client,types,export}.ts`; `the local research folder (not in the repo) /raw/epic/probe-summary.md`; `raw/epic/endpoint-origin-check.json`; `raw/epic/api/*.txt` (spec JSON rendered to text).
