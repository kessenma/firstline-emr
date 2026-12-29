# Firstline ↔ Oracle Health (Cerner Millennium): how possible is patient exchange?

*Research briefing for Kyle. Written 2026-12-29. Live probe of the open sandbox ran 2026-12-29 01:48 EST. Samples are in `the local research folder (not in the repo) /samples/oracle-health/`.*

## Short answer

- **Reading from Millennium:** you can build and test this now. Writing back can be built against the docs now, but can only be tested once you register (free) for the secure sandbox, and in practice it needs a real hospital customer.
- **Reading the open sandbox:** it works with no login, and the data is US Core-flavoured R4. Firstline's importers will have to cope with Millennium's own code systems and extensions (see §6).
- **Things your OpenEMR client code does that won't work on Oracle:**
  - Dynamic client registration: Oracle doesn't offer it.
  - System-level `$export`: only Group and Patient export exist.
  - The same-origin rule in discovery: Oracle's token server is on a different host from its FHIR server.
  - Sending prescriptions as `MedicationRequest` orders: Oracle only accepts *patient-reported* meds.
- **What a small mission organisation would really use with a Cerner hospital:** C-CDA documents and Direct messages. Next comes a patient-authorised consumer app. A FHIR write app that the hospital provisions comes last.

---

## 1. Access: developer program, registration, app types, activation

