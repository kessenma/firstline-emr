# Open-source EMRs/EHRs: who Firstline could exchange patients with over FHIR

*Briefing 03, written 2026-12-29 for Kyle. Epic and Oracle Health are covered in other briefings. OpenEMR, which Firstline already supports ([Firstline docs](https://docs.firstline.care/openemr/)), is used here only as the baseline. Effort estimates and verdicts are my own judgement and are labelled that way. Live probes were read-only GETs on 2026-12-29. Samples are under `the local research folder (not in the repo) /samples/`.*

## Bottom line

- **OpenMRS is the one that matters.** It reports "Over 8,100 sites" and "over 80 countries" ([OpenMRS impact](https://openmrs.org/our-impact/)). Its FHIR2 module accepts create and update for Patient, Condition, AllergyIntolerance, Encounter and Observation ([O3 docs: FHIR API](https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/)). It has a live dev server and a Docker image. One integration also covers Bahmni, Ozone, KenyaEMR and UgandaEMR, because they all run the same FHIR2 module.
- **OpenMRS is not OpenEMR, though.**
  - No SMART Backend Services: the SMART module's own README says `client_credentials` is "Not implemented" ([openmrs-module-smartonfhir](https://github.com/openmrs/openmrs-module-smartonfhir)).
  - No `$export`: the live probe got a 400. The module's authors write "bulk export was not designed into the new FHIR module" ([FHIRing up OpenMRS, PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC11141833/)).
  - Auth is Basic or session.
  - No MedicationRequest create, and no Procedure or DocumentReference at all (live CapabilityStatement, [dev3 metadata](https://dev3.openmrs.org/openmrs/ws/fhir2/R4/metadata)).
  - Codes must resolve to OpenMRS concepts.
- **Medplum** is the cleanest fit for Firstline's existing SMART code. Its live discovery document advertises `client_credentials`, `private_key_jwt` with RS384, `system/*.cruds` scopes and a registration endpoint ([Medplum smart-configuration](https://api.medplum.com/.well-known/smart-configuration), [Medplum OIDC config](https://api.medplum.com/.well-known/openid-configuration)). But it is a platform people build on, not something mission partners run.
- **Most of the rest are not worth it now.** Each is either dead (HospitalRun), dormant (LibreHealth), read-only or stale on FHIR (GNU Health), without FHIR (Open Hospital), not a patient-level EMR (DHIS2), a different standard (openEHR/EHRbase), or regional (OSCAR/Open-O in Canada, VistA).

## Summary table

"Read coverage" counts how many of Firstline's 11 mapped types (Patient, Condition, AllergyIntolerance, MedicationRequest/Statement, Procedure, FamilyMemberHistory, Encounter, Observation, DocumentReference, Practitioner, Organization) the server offers. "Write" means create/update over FHIR. Where a probe ran, cells come from the live CapabilityStatement; otherwise from the cited docs.

| System | Alive? (latest activity) | FHIR / how offered | Read coverage | FHIR write | Bulk `$export` | Auth | DCR | Docker | Public demo | Licence | Verdict (mine) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| OpenMRS (O3 RefApp + FHIR2) | Yes: FHIR2 4.3.0 (2026-09-15), core 2.8.10 (2026-10-06) | R4 (and R3) module on HAPI | 7/11 (no Procedure, DocumentReference, Organization, FamilyMemberHistory; MedicationStatement → MedicationRequest) | Patient, Condition, Allergy, Encounter, Observation, Practitioner, Medication; **not** MedicationRequest | No | Basic, session; SMART app launch via Keycloak + module (no backend services) | No (Keycloak-side only) | Yes | dev3 (o3/test3 behind Cloudflare) | MPL-2.0 | Needs an adapter-sized extension (medium) |
| Bahmni | Yes: bahmni-docker pushed 2026-12-24 | OpenMRS FHIR2 (older) + Bahmni file export | 7/11 | Same as OpenMRS | No (file export module) | Same as OpenMRS | No | Yes | Yes, published creds | AGPL-3.0 | Same work as OpenMRS + small |
| Ozone HIS | Yes: 1.0.0 (2026-12-23) | OpenMRS FHIR2; FHIR between OpenMRS, SENAITE, Odoo | 7/11 | Same as OpenMRS | No | OpenMRS + Keycloak SSO | No | Yes | "Book a demo" only | MPL-2.0 | Same work as OpenMRS |
| KenyaEMR / UgandaEMR | Yes (UgandaEMR 5.1.0, 2026-07-21); KenyaEMR module repo archived | OpenMRS FHIR2 + national IGs | 7/11 | Same as OpenMRS | No | Same as OpenMRS | No | Not checked | UgandaEMR has a demo page (not probed) | OpenMRS-based | Same work as OpenMRS + national profiles |
| Medplum | Yes: v5.3.1 (2026-12-17) | Native R4 server | 11/11 | All, full CRUD | Yes (system + Group) | OAuth2, Basic, SMART, client_credentials + private_key_jwt | Yes (`/oauth2/register`) | Yes | api.medplum.com (metadata public; data needs sign-up) | Apache-2.0 | Works with small changes |
| OpenSRP 2 / Google Open Health Stack | Yes: fhircore v2.2.2 (2025-11-10), pushed 2026-12-22 | FHIR-native Android app syncing to a HAPI FHIR server | Depends on the HAPI deployment | HAPI server: yes [unverified] | HAPI: yes [unverified] | Keycloak OAuth2 + FHIR Info Gateway | Not found | Yes (HAPI) [unverified] | None found | Apache-2.0 | Small–medium; low priority |
| DHIS2 (tracker) | Yes: dhis2-core pushed 2026-12-29 | No FHIR API in core; Camel routes, IPS mapping; old adapter archived | n/a | Via middleware only | No | DHIS2 auth | No | Yes [unverified] | Not probed (no FHIR in core) | BSD-3-Clause | Needs an adapter; not now |
| GNU Health | HIS 5.0 (2025-07); FHIR server 0.9b7 (2023-10) | Separate Flask server, pre-R4 resource names | 6/11 (read-only) | **None** | No | Tryton user login | No | Not found | FHIR test URL dead | GPL [unverified] | Not worth it now |
| Open Hospital (ISF) | Yes: v1.15.2 (2026-10-12) | **No FHIR**; REST + JWT | 0 | None | No | JWT | No | Yes | Not checked | GPL-3.0 | Needs an adapter; not now |
| LibreHealth EHR | Dormant: last GitLab commit 2022-11; GitHub pushed 2023-09 | FHIR API repo last commit 2017 | ? | ? | ? | ? | ? | ? | ? | — | Not worth it |
| OSCAR / Open-O | Open-O active (pushed 2026-12-08) | Only Ontario provincial FHIR integrations (DHIR etc.) | n/a | n/a | No | — | — | Via OpenOSP | No | GPL-2.0 | Not worth it |
| VistA / WorldVistA | VistA repo active, but the FHIR server is an experiment (2 stars) | Community M-based FHIR server | Partial | Custom `/addpatient` | No | — | — | Synthea/VEHU runbooks | No | Apache-2.0 | Not worth it |
| HospitalRun | **Dead**: archived; last release 2020-11 | — | — | — | — | — | — | — | — | MIT | Drop |
| EHRbase / openEHR | Yes: v2.40.0 (2026-12-08) | Not FHIR (openEHR REST); bridges: openFHIR, archived FHIR Bridge | n/a | Via mapping engine | No | — | — | Yes [unverified] | openFHIR sandbox | Apache-2.0 | Needs an adapter; not now |
| OpenELIS Global 2 / SENAITE | Yes: OpenELIS 3.3.0 (2026-10-20); SENAITE 2.6.0 (2025-04) | Lab FHIR workflow (Task/ServiceRequest/DiagnosticReport) | Lab only | Lab orders/results | No | — | — | Yes [unverified] | Not checked | MPL-2.0 / GPL-2.0 | Not relevant now |
| Tamanu (BES, Pacific) | Active per vendor; source repo 404 on GitHub | "HL7 FHIR compliant API" | Unknown | Unknown | Unknown | Unknown | Unknown | Unknown | Demo login page | "open source" (licence unverified) | Not now; ask BES |
| Community Health Toolkit | Yes: 5.3.3 (2026-11-02) | FHIR via OpenHIM mediator to a FHIR server / OpenMRS | Patient + reports | Through mediator | No | — | — | Yes [unverified] | Not checked | AGPL-3.0 | Not now |

Where the activity cells come from: GitHub release and repo API calls on 2026-12-29 ([fhir2 releases](https://github.com/openmrs/openmrs-module-fhir2/releases), [core releases](https://github.com/openmrs/openmrs-core/releases), [Ozone releases](https://github.com/ozone-his/ozone/releases), [Medplum](https://github.com/medplum/medplum), [fhircore](https://github.com/opensrp/fhircore), [EHRbase releases](https://github.com/ehrbase/ehrbase/releases), [OpenELIS](https://github.com/DIGI-UW/OpenELIS-Global-2), [SENAITE](https://github.com/senaite/senaite.core), [CHT](https://github.com/medic/cht-core), [Open Hospital releases](https://github.com/informatici/openhospital/releases), [UgandaEMR releases](https://github.com/METS-Programme/openmrs-module-ugandaemr/releases), [KenyaEMR module](https://github.com/palladiumkenya/openmrs-module-kenyaemr), [HospitalRun frontend](https://github.com/HospitalRun/hospitalrun-frontend), [LibreHealth GitHub](https://github.com/LibreHealthIO/lh-ehr), [Bahmni docker](https://github.com/Bahmni/bahmni-docker)).

---

## 1. OpenMRS (FHIR2 module, O3 reference application)

**Adoption.** OpenMRS reports "Over 22 million patients", "Over 8,100 sites" and implementation "in over 80 countries". On FHIR specifically it says "hundreds using the FHIR (interoperability) standard baked into OpenMRS" ([OpenMRS impact](https://openmrs.org/our-impact/)). A 2024 paper by the FHIR module team gives an older figure: "over 6000 health facilities in more than 45 low- and middle-income countries" ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC11141833/)). Many mission destinations in sub-Saharan Africa run OpenMRS or one of its distributions (see §2–4), so a patient handed back to a local hospital may well land in one.

**Activity.** FHIR2 has two release lines: 4.3.0 (2026-09-15) and 2.5.2 (2026-09-29). Core 2.8.10 came out 2026-10-06. The repos were pushed in December 2026 ([fhir2 releases](https://github.com/openmrs/openmrs-module-fhir2/releases), [core releases](https://github.com/openmrs/openmrs-core/releases)).

**FHIR.** The docs say the FHIR2 module "exposes clinical data as HL7 FHIR R4 resources at `/openmrs/ws/fhir2/R4`". They add that it "also serves an R3 (STU3) endpoint" ([O3 docs: FHIR API](https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/)). The live CapabilityStatement on dev3 reports `fhirVersion` 4.0.1, 24 resource types, no `security` block and no system operations ([dev3 metadata](https://dev3.openmrs.org/openmrs/ws/fhir2/R4/metadata)). Saved as `samples/openmrs/metadata.json`.

**Read coverage of Firstline's list.**
- Present: Patient, Condition, AllergyIntolerance, MedicationRequest (plus Medication), Encounter, Observation, Practitioner.
- Missing on the live server: Procedure, DocumentReference, Organization, FamilyMemberHistory. Searches returned 404. The probe log is in `samples/openmrs/probe-log.md`.
- MedicationStatement does not exist. MedicationRequest maps to `DrugOrder`. Encounter "covers both OpenMRS encounters and visits", and Condition "covers both the `Condition` table and encounter diagnoses" ([O3 docs](https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/)).
- `$everything` returns a patient's Observations, Allergies, DiagnosticReports, Encounters, MedicationRequests and ServiceRequests "but not conditions" ([O3 docs](https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/)).

**Write.** The docs table and the live CapabilityStatement agree:
- Create, update, patch and delete work for Patient, Condition, AllergyIntolerance, Encounter, Observation, Practitioner, Location and Medication.
- **MedicationRequest is read, search and patch only** ([O3 docs](https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/), [dev3 metadata](https://dev3.openmrs.org/openmrs/ws/fhir2/R4/metadata)).
- "No resource supports history". A `PUT` to a missing id "normally fails", except for Location, Medication, Practitioner and Task when upsert is enabled ([O3 docs](https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/)).
- Real-world writes exist: the Community Health Toolkit mediator POSTs Patients and form data into OpenMRS over FHIR. It warns that "Any data sent from CHT to OpenMRS needs to map to a concept in OpenMRS" ([CHT docs](https://docs.communityhealthtoolkit.org/building/interoperability/openmrs/)).

**Bulk export.** No. `GET /$export` on dev3 returned HTTP 400 (not supported). The module's own paper says "bulk export was not designed into the new FHIR module" ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC11141833/)). Paging defaults to 10 results "and the maximum is 100" ([O3 docs](https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/)).

**Auth.**
- "FHIR requests use the same OpenMRS session as REST". A request with "an `Authorization: Basic` header and no session is authenticated on the spot" ([O3 docs](https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/)).
- SMART comes from an add-on: openmrs-module-smartonfhir plus Keycloak ([OpenMRS wiki: Keycloak for SMART](https://openmrs.atlassian.net/wiki/spaces/docs/pages/26938126/Using+Keycloak+for+SMART-on-FHIR+Support)). Its README says "It does not issue tokens", lists "Backend Services (`client_credentials`) | Not implemented", and says granular scopes are "parsed and advertised, never enforced" ([smartonfhir README](https://github.com/openmrs/openmrs-module-smartonfhir)).
- dev3 returns 404 for `/.well-known/smart-configuration`.
- Dynamic client registration would have to be Keycloak's, not OpenMRS's. I found no OpenMRS documentation for it.

**Test servers.**
- Demo credentials are published on the [OpenMRS demo page](https://openmrs.org/demo/).
- `dev3.openmrs.org` "tracks the latest frontend and backend builds" ([O3 docs: local backend](https://o3-docs.openmrs.org/en-US/docs/backend/local-backend/)). On 2026-12-29 it was the only host reachable by curl; o3, test3, demo and o2 returned Cloudflare 403 challenges.
- Docker image: `openmrs/openmrs-reference-application-3-backend` ([Docker Hub](https://hub.docker.com/r/openmrs/openmrs-reference-application-3-backend)).
- Licence: "Mozilla Public License, version 2.0" ([openmrs-core LICENSE](https://github.com/openmrs/openmrs-core/blob/master/LICENSE)).

**What the samples show.** 5 demo patients; full counts are in the closing summary.
- Conditions, allergies and observations are coded with an OpenMRS concept UUID, CIEL and SNOMED (some LOINC). None of the 195 sampled Conditions carried ICD-10.
- Medication orders use `medicationReference` → Medication, which is an OpenMRS Drug.
- Encounter types use `http://fhir.openmrs.org/code-system/encounter-type`, and visits appear as Encounters too.

**What Firstline would need beyond the OpenEMR work** (my assessment):
1. **A new auth mode:** an HTTP Basic service account for both pull and send, stored like the OpenEMR secrets. SMART backend services and DCR don't exist here. Auth-code + PKCE only works if the site runs Keycloak and the SMART module.
2. **Pull without `$export`:** page through `Patient?_lastUpdated=gt…&_count=100`, then per-patient searches (`Encounter?patient=…&_revinclude=Observation:encounter`, `Condition?patient=…`, `AllergyIntolerance?patient=…`). This reuses the import preview/undo pipeline but replaces the bulk job runner.
3. **Terminology on send:** codes must resolve to OpenMRS concepts. The paper says the module supports "ICD10 and 11, SNOMED-CT, and LOINC" ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC11141833/)). Whether a given server maps ICD-10-**CM** codes depends on its concept dictionary. That is my concern, not verified: CIEL's ICD mappings are, as I understand it, ICD-10 WHO. Send SNOMED alongside ICD-10-CM where Firstline has it, and handle 422s.
4. **Encounter context:** Encounter.type must be an OpenMRS encounter type, and location and visit must exist [unverified; inferred from the sampled Encounter codings]. That means site-specific config (a location and encounter-type picker at connect time).
5. **Medications, surgeries and documents through OpenMRS's REST API**, the same pattern as OpenEMR's own API for documents and surgeries.
   - MedicationRequest can't be created over FHIR. Options are REST `order`, or sending a note/Observation.
   - Procedure and DocumentReference aren't offered. OpenMRS REST attachments and an encounter note would be the fallback [unverified that the attachments module is on every distribution].
6. **Patient identifiers:** OpenMRS patients need an identifier of a configured identifier type. Fetch one from the server's ID generator or send Firstline's ID as a configured type [unverified; check on a local Docker server].

**Effort (my estimate): medium.** Auth and read are small. Write needs concept/encounter-type mapping and REST fallbacks, and that is most of the work.

## 2. Bahmni

**Adoption.** "500+ Sites. 50+ Countries. 4K+ Users. 2M+ Patient Records" ([Bahmni implementations](https://www.bahmni.org/implementations)). The home page says "20M+ Patient Records" instead ([Bahmni home](https://www.bahmni.org/)), so the two Bahmni pages disagree by 10x. The DPG registry says "Over 500 implementations across 50 countries - predominantly in Africa and Asia" ([DPG](https://www.digitalpublicgoods.net/r/bahmni)). It markets itself as a "Hospital System For Low Resource Settings" and features "CURE International’s hospitals" ([Bahmni home](https://www.bahmni.org/)). CURE runs surgical hospitals, which makes Bahmni the closest match to Firstline's surgical-mission handoff [CURE description unverified].

**FHIR.** "Bahmni supports FHIR out-of-the-box via the underlying OpenMRS components". Bahmni is also "**ABDM Certified**" for India's FHIR profiles ([Bahmni wiki: standards](https://bahmni.atlassian.net/wiki/spaces/BAH/pages/3176333313)). Its `fhir2Extension` adds an obs-based DiagnosticReport and "FHIR Export - Exports Patient data in FHIR format" to a server directory ([fhir2Extension](https://github.com/Bahmni/openmrs-module-fhir2Extension)). That is a file export, not the Bulk Data API.

**Live probe.** The Bahmni Standard demo's metadata reports R4 4.0.1 with 19 resource types. There is no Procedure, DocumentReference or Organization, and MedicationRequest is read/patch/search only ([Bahmni demo metadata](https://demo.standard.mybahmni.in/openmrs/ws/fhir2/R4/metadata)). It has fewer types than dev3, so it runs an older FHIR2. Bahmni publishes demo credentials on its wiki ([Bahmni online demo](https://bahmni.atlassian.net/wiki/display/BAH/Bahmni+Online+Demo)). I fetched metadata only; no patient data. Docker: `bahmni-docker` ([GitHub](https://github.com/Bahmni/bahmni-docker)). Licence: "AGPL-3.0" ([DPG](https://www.digitalpublicgoods.net/r/bahmni)).

**Beyond OpenMRS:** test against the older FHIR2 feature set. Bahmni-specific encounter/visit types and its obs-form model will shape what an incoming Encounter/Observation looks like. **Effort (my estimate): small once OpenMRS works.**

## 3. Ozone HIS

Ozone "is an electronic medical record system built with OpenMRS 3". It "integrates OpenMRS 3 with Odoo" and "with SENAITE LIMS over FHIR" ([Ozone](https://www.ozone-his.com/)). Its docs list an "HL7 FHIR API" and say Docker "is currently the default" deployment ([Ozone docs](https://docs.ozone-his.com/users/)). 1.0.0 shipped 2026-12-23 ([releases](https://github.com/ozone-his/ozone/releases)). The online demo is the "Ozone Pro online demo" behind the website's Demo button ([Ozone docs](https://docs.ozone-his.com/getting-started/online-demo/)), so I didn't probe it. Adoption figures: none found. **Effort: same as OpenMRS.**

## 4. KenyaEMR and UgandaEMR (national OpenMRS distributions)

- **KenyaEMR:** "over 2,400 health facilities nationwide, covering over 90% of patients on antiretroviral therapy (ART) as of December 2024" ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC13449493/)). Kenya's Digital Health Agency publishes a Kenya Patient Summary IG. It names KenyaEMR among the systems that "generate and consume KPS FHIR resources" ([Kenya KPS IG](https://fhir.dha.go.ke/ig/kps/background.html)). The `palladiumkenya/openmrs-module-kenyaemr` repo is archived (last push 2026-02-11), and I couldn't confirm where development moved ([GitHub](https://github.com/palladiumkenya/openmrs-module-kenyaemr)).
- **UgandaEMR:** the same portal page gives two figures, "almost 600+ health facilities" and "about 1000+ health facilities" ([UgandaEMR installs](https://emrportal.mets.or.ug/ugandaemr-installs/)). Release 5.1.0 came out 2026-07-21 ([releases](https://github.com/METS-Programme/openmrs-module-ugandaemr/releases)).
- Both are HIV-programme heavy, so they matter for follow-up care more than for surgery. **Effort: OpenMRS work + national identifiers/profiles (small–medium, my estimate).**

## 5. Medplum

**What it is.** An Apache-2.0 FHIR platform ([GitHub](https://github.com/medplum/medplum)). Teams build EMRs on it; it isn't an EMR mission partners run. I found no adoption figures for low-resource settings.

**Live probe (no auth).**
- `api.medplum.com/fhir/R4/metadata`: R4 4.0.1, software `medplum` version 5.3.1. 146 resource types, each with read, vread, update, patch, delete, history and create, covering all 11 of Firstline's types. Security services: OAuth, Basic, SMART-on-FHIR ([metadata](https://api.medplum.com/fhir/R4/metadata)).
- smart-configuration lists `client_credentials`, `private_key_jwt`, RS384, `system/*.cruds`, `offline_access` and PKCE S256 ([smart-configuration](https://api.medplum.com/.well-known/smart-configuration)).
- The OpenID config exposes `registration_endpoint` ([OIDC](https://api.medplum.com/.well-known/openid-configuration)). A 2026 advisory confirms deployments can have "Enabled dynamic client registration", and DCR is a self-hosted option. The advisory says versions "4.1.10 through 5.1.6" could leak preconfigured client secrets through it ([GHSA](https://github.com/medplum/medplum/security/advisories/GHSA-ch8p-j6cm-r7w5)).
- Unauthenticated Patient search returned 401. Data needs an account (sign-up), so there are no patient samples.

**Bulk.** Group export ("everything in each patient's compartment") and "System Level Export of all FHIR resources in a Project". Results come back "in NDJSON format" ([Medplum bulk](https://www.medplum.com/docs/api/fhir/operations/bulk-fhir)). The live CapabilityStatement doesn't list `$export` as an operation, so Firstline's discovery code should not rely on that.

**Docker.** "Running the Medplum Docker Container" is documented ([self-hosting](https://www.medplum.com/docs/self-hosting/running-medplum-on-your-local-machine)).

**Beyond OpenEMR:** register a ClientApplication with a JWKS, scope pulls to a Project, and send Firstline's resources unchanged. **Effort (my estimate): small.** Its value is as a standards-clean second target and test harness, and for partners who build on it.

## 6. OpenSRP 2 and Google Open Health Stack

- **OpenSRP FHIR Core** is "a Kotlin application for delivering offline-capable, mobile-first healthcare". It is built on Google's Android FHIR SDK and HAPI FHIR, with a Keycloak server and "a HAPI FHIR server to store operation and configuration data" ([fhircore README](https://github.com/opensrp/fhircore)). The OpenSRP site calls itself a "FHIR-native platform for frontline health workers", shows "countries 14" and mentions an "International Patient Summary, built on FHIR" ([OpenSRP](https://opensrp.io/)).
- **Google OHS** targets "healthcare workers in low-resource settings" ([OHS](https://developers.google.com/open-health-stack)). It includes the FHIR Info Gateway, "a simple access-control proxy that sits in front of" HAPI ([fhir-gateway](https://github.com/google/fhir-gateway)).
- **For Firstline**, the integration point is the project's HAPI server behind Keycloak and the gateway. HAPI's JPA server normally supports CRUD and Bulk export [unverified per deployment].
- **Relevance:** community follow-up after a mission (CHW visits), not hospital handoff. No public demo found. **Effort (my estimate): small–medium; low priority.**

## 7. DHIS2 (tracker)

DHIS2 is used "as a national-scale HMIS in more than 70 countries" ([Wikipedia](https://en.wikipedia.org/wiki/DHIS2)). Its FHIR story is middleware: "transformations, interfaces and facades, which translate FHIR resources onto the underlying DHIS2 data model using an integration framework such as Apache Camel". The DHIS2 team has also "translated DHIS2 Tracker metadata to an IPS conformant Patient payload" ([DHIS2 and FHIR](https://dhis2.org/integration/fhir/)). The old FHIR adapter is "[DEPRECATED]" and was archived Jan 2022 ([GitHub](https://github.com/dhis2/dhis2-fhir-adapter)). **Verdict: needs an adapter; useful only for aggregate reporting to ministries, not patient handoff.**

## 8. GNU Health

- HIS 5.0 was announced 2025-07-21 ("GNU Health HIS 5.0 uses Tryton 7.0 LTS framework") ([EU portal](https://interoperable-europe.ec.europa.eu/collection/gnu-health/news/release-gnu-health-his-50)). Wikipedia lists 5.0.7 as the stable release ([Wikipedia](https://en.wikipedia.org/wiki/GNU_Health)). "The government of Suriname has adopted GNU Health" ([EU portal](https://interoperable-europe.ec.europa.eu/collection/gnu-health/news/suriname-adopts-gnu-health-hospital-and-health-information-system)).
- Its FHIR server is a separate Flask package. The last PyPI release is 0.9b7 (2023-10-12), and the README calls it "work in progress" ([PyPI](https://pypi.org/project/gnuhealth-fhir-server/)).
- The docs state it "has no write functionality". It needs "the user credentials of the underlying GNU Health/Tryton server" ([GNU Health FHIR docs](https://docs.gnuhealth.org/his/techguide/fhir/usage.html)).
- Its resource list ("Conformance", "FamilyHistory") uses pre-R4 resource names ([PyPI](https://pypi.org/project/gnuhealth-fhir-server/)). My inference is that it predates R4.
- The documented test URL `federation.gnuhealth.org:8700` did not answer on 2026-12-29.
- **Verdict: not worth it now.**

## 9. Open Hospital (Informatici Senza Frontiere)

"33 installations in 15 countries". Sites listed include Angal (Uganda), Wolisso (Ethiopia) and Sololo (Kenya), and it is "licensed with GPLv3" ([Open Hospital](https://www.open-hospital.org/about-open-hospital/)). Several of these are mission hospitals [unverified]. The API project "exposes a REST API" with JWT login at `/auth/login` and ships Docker files ([openhospital-api](https://github.com/informatici/openhospital-api)). A GitHub code search for "fhir" in `openhospital-core` and `openhospital-api` found nothing. **Verdict: needs an adapter (REST, not FHIR); not now, but worth watching because its users are exactly mission hospitals.**

## 10. LibreHealth EHR

LibreHealth's project page still points to the GitHub repo ([LibreHealth](https://librehealth.io/projects/lh-ehr/)). But that repo's last push was 2023-09 ([GitHub](https://github.com/LibreHealthIO/lh-ehr)). The GitLab FHIR API project's last commit was 2017 ([GitLab](https://gitlab.com/librehealth/ehr/lh-ehr-fhir-api)). It is an OpenEMR descendant [unverified]. **Verdict: dormant; not worth it.**

## 11. OSCAR EMR / Open-O

Open-O is "the same core code that OpenOSP runs" and is GPL v2. "the OSCAR name and related trademarks remain the property of McMaster University" ([Open-O](https://github.com/open-osp/Open-O)). Its FHIR code is in Ontario provincial integrations (`integration/fhir/r4/api/DHIR.java`, BIS, OHCMS), found by GitHub code search. It is not a general FHIR server. **Verdict: not worth it (Canadian primary care).**

## 12. VistA / WorldVistA

The WorldVistA VistA repo is active, but its last GitHub release was 2020 ([GitHub](https://github.com/WorldVistA/VistA)). The FHIR work is a community experiment: "A mumps based FHIR server for VistA", with VEHU/Synthea runbooks and custom `POST /addpatient` intake ([VistA-FHIR-Server-Codex](https://github.com/WorldVistA/VistA-FHIR-Server-Codex)). The older FHIR-on-VistA repo's last push was 2020 ([GitHub](https://github.com/WorldVistA/FHIR-on-VistA)). **Verdict: not worth it.**

## 13. HospitalRun

The frontend repo is archived; its last release was v2.0.0-alpha.7 (2020-11-07) ([GitHub](https://github.com/HospitalRun/hospitalrun-frontend)). **Dead; drop.**

## 14. EHRbase / openEHR (not FHIR)

EHRbase "is an openEHR Server under the Apache 2 License". Data is accessed "through the standardised openEHR REST API" ([EHRbase](https://www.ehrbase.org/)). The difference from FHIR: openEHR stores data as archetype/template-based compositions and is queried with AQL. FHIR exchanges fixed resources [general knowledge, unverified]. Bridges:
- **openFHIR** exposes `/openfhir/tofhir` and `/openfhir/toopenehr` mapping endpoints ([openFHIR docs](https://open-fhir.com/documentation/1.1.1/restful_apis.html)). It has a free "Open Source edition" and a licensed "Enterprise edition" ([openFHIR](https://open-fhir.com/)).
- **EHRbase's own FHIR Bridge** was archived Apr 8, 2024 ([GitHub](https://github.com/ehrbase/fhir-bridge)).

**Verdict: needs an adapter; not now** (European hospital and national programmes, not missions).

## 15. Lab systems: OpenELIS Global 2 and SENAITE

OpenELIS exchanges lab orders and results with OpenMRS 3 over FHIR using "Task", "ServiceRequest" and "DiagnosticReport" ([OpenELIS docs](https://docs.openelisci.org/en/latest/deployomrs/)). Ozone does the same with SENAITE ([Ozone](https://www.ozone-his.com/)). **Not relevant to patient handoff now.**

## 16. Others found

- **Tamanu** (Beyond Essential Systems): "A free, open-source EHR for desktop and mobile", "HL7 FHIR, OpenHIE, ICD-10 and GS1 ready", "Works offline", "Join 14 countries using Tamanu" ([BES](https://www.bes.au/products/tamanu/)). It integrates with lab and radiology systems "via an HL7 FHIR compliant API" ([GGG wiki copy](https://github.com/DigitalSQR/static-wiki/wiki/tamanu)). But `github.com/beyondessential/tamanu` returned 404 on 2026-12-29, so I couldn't check the licence, FHIR scope or write support. It is used in Pacific countries such as Samoa and Kiribati ([BES](https://www.bes.au/products/tamanu/)), which are common surgical-mission destinations [unverified]. **Not now; email BES for FHIR docs.**
- **Community Health Toolkit** (Medic, AGPL-3.0): FHIR via an OpenHIM mediator that pushes patients and reports into OpenMRS ([CHT docs](https://docs.communityhealthtoolkit.org/building/interoperability/openmrs/)). Community-level, like OpenSRP.
- **Frappe/Marley Health** (GPL-3.0, v16.13.1, 2026-12-27) ([GitHub](https://github.com/frappe/health)): a GitHub code search for "fhir" returned nothing. Not FHIR.
- **LAMISPlus (Nigeria)**: I could not find an active public repo or FHIR documentation.

---

## Ranked shortlist (my ranking)

1. **OpenMRS (O3 + FHIR2).**
   - Largest open-source EMR footprint in low-resource countries: 8,100+ sites, 80+ countries ([OpenMRS impact](https://openmrs.org/our-impact/)).
   - Real FHIR write for Patient, Condition, Allergy, Encounter and Observation.
   - A live dev server with published creds, plus a Docker image.
   - One integration also unlocks Bahmni, Ozone, KenyaEMR and UgandaEMR.
2. **Bahmni.** Hospital-oriented, 500+ sites, featured with CURE International's hospitals ([Bahmni home](https://www.bahmni.org/)). It has a public demo with published credentials. It is mostly incremental over #1 (older FHIR2, Bahmni forms).
3. **Medplum.** Lowest effort: SMART backend services, `private_key_jwt` RS384, `$export`, full CRUD and DCR all match Firstline's existing code ([smart-configuration](https://api.medplum.com/.well-known/smart-configuration)). It's a clean reference target for testing Firstline's FHIR send and receive. It ranks third only because few mission partners run it.

Runner-up: OpenSRP 2/HAPI, for post-mission community follow-up.

## Plain verdicts

| System | Verdict |
|---|---|
| OpenMRS | Needs an adapter (auth, search-based pull, concept mapping, REST fallbacks for meds/procedures/docs); the FHIR core is reusable |
| Bahmni | Needs an adapter (the same OpenMRS one, plus small Bahmni tweaks) |
| Ozone HIS | Needs an adapter (the same OpenMRS one) |
| KenyaEMR / UgandaEMR | Needs an adapter (the OpenMRS one, plus national profiles); not now |
| Medplum | Works with Firstline's existing FHIR code with small changes |
| OpenSRP 2 / OHS (HAPI) | Works with Firstline's existing FHIR code with small changes [unverified: no live server probed]; not a priority |
| DHIS2 | Needs an adapter; not worth it now |
| GNU Health | Not worth it now |
| Open Hospital | Needs an adapter; not worth it now |
| LibreHealth EHR | Not worth it now |
| OSCAR / Open-O | Not worth it now |
| VistA | Not worth it now |
| HospitalRun | Not worth it now (dead) |
| EHRbase / openEHR | Needs an adapter; not worth it now |
| OpenELIS / SENAITE | Not worth it now |
| Tamanu | Not worth it now (revisit after BES docs) |
| CHT | Needs an adapter; not worth it now |

## Could not verify

- OpenMRS: whether ICD-10-CM codes resolve to concepts on typical servers; identifier rules for Patient create; attachment-module availability. Test these on a local Docker server.
- o3/test3/demo.openmrs.org FHIR endpoints: Cloudflare 403 to curl. Only dev3 was sampled, and it runs dev builds.
- Medplum: patient-level samples (needs sign-up). Adoption in low-resource settings.
- GNU Health FHIR test server (port 8700 timed out). GNU Health licence (not fetched).
- Tamanu source repo, licence and FHIR API scope (repo 404).
- Ozone online demo (behind "Book a demo"). KenyaEMR's current source repo.
- HAPI/OpenSRP write and `$export` behaviour per deployment.
- Bahmni patient-record count (2M+ vs 20M+ on its own pages). UgandaEMR facility count (600+ vs 1000+ on the same page).

## Sources

1. Firstline docs: OpenEMR exchange: <https://docs.firstline.care/openemr/>

2. OpenMRS: Our impact: <https://openmrs.org/our-impact/>

3. OpenMRS O3 docs: FHIR API (source: openmrs-contrib-o3-docs fhir-api.mdx): <https://o3-docs.openmrs.org/en-US/docs/backend/fhir-api/>

4. openmrs-module-smartonfhir README: <https://github.com/openmrs/openmrs-module-smartonfhir>

5. FHIRing up OpenMRS: Architecture, Implementation and Real-World Use-Cases (PMC): <https://pmc.ncbi.nlm.nih.gov/articles/PMC11141833/>

6. Live CapabilityStatement, dev3.openmrs.org (fetched 2026-12-29): <https://dev3.openmrs.org/openmrs/ws/fhir2/R4/metadata>

7. Live SMART configuration, api.medplum.com: <https://api.medplum.com/.well-known/smart-configuration>

8. Live OpenID configuration, api.medplum.com: <https://api.medplum.com/.well-known/openid-configuration>

9. openmrs-module-fhir2 releases (GitHub API): <https://github.com/openmrs/openmrs-module-fhir2/releases>

10. openmrs-core releases (GitHub API): <https://github.com/openmrs/openmrs-core/releases>

11. ozone-his/ozone releases (GitHub API): <https://github.com/ozone-his/ozone/releases>

12. medplum/medplum (GitHub API): <https://github.com/medplum/medplum>

13. opensrp/fhircore README: <https://github.com/opensrp/fhircore>

14. ehrbase releases (GitHub API): <https://github.com/ehrbase/ehrbase/releases>

15. DIGI-UW/OpenELIS-Global-2 (GitHub API): <https://github.com/DIGI-UW/OpenELIS-Global-2>

16. senaite/senaite.core (GitHub API): <https://github.com/senaite/senaite.core>

17. medic/cht-core (GitHub API): <https://github.com/medic/cht-core>

18. informatici/openhospital releases (GitHub API): <https://github.com/informatici/openhospital/releases>

19. openmrs-module-ugandaemr releases (GitHub API): <https://github.com/METS-Programme/openmrs-module-ugandaemr/releases>

20. palladiumkenya/openmrs-module-kenyaemr (archived; GitHub API): <https://github.com/palladiumkenya/openmrs-module-kenyaemr>

21. HospitalRun/hospitalrun-frontend (archived; GitHub API): <https://github.com/HospitalRun/hospitalrun-frontend>

22. LibreHealthIO/lh-ehr (GitHub API): <https://github.com/LibreHealthIO/lh-ehr>

23. Bahmni/bahmni-docker (GitHub API): <https://github.com/Bahmni/bahmni-docker>

24. CHT docs: OpenMRS Interoperability: <https://docs.communityhealthtoolkit.org/building/interoperability/openmrs/>

25. OpenMRS wiki: Using Keycloak for SMART-on-FHIR Support: <https://openmrs.atlassian.net/wiki/spaces/docs/pages/26938126/Using+Keycloak+for+SMART-on-FHIR+Support>

26. OpenMRS Demo (published demo credentials): <https://openmrs.org/demo/>

27. OpenMRS O3 docs: Run a local backend: <https://o3-docs.openmrs.org/en-US/docs/backend/local-backend/>

28. Docker Hub: openmrs-reference-application-3-backend: <https://hub.docker.com/r/openmrs/openmrs-reference-application-3-backend>

29. openmrs-core LICENSE: <https://github.com/openmrs/openmrs-core/blob/master/LICENSE>

30. Bahmni: Implementations: <https://www.bahmni.org/implementations>

31. Bahmni home: <https://www.bahmni.org/>

32. Digital Public Goods registry: Bahmni: <https://www.digitalpublicgoods.net/r/bahmni>

33. Bahmni wiki: Open Global Standards, Interoperability, OpenHIE: <https://bahmni.atlassian.net/wiki/spaces/BAH/pages/3176333313>

34. Bahmni openmrs-module-fhir2Extension README: <https://github.com/Bahmni/openmrs-module-fhir2Extension>

35. Live CapabilityStatement, Bahmni Standard demo (fetched 2026-12-29): <https://demo.standard.mybahmni.in/openmrs/ws/fhir2/R4/metadata>

36. Bahmni wiki: Bahmni Online Demo: <https://bahmni.atlassian.net/wiki/display/BAH/Bahmni+Online+Demo>

37. Ozone HIS home: <https://www.ozone-his.com/>

38. Ozone docs: Functional users overview: <https://docs.ozone-his.com/users/>

39. Ozone docs: Access Online Demo: <https://docs.ozone-his.com/getting-started/online-demo/>

40. Maturity assessment of KenyaEMR (PMC; full text via Europe PMC): <https://pmc.ncbi.nlm.nih.gov/articles/PMC13449493/>

41. Kenya Patient Summary IG: Background: <https://fhir.dha.go.ke/ig/kps/background.html>

42. UgandaEMR+ Portal: UgandaEMR Installs: <https://emrportal.mets.or.ug/ugandaemr-installs/>

43. Live CapabilityStatement, api.medplum.com (fetched 2026-12-29): <https://api.medplum.com/fhir/R4/metadata>

44. Medplum advisory GHSA-ch8p-j6cm-r7w5: <https://github.com/medplum/medplum/security/advisories/GHSA-ch8p-j6cm-r7w5>

45. Medplum docs: Bulk FHIR API: <https://www.medplum.com/docs/api/fhir/operations/bulk-fhir>

46. Medplum docs: Running Medplum on your local machine: <https://www.medplum.com/docs/self-hosting/running-medplum-on-your-local-machine>

47. OpenSRP home: <https://opensrp.io/>

48. Google Open Health Stack: <https://developers.google.com/open-health-stack>

49. google/fhir-gateway README: <https://github.com/google/fhir-gateway>

50. Wikipedia: DHIS2: <https://en.wikipedia.org/wiki/DHIS2>

51. DHIS2 and FHIR: <https://dhis2.org/integration/fhir/>

52. dhis2/dhis2-fhir-adapter (archived): <https://github.com/dhis2/dhis2-fhir-adapter>

53. Interoperable Europe: Release of GNU Health HIS 5.0: <https://interoperable-europe.ec.europa.eu/collection/gnu-health/news/release-gnu-health-his-50>

54. Wikipedia: GNU Health: <https://en.wikipedia.org/wiki/GNU_Health>

55. Interoperable Europe: Suriname adopts GNU Health: <https://interoperable-europe.ec.europa.eu/collection/gnu-health/news/suriname-adopts-gnu-health-hospital-and-health-information-system>

56. PyPI: gnuhealth-fhir-server: <https://pypi.org/project/gnuhealth-fhir-server/>

57. GNU Health docs: FHIR server usage: <https://docs.gnuhealth.org/his/techguide/fhir/usage.html>

58. About Open Hospital: <https://www.open-hospital.org/about-open-hospital/>

59. informatici/openhospital-api README: <https://github.com/informatici/openhospital-api>

60. LibreHealth EHR project page: <https://librehealth.io/projects/lh-ehr/>

61. LibreHealth EHR FHIR API (GitLab API): <https://gitlab.com/librehealth/ehr/lh-ehr-fhir-api>

62. open-osp/Open-O: <https://github.com/open-osp/Open-O>

63. WorldVistA/VistA (GitHub API): <https://github.com/WorldVistA/VistA>

64. WorldVistA/VistA-FHIR-Server-Codex: <https://github.com/WorldVistA/VistA-FHIR-Server-Codex>

65. WorldVistA/FHIR-on-VistA (GitHub API): <https://github.com/WorldVistA/FHIR-on-VistA>

66. EHRbase home: <https://www.ehrbase.org/>

67. openFHIR docs: RESTful APIs: <https://open-fhir.com/documentation/1.1.1/restful_apis.html>

68. openFHIR home: <https://open-fhir.com/>

69. ehrbase/fhir-bridge (archived): <https://github.com/ehrbase/fhir-bridge>

70. OpenELIS docs: OpenMRS Interoperability: <https://docs.openelisci.org/en/latest/deployomrs/>

71. BES: Tamanu: <https://www.bes.au/products/tamanu/>

72. Digital Square static wiki: Tamanu: <https://github.com/DigitalSQR/static-wiki/wiki/tamanu>

73. frappe/health (GitHub API): <https://github.com/frappe/health>