| Item | What Oracle documents |
|---|---|
| Name and location | code.cerner.com now redirects to the "Oracle Health Developer Program" page ([oracle.com](https://www.oracle.com/health/developer/)). fhir.cerner.com now redirects into Oracle Help Center under "Oracle Health Millennium Platform" ([docs](https://docs.oracle.com/en/industries/health/millennium-platform-apis/)). The old Cerner names still show up as "Cerner Ignite APIs for Millennium" ([bulk docs](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfbda/bulk_data_access.html)). |
| Console | Apps are registered in "code Console". The fees page links to `code-console.cerner.com` ([fees](https://wiki.cerner.com/display/APIDoc/Millennium+Platform+API+Access+and+Fees+for+Registering+an+App)). |
| Account | "A free CernerCare account is required to register applications." ([auth framework](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework)) |
| Cost to register | The APIs are "made available by Oracle free of charge to you in the Oracle Health Developer sandbox environment" ([terms PDF](https://www.oracle.com/contracts/docs/terms-and-conditions-oracle-health-api.pdf)). The optional paid partner services are listed in §7. |
| App types | **Consumer access** (patient). **Provider or system access**. A system account is created when you register "an application type of System or an application privacy of Confidential" ([fees](https://wiki.cerner.com/display/APIDoc/Millennium+Platform+API+Access+and+Fees+for+Registering+an+App), [auth](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework)). Bulk export needs "a Millennium Bulk Data SMART application" ([bulk](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfbda/bulk_data_access.html)). |
| Consumer apps | "After registering, your app will be provisioned for all active Millennium Platform and Soarian Clinicals FHIR API consumer access endpoints" ([fees](https://wiki.cerner.com/display/APIDoc/Millennium+Platform+API+Access+and+Fees+for+Registering+an+App)). The endpoint list is published on GitHub ([patient endpoints](https://wiki.cerner.com/display/APIDoc/Overview+of+Millennium+Platform+Public+Endpoints+for+Patients)). |
| Provider/system apps | "After registering, your app will be available for Oracle Health Developer Program customers to consider for implementation." ([fees](https://wiki.cerner.com/display/APIDoc/Millennium+Platform+API+Access+and+Fees+for+Registering+an+App)) The terms add: "Your Developed App must be approved in writing and registered for use by the applicable Oracle client before Oracle will enable your Developed App", with direct-to-consumer apps excepted ([terms](https://www.oracle.com/contracts/docs/terms-and-conditions-oracle-health-api.pdf)). |
| How a hospital turns an app on | The hospital files separate service requests (SRs) with Oracle to "Cerner Ignite APIs for Millennium". One SR asks for the app ID and client ID to be "provisioned against the tenant ID". Another, "if the application uses FHIR APIs", maps the "codable concepts" the app uses. If applicable there is also a PECA form and SMART setup in PowerChart/FirstNet. "Each service request (SR) listed below must be a separate SR." ([provisioning](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+SMART+Application+Provisioning)) For global (non-US) customers: "Currently, only the FHIR APIs are supported globally." ([same](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+SMART+Application+Provisioning)) |
| Shared small-hospital domains | Self-service provisioning "does not apply to Oracle Health CommunityWorks, PowerWorks, or Continuum customers (shared domain customers)" ([provisioning](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+SMART+Application+Provisioning)). In multi-tenant domains, "If your application performs API write transactions or is an embedded SMART launch, you must complete Oracle Validated Integration (OVI)". CommunityWorks is the package "for community and critical access organizations" ([multi-tenant](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Multi-Tenant+Domains)). |
| Dynamic registration | Not offered. Registration is manual in code Console ([auth](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework)). The live secure-sandbox `smart-configuration` has no `registration_endpoint` ([probe](https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/.well-known/smart-configuration)). |

**How system accounts sign in.** Oracle documents two methods ([auth](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework)):

- **Client secret:** HTTP Basic with `grant_type=client_credentials`, using the system account's ID and secret. Confidential clients "are issued customer secrets, which are managed through Cerner Central system accounts."
- **Signed JWT:** this is "the appropriate mode of authentication for Bulk Data Access". Clients "must also preregister their JSON Web Key Sets (JWKS)" in System Account Management.

The secure sandbox's live `smart-configuration` advertises ([probe](https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/.well-known/smart-configuration)):

- `token_endpoint_auth_methods_supported: ["client_secret_basic","private_key_jwt"]`
- `token_endpoint_auth_signing_alg_values_supported: ["RS384","ES384"]`
- `code_challenge_methods_supported: ["S256"]`
- capabilities that include `client-confidential-asymmetric`, `launch-ehr`, `permission-offline` and `permission-v2`

So Firstline's RS384 private_key_jwt client and its PKCE S256 flow match what the server advertises. Access tokens last "570 seconds (approximately 10 minutes)", and `offline_access` refresh tokens are supported ([auth](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework)).

## 2. Reading from Millennium FHIR R4

**Resources.** The R4 endpoint list covers these resources ([REST endpoints](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/rest-endpoints.html)):

Account, AllergyIntolerance, Appointment, Basic, Binary (incl. `$autogen-ccd-if`), CarePlan, CareTeam, ChargeItem, Communication, Condition, Consent, Coverage, Device, DiagnosticReport, DocumentReference (incl. `$docref`), Encounter, FamilyMemberHistory, Goal, Immunization, InsurancePlan, Location, Media, MedicationAdministration, MedicationDispense, MedicationRequest, NutritionOrder, Observation, Organization, Patient, Person, Practitioner, Procedure, Provenance, Questionnaire(Response), RelatedPerson, Schedule, ServiceRequest, Slot, Specimen, plus batch `POST /`.

**MedicationStatement is not in the R4 list.** The open sandbox returned 404 for it (probe-log #13).

**Bulk Data.**

- "Oracle Cerner supports the Group Export operation and the Patient Export operation". Group export follows "v1.0.1 of the FHIR Bulk Data Access (Flat FHIR) Implementation Guide", and Patient export follows v2.0.0 ([bulk](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfbda/bulk_data_access.html)).
- "The Patient Export operation does not support an export of all patients. A list of patients IDs must be provided in the request." For Group export, "client application developers must work with healthcare organizations to identify the available groups to be exported" ([bulk](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfbda/bulk_data_access.html)).
- **There is no system-level `/$export`.** The secure sandbox CapabilityStatement lists `export` only on `Group` and `Patient` ([secure metadata](https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/metadata)).
- "Open endpoints do not support bulk export workflows", and the bulk sandbox is `https://fhir-ehr.cerner.com/r4/ec2458f2-…` ([bulk](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfbda/bulk_data_access.html)).

**Patient standalone access (the Cures Act API).**

- The patient persona has its own authorize endpoint and its own FHIR host: `fhir-myrecord.cerner.com` ([service root](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/srv_root_url.html), [auth](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework)).
- Its smart-configuration lists `context-standalone-patient` ([probe](https://fhir-myrecord.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/.well-known/smart-configuration)).
- Consumer apps are auto-provisioned to every production endpoint (§1).

**Provider EHR launch.** "Providers can access SMART applications from the PowerChart (PowerChart.exe) table of contents and the Organizer view" or from "an MPages component embedded in PowerChart" ([SMART overview](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+SMART+Overview)). The validation team checks that apps in single-patient context drop features such as patient search ([FAQ](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+FHIR+FAQs+and+Common+Issues)).

## 3. Write paths: what Oracle documents

Sources for this section:

- The swagger file ([swagger.json](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/swagger.json), version 2026.04.23).
- Each operation's own page, linked in the table below.
- The secure sandbox CapabilityStatement, which agrees: create+update for AllergyIntolerance, Condition, DocumentReference, FamilyMemberHistory and Observation; create+patch for Encounter, MedicationRequest and Patient; create only for Procedure, Practitioner, Organization and Provenance ([secure metadata](https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/metadata)).

| Resource | Interactions | Restrictions quoted from the spec |
|---|---|---|
| Patient | POST, PATCH (JSON Patch) | Auth types Provider and System ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-patient-post.html)). "At least one identifier must be provided. The provided identifier must be a reference to the Organization in which the patient is being enrolled." The name "must have a use of official" and "must include both a given and a family name." PATCH covers identifier/name/etc. ops, which need a preceding `test` op ([PATCH](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-patientid-patch.html)). |
| Condition | POST, PUT | "Currently, only conditions with a category of problem-list-item or encounter-diagnosis are supported." "Do not provide modifier fields because they cause the transaction to fail." `encounter` is "Required when the condition category code is encounter-diagnosis." Of the codings, "only one for userSelected=true and one for userSelected=false are written to Millennium." ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-condition-post.html)) PUT needs `If-Match`, and "A missing field is interpreted as nulling out" ([PUT](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-condition-id-put.html)). |
| AllergyIntolerance | POST, PUT | Provider and System. "Only the body fields mentioned below are supported. Unsupported fields are ignored." "A clinicalStatus must always be provided"; "The category code of biologic is not supported." ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-allergyintolerance-post.html)) PUT: "Missing fields are interpreted as nulling out or removing data" ([PUT](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-allergyintolerance-id-put.html)). |
| Observation | POST, PUT | "VitalSigns, Laboratory, and Imaging categories are supported. Only one category may be supplied on create." The `performer` "Must be a reference to a practitioner. Vital signs require a performer." "Components are supported only when writing observation blood pressure and pulse oximetry profiles." `encounter` is optional ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-observation-post.html)). PUT: "Both read and write scopes are required." and "Updates to patient and category are not supported." ([PUT](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-observation-id-put.html)) |
| DocumentReference | POST, PUT | Provider and System. "All provided dates must have a time component." MIME types allowed: pdf, text/plain, richtext, rtf, html, xml, xhtml. `author` "Must contain only practitioner references with valid Millennium IDs. Optional for system access. For provider access, only a single author can be provided, and it must be the authorized provider." `docStatus`: "Only final is supported for provider access. final and amended are supported for system access." `content` "Must contain only one entry"; `context` is required ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-documentreference-post.html), [PUT](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-documentreference-id-put.html)). |
| MedicationRequest | POST, PATCH | Provider and System. "the intent must be order or plan". `reported[x]` "Must be of type boolean and must be set to true." "When creating a new medication request, the status must be active." `medication[x]` "Must be of type CodeableConcept" ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-medicationrequest-post.html), [PATCH](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-medicationrequest-id-patch.html)). **In practice you can only write patient-reported (home) medications, not orders.** |
| MedicationStatement | none | Not in the R4 API ([REST endpoints](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/rest-endpoints.html)). |
| Encounter | POST, PATCH | Provider and System. Required: `resourceType`, `status`, `location`, `serviceProvider`. `location` "Cannot be provided when serviceProvider is present", and "Direct writing of class is not supported." "Encounters created with meta.security that are set with a code value of UNCERTREL are returned with an external encounter type." ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-encounter-post.html)) PATCH supports period start/end, type and extension ([PATCH](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-encounter-id-patch.html)). |
| Procedure | POST only | "Only a status code completed is supported." `subject` "Must only include references to Patient." There is no update ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-procedure-post.html)). |
| FamilyMemberHistory | POST, PUT | "You cannot add conditions while creating the family member history." ([POST](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-familymemberhistory-post.html), [PUT](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-familymemberhistory-id-put.html)) |
| Batch `POST /` | batch | `type` allowed values: `"batch"`. The only documented batch operation is "Create a new provenance." ([batch](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op--post.html)) |

**User vs system scopes.**

- The live scope list offers `system/`, `user/` and `patient/` write scopes for all of the resources above. Procedure, Practitioner and Organization get `.crs`; most others get `.crus` ([probe](https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/.well-known/smart-configuration)).
- The operation pages for Observation, Procedure and FamilyMemberHistory writes list no "Authorization Types" block. Patient, Condition (POST), AllergyIntolerance, DocumentReference, MedicationRequest and Encounter list "Provider" and "System" (pages above).
- "Requesting Authorization on Behalf of a System … is used by a covered entity itself or another entity covered under a business associate agreement." It is "only supported on resources where explicitly indicated" ([auth](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework)).

**The open sandbox is read-only.** "The open endpoint exposes read-only resources. No writes are available in sandbox without using authentication." ([service root](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/srv_root_url.html))

## 4. Platform changes (dated)

| Date | Change |
|---|---|
| Feb 22, 2025 (per secondary source) | DSTU2 end-of-support announced. "End of New Registration is set for September 3, 2025, and the final Deprecation Date is December 1, 2025." ([healthrecord.jp](https://www.healthrecord.jp/en/news/fhir_05108)) I could not read the original forum post (HTTP 403) ([forum](https://forums.oracle.com/ords/apexds/post/end-of-support-fhir-dstu2-5119)). |
| As of Dec 2025 | The DSTU2 docs say "As of December, 2025, Oracle will no longer support DSTU 2 FHIR APIs." ([DSTU2 overview](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfdap/dstu2_overview.html)) The platform home page now says "Oracle no longer supports DSTU 2 FHIR APIs." ([docs](https://docs.oracle.com/en/industries/health/millennium-platform-apis/)) **Build R4 only.** |
| Aug 13, 2025 | Oracle launched a new EHR "built on Oracle Cloud Infrastructure (OCI)", "Now available for ambulatory providers in the U.S." ([Oracle](https://www.oracle.com/news/announcement/oracle-ushers-in-new-era-of-ai-driven-electronic-health-records-2025-08-13/)) |
| Nov 18, 2025 | "Oracle Health’s next generation electronic health record (EHR) is now certified and ready for adoption by ambulatory customers in the U.S." ([Oracle](https://www.oracle.com/news/announcement/onc-certification-oracle-ehr-marks-turning-point-for-healthcare-industry-2025-11-18/)) |
| Docs version 2026.08.13 | The new EHR has a **separate** FHIR R4 API under "Oracle Health AI Application Suite". It says the endpoints "are available for customers to deploy and use. Developers are welcome and encouraged to develop against the specifications in anticipation of customer deployment." The only write operations in its OpenAPI file are `POST /Patient`, `PATCH /Appointment/{id}` and a few operations (`$autogen-ccd-if`, `$docref`, `$find`, `$book`) ([openapi.json](https://docs.oracle.com/en/industries/health/health-ai-application-suite/airap/openapi.json)). It has its own developer portal and auth framework ([suite docs](https://docs.oracle.com/en/industries/health/health-ai-application-suite/index.html)). |
| Nov 20, 2025 | Oracle Health Information Network was designated a TEFCA QHIN ([Oracle](https://www.oracle.com/news/announcement/oracle-health-secures-tefca-qhin-designation-2025-11-20/)). |
| Nov 13, 2026 | VA and DoW began participating in Oracle Health Information Network on Nov 5, 2026 ([Oracle](https://www.oracle.com/news/announcement/dept-of-veterans-affairs-and-dept-of-war-go-live-on-oracle-health-information-network-2026-11-13/)). |
| Nov 12, 2026 | The current API terms show "EFFECTIVE DATE: 11/12/26" ([terms](https://www.oracle.com/contracts/docs/terms-and-conditions-oracle-health-api.pdf)). |

What this means for you:

- Millennium R4 is still the live API surface for hospitals. Nothing I found announces a Millennium R4 retirement.
- A hospital on the *new* EHR would expose a different, mostly read-only FHIR surface. I found no public open sandbox URL for it [unverified].

## 5. Non-FHIR routes a hospital would actually use with a small outside organisation

| Route | Evidence | Fit for a humanitarian team |
|---|---|---|
| **HL7 v2** (ADT, ORU, MDM) | Oracle licenses per-interface products such as "ADTs/Demographics Incoming" and "Clinical Documents Medical Document Management Incoming", and its "Open Engine provides platform-independent interfacing between computer systems" ([licensed solutions PDF](https://www.oracle.com/contracts/docs/oracle-health-licensed-software-solution-descriptions.pdf)). | Each feed is a licensed interface that the hospital's interface team builds over a VPN/MLLP link [unverified]. **Not realistic** for a short-trip organisation. |
| **C-CDA via CommonWell/Carequality** | "Cerner was one of seven companies that founded CommonWell in 2013." ([Fierce](https://www.fiercehealthcare.com/tech/commonwell-connects-carequality-marking-a-significant-step-data-sharing)) | Firstline would have to join through a certified implementer or HIE vendor [unverified]. Medium effort; US-only. |
| **TEFCA** | Oracle's QHIN is free for *Oracle customers*: "Oracle Health customers can participate for free" ([Oracle](https://www.oracle.com/news/announcement/oracle-health-secures-tefca-qhin-designation-2025-11-20/)). | Firstline would join some QHIN as a participant or sub-participant, with a permitted purpose (treatment) [unverified]. Medium-to-long term. |
| **Direct messaging** | Cerner runs a DirectTrust-accredited HISP. It "only issues Certificates for healthcare professionals", and "The Business Associate Agreement (BAA) is a standard component of those HISP contracts" ([HISP statement](https://www.oracle.com/a/ocom/docs/corporate/acquisitions/cerner-direct-hisp-practices-statement.pdf)). | **Most realistic for referrals and discharge summaries.** Firstline (or its host clinic) gets a Direct address from any accredited HISP and sends a C-CDA or PDF to the hospital's Direct address [unverified that the target hospital routes Direct to the chart]. |
| **C-CDA over FHIR** | `GET /Binary/$autogen-ccd-if?patient=…` "Retrieves the Continuity of Care Document (CCD)" and allows Provider, Patient and System auth ([op page](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-binary-autogen-ccd-if-get.html)). | Good *pull* route once you have any token. Firstline could import a CCD as a note. |
| **Patient-mediated** | Consumer apps are auto-provisioned to every production endpoint (§1). | Realistic for **receiving** a US patient's history, if the patient has portal credentials. Weak for international mission patients. |
| **Paper/PDF via the patient** | none | Still the default fallback [unverified]. |

**Recommendation for sending a patient home** (Firstline → hospital): produce a C-CDA or PDF discharge summary and send it by Direct, or hand it to the patient.

**Recommendation for receiving a referral** (hospital → Firstline): either take the hospital's CCD/Direct message, or have the patient authorise a consumer-app pull.

## 6. Live probe of the open sandbox (2026-12-29)

- **Base:** `https://fhir-open.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d`. This is confirmed in Oracle's service-root page, which also gives the secure hosts `fhir-ehr-code.cerner.com` (non-patient) and `fhir-myrecord.cerner.com` (patient) ([service root](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/srv_root_url.html)).
- **Volume:** 85 requests via curl, about 0.6 s apart, with no auth. The full log is in `probe-log.md`.

**metadata (open)** ([live](https://fhir-open.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/metadata)):

- `fhirVersion` is 4.0.1, `name` is "OracleHealthCapabilityStatement", and `publisher` is "Oracle Health".
- There is no `software` element. `patchFormat` is `application/json-patch+json`.
- `security` is just `{"cors": true}`, with no OAuth URIs.
- Every one of the 43 resource types is `read`/`search-type` only. The only system interaction is `batch`.
- There is no `$export`.
- The secure host's metadata (fetched without login) adds the SMART `oauth-uris` extension, create/update/patch interactions, and `export` on Group and Patient ([secure metadata](https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/metadata)).

**smart-configuration (no login).** Both secure personas are covered in §1. The open host returns 404.

**Refused or empty requests:**

| Request | HTTP | Server message |
|---|---|---|
| `GET /$export`, `GET /Patient/$export`, `GET /Group` | 404 | Not Found |
| `GET /Patient` (no params) | 400 | "at least one of _id, identifier, name, family, given, birthdate, phone, email, address-postalcode, or -pageContext must be provided" |
| `GET /Condition` | 400 | "at least one of patient, subject, or _id must be provided" |
| `GET /Observation` | 400 | "at least one of _id, patient, or subject must be provided" (**category is not required** in R4) |
| `GET /Encounter?_count=5` | 400 | "at least one of _id, identifier, account, -claim, -pageContext, patient, or subject must be provided" |
| `GET /MedicationStatement?patient=…` | 404 | Not Found |
| `Observation?category=vital-signs` for one patient | 504 once | 200 on retry |

`_count=50` was ignored on Condition, which returned 99–171 entries in one page. Observation's documented maximum is 200 ([op page](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-observation-get.html)).

**Samples saved** (5 test patients, deduped by id):

| Type | Count | Shape notes useful for Firstline mappers |
|---|---|---|
| Patient | 45 | Identifier types: MRN (`urn:oid:2.16.840.1.113883.6.1000`, `urn:oid:7.7.7.7.7.7`), "Community Medical Record Number", "Military Id", plus an un-systemed "MIllennium Person Identifier" (sic). Extensions: US Core sex/race/ethnicity/birthsex. |
| Condition | 200 (cap) | Codings: SNOMED 196, ICD-10-CM 97, IMO (`http://e-imo.com/products/problem-it`) 65. Every one also carries a category of SNOMED `74188005`. Categories: 134 encounter-diagnosis, 66 problem-list-item. 175 have `encounter`. Cerner extension `diagnosis-type`. |
| AllergyIntolerance | 14 | SNOMED and RxNorm codes. Cerner `precision` extension. |
| MedicationRequest | 115 | intent `plan` 86 (all `reportedBoolean: true`), `order` 29. Codes: Cerner `…/synonym` system on all 115, RxNorm on 80. Categories: community, patientspecified, discharge, inpatient. Swedish `NLL*` extensions present. |
| Procedure | 20 | CPT 16, SNOMED 3. 3 are `entered-in-error`. |
| Encounter | 50 | class: AMB 46, IMP 3, PRENC 1. Type codes from Cerner code set 71. Identifiers `urn:oid:5.5.5.5.5.5.`. |
| Observation | 176 | vital-signs 63+, laboratory 63, plus therapy and social-history. LOINC on 149; Cerner code set 72 on 130. 135 have `encounter`, 101 have `performer`. |
| DocumentReference | 177 | `content` points at `Binary/…` URLs on the same host, in pdf/xml/html. Types: LOINC plus code set 72. |
| FamilyMemberHistory | 5 | All `relationship=FAMMEMB`, `status=partial`, no conditions. |
| MedicationStatement | 0 | Not supported (404). |

**Importer implications:**

- The importer must accept ICD-10-CM, SNOMED and IMO, and Cerner code-set URIs (`https://fhir.cerner.com/<tenant>/codeSet/<n>`).
- Ignore unknown extensions.
- Treat a `MedicationRequest` with `reportedBoolean: true`/`intent: plan` as Firstline's home medication (MedicationStatement-like).
- Identifiers are scoped to the tenant: "no ids or identifiers in the Millennium EHR are intended to be used outside of the context of their complete URL" ([service root](https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/srv_root_url.html)).

## 7. Cost, legal and timelines

**Fees** ([fees page](https://wiki.cerner.com/display/APIDoc/Millennium+Platform+API+Access+and+Fees+for+Registering+an+App)):

- OPN Membership Level 1: "$5000 Annual fee"
- Oracle Health Millennium Platform Subscription: "$5000 Annual fee (per application)"
- Oracle Integration Validation Expertise: "$8500 One-time fee"
- Oracle says "These services are not required to develop and deploy apps" and "The pricing is subject to change."
- The terms add: "Additional fees may apply to you or your Oracle Health client for use of Oracle Proprietary APIs outside the Oracle Health Developer sandbox" ([terms](https://www.oracle.com/contracts/docs/terms-and-conditions-oracle-health-api.pdf)).
- **Exception:** in multi-tenant (CommunityWorks etc.) domains, OVI is *mandatory* for write apps (§1).

**Terms that matter for an open-source project** ([terms](https://www.oracle.com/contracts/docs/terms-and-conditions-oracle-health-api.pdf)):

- **Your code is yours:** "You retain all right, title, and interest … to your Developed App". The copy/distribute ban targets "the Oracle Health APIs", not your client. Publishing Firstline's client code looks fine (my reading, not legal advice).
- **Credentials:** "Developer credentials (such as passwords, keys, and client IDs) are intended to be used by you. You will keep your credentials confidential". Never commit client IDs. Make them per-deployment config.
- **Testing results:** you may not "perform or disclose any benchmarking, performance or availability testing" without approval. Don't publish latency or 504 statistics from probes.
- **Sandbox data:** "Oracle retains all right, title, and interest … to … Oracle data and information". No clause grants a right to redistribute sandbox records. **My judgement: don't commit the raw samples to the public repo.** Use them locally to derive synthetic fixtures with the same *shape* (systems, extensions, categories), or ask Oracle in writing. Applicability: "By accessing or using Oracle Health API(s), you are agreeing to these terms", so they arguably cover the open sandbox even without an account.

**BAA:**

- The terms say "you are not a supplier to or downstream business associate (as defined under HIPAA) of Oracle" ([terms](https://www.oracle.com/contracts/docs/terms-and-conditions-oracle-health-api.pdf)). So any BAA is with the *hospital*.
- System access is described as for "a covered entity itself or another entity covered under a business associate agreement" ([auth](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework)).
- Expect a hospital to require a BAA and a security review.

**Security review.** The validation packet asks for a "Threat model", "Static analysis, dynamic analysis, dependency vulnerability check", TLS reports, and patching and privacy policies ([FAQ](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+FHIR+FAQs+and+Common+Issues)).

**Timelines.** Oracle publishes the steps (separate SRs, code mapping, PECA, PowerChart setup) but no durations ([provisioning](https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+SMART+Application+Provisioning)). Expect months, not weeks [unverified].

## 8. Fit with Firstline's code

Sources for the Firstline column: the task brief, plus `apps/web/lib/fhir/remote/{client,discovery,http,register,types}.ts` and `send/plan.ts`.

| Area | Firstline today (OpenEMR) | Oracle Health needs | Work |
|---|---|---|---|
| Registration | Dynamic registration (`register.ts`); the admin then enables the client | Manual code Console registration. The hospital provisions by SR. No `registration_endpoint` | Add a manual connection mode (paste client ID, upload JWKS) |
| Endpoint origin | `http.ts` throws `the server pointed to another address` if the token/authorize URL is not on the FHIR origin | Token is at `authorization.cerner.com`; FHIR is at `fhir-ehr.cerner.com` (probe) | **Blocking.** Allow an issuer allow-list or trust the smart-configuration origins |
| Pull auth | private_key_jwt, RS384, client_credentials | Same: RS384/ES384, JWKS pre-registered in System Account Management | Reuse; document the JWKS upload |
| Pull scopes | Includes `api:fhir`, `system/*.$export`, `system/Group.rs`, `system/Patient.$export` | Scope list has `system/<R>.read/.rs`; no Group read or `$export` scopes listed (probe) | Trim scopes per server; v1/v2 fallback already exists |
| Bulk | `GET [base]/$export` (`client.ts`) | Only `Group/[id]/$export` (groups are chosen with the hospital) or `Patient/$export` with listed IDs | Add Group/Patient kick-off; status/ndjson handling is reusable |
| Send auth | auth code + PKCE S256 + offline_access, `user/*.write` | Supported (S256, `permission-offline`, `user/*.crus`). Provider writes are bound to the logged-in Millennium user | Reusable, but needs a Millennium user login, so it really means a hospital clinician using Firstline |
| Patient | POST/PUT | POST needs an identifier with `assigner` = enrolling Organization and an official name. Update is PATCH only | Usually search-and-match an existing patient instead of creating |
| Condition | ICD-10-CM problems | problem-list-item or encounter-diagnosis. Encounter is required for diagnoses. ICD-10 is accepted on read; write codings beyond the first two are dropped | Map to problem-list-item; check code mapping per tenant |
| Allergy | POST | Supported (Provider/System) | Small |
| Vitals (Observation) | One Observation per value | Vital signs "require a performer" (Practitioner with a Millennium ID); supported LOINC list; BP as components | Needs a Practitioner mapping; restructure BP |
| Prescriptions (MedicationRequest orders) | Order per line | Create only with `reportedBoolean: true`, intent order/plan, status active | Send as reported/home meds, or as a document |
| Encounter | POST/PUT | POST needs location **or** serviceProvider. Update is PATCH only. UNCERTREL marks it as external | Mark mission visits as external encounters |
| Surgeries (Procedure) | OpenEMR non-FHIR API | FHIR POST, `status=completed` only, no update | Simpler than OpenEMR; no edits |
| Notes (DocumentReference) | OpenEMR non-FHIR API | POST with LOINC type, one content item, `context` required, Millennium practitioner author, time on every date | Feasible with a system account; best channel for the whole trip summary |
| Batch | One resource per request | Batch exists but only documents Provenance | Keep one-by-one |
| Identifiers | Firstline MRN system | Tenant-scoped ids; several MRN OIDs per site | Store Oracle tenant + id per link |
| Auto-send | Firstline → OpenEMR | Needs a long-lived authorisation (offline token or system account) granted by the hospital | Only with a provisioned customer |

## Verdict

**Read path: feasible to build and test now.**

- Open-sandbox imports can be tested today with the saved samples.
- The secure and bulk sandboxes are free after a CernerCare account (§1).

**Write path: needs a real customer.**

- You can code it against the spec and smoke-test in the secure sandbox after registering.
- But production writes need the hospital to provision the app, map codes and grant a BAA. In CommunityWorks-type small-hospital domains they also need paid OVI.
- Prescriptions can't be sent as orders at all.

**For the mission use case, a live bidirectional FHIR link is unrealistic in the near term.** Ship C-CDA/PDF export plus Direct, and keep a consumer/patient-authorised import as the realistic way to receive records from Cerner sites.

---

## Could not verify

- The original DSTU2 end-of-support forum post (HTTP 403). Its dates come from a secondary source.
- Whether a public open sandbox exists for the new Oracle Health EHR (AI Application Suite) FHIR API, and its auth details.
- Typical provisioning, validation and security-review durations at a real hospital.
- Whether the open sandbox data has any explicit licence. None was found, so the default is Oracle's ownership clause.
- The exact Group-export and status/ndjson behaviour, because bulk needs authentication.
- How a Firstline organisation would join CommonWell, Carequality or a TEFCA QHIN, and at what cost.
- Whether a given hospital routes inbound Direct messages into PowerChart.
- Firstline docs site claims (docs.firstline.care/openemr). The comparison used the task brief and the repo code, not the docs site.

## Sources

- https://www.oracle.com/health/developer/
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/r4_overview.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/srv_root_url.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/rest-endpoints.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/swagger.json
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-patient-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-patientid-patch.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-condition-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-condition-id-put.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-allergyintolerance-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-allergyintolerance-id-put.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-observation-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-observation-id-put.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-observation-get.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-documentreference-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-documentreference-id-put.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-medicationrequest-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-medicationrequest-id-patch.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-encounter-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-encounter-id-patch.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-procedure-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-familymemberhistory-post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-familymemberhistory-id-put.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op--post.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfrap/op-binary-autogen-ccd-if-get.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfbda/bulk_data_access.html
- https://docs.oracle.com/en/industries/health/millennium-platform-apis/mfdap/dstu2_overview.html
- https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+Authorization+Framework
- https://wiki.cerner.com/display/APIDoc/Millennium+Platform+API+Access+and+Fees+for+Registering+an+App
- https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+SMART+Application+Provisioning
- https://wiki.cerner.com/display/APIDoc/Oracle+Health+Multi-Tenant+Domains
- https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+SMART+Overview
- https://wiki.cerner.com/display/APIDoc/Oracle+Health+Millennium+Platform+FHIR+FAQs+and+Common+Issues
- https://wiki.cerner.com/display/APIDoc/Overview+of+Millennium+Platform+Public+Endpoints+for+Patients
- https://www.oracle.com/contracts/docs/terms-and-conditions-oracle-health-api.pdf
- https://www.oracle.com/contracts/docs/oracle-health-licensed-software-solution-descriptions.pdf
- https://www.oracle.com/a/ocom/docs/corporate/acquisitions/cerner-direct-hisp-practices-statement.pdf
- https://docs.oracle.com/en/industries/health/health-ai-application-suite/airap/openapi.json
- https://docs.oracle.com/en/industries/health/health-ai-application-suite/index.html
- https://www.oracle.com/news/announcement/oracle-ushers-in-new-era-of-ai-driven-electronic-health-records-2025-08-13/
- https://www.oracle.com/news/announcement/onc-certification-oracle-ehr-marks-turning-point-for-healthcare-industry-2025-11-18/
- https://www.oracle.com/news/announcement/oracle-health-secures-tefca-qhin-designation-2025-11-20/
- https://www.oracle.com/news/announcement/dept-of-veterans-affairs-and-dept-of-war-go-live-on-oracle-health-information-network-2026-11-13/
- https://www.fiercehealthcare.com/tech/commonwell-connects-carequality-marking-a-significant-step-data-sharing
- https://www.healthrecord.jp/en/news/fhir_05108 (secondary)
- https://forums.oracle.com/ords/apexds/post/end-of-support-fhir-dstu2-5119 (not readable, 403)
- Live: https://fhir-open.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/metadata
- Live: https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/metadata
- Live: https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/.well-known/smart-configuration
- Live: https://fhir-myrecord.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/.well-known/smart-configuration
