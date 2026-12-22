# Kinds of care provider: how health software models them, who may prescribe, and how missions credential staff

Research for the proposal in [README.md](README.md). Read on 22 Dec 2026 by a research worker, for
Kyle, who is a developer and not a clinician. Nobody with clinical or legal training has checked it.

**This is not legal or professional advice.** Rules on who may practise and prescribe are national
or local law and differ everywhere; each rule below is marked with the country it comes from.

How to read it: a number in brackets is a source in the list at the end. Words inside quotation
marks were copied from the fetched page and checked against it by a script. `[unverified]` marks a
statement from the writer's own knowledge that no fetched source carries.

## The short version

- Standards keep four things apart that Firstline's "account type" holds as one: what a person
  **is trained as** (qualification), what they **do for this organization** (role), their
  **specialty**, and what the software **lets them do** (privilege).[1][3][10]
- A qualification says nothing about what a person may do at a given place. FHIR writes this
  down in so many words.[2]
- Every code list found is a list of occupations, not of permissions. The United States billing
  taxonomy says its codes are "self-selected by the provider" and replace no credentialing.[8]
- Who may prescribe differs by country, by state inside a country, by employer, and by stage of
  training. No list of kinds can answer it.[25][24][33]
- Trainees are a stage, not a profession: a resident is a doctor who works under supervision
  that comes in levels (United States), and WHO counts interns as doctors.[21][9]
- Students: in the two hospital rules found, whatever a student writes counts only once a
  qualified person has signed it.[23][28] No source was found that lets a student prescribe
  alone.
- Mission standards put the duty on the organization: its staff hold current licences for
  what they are assigned, it knows each person's scope, and it registers with the host country,
  which alone decides who may work there.[43][50]
- Software that only knows what a person typed at sign-up holds a self-asserted fact. Standards
  for identity say such facts are "neither validated nor verified", and that checking a licence
  means asking the body that issued it.[60][61]

## 1. Four words that are easy to mix up

| Word | Plain meaning | Who decides it | Example |
| --- | --- | --- | --- |
| Qualification | What a person was trained and licensed as | A school and a regulator, before the person meets the organization | A medical degree; a nursing registration |
| Role | What the person does for this organization, for a period | The organization | "Anesthesia provider on the March mission" |
| Specialty | The field of medicine the person works in | Training, then the organization | Orthopedics; anesthesia |
| Privilege | One thing the software lets an account do | Whoever runs the software | "May send a prescription" |

- FHIR (the common standard for exchanging health data) calls the person a Practitioner: "A person
  with a formal responsibility in the provisioning of healthcare or related services".[1]
- Its `qualification` part holds "Certification, licenses, or training pertaining to the provision
  of care", each with a code, a validity period and an issuer, the "Organization that regulates and
  issues the qualification".[1]
- A separate record, PractitionerRole, holds "A specific set of Roles/Locations/specialties/services
  that a practitioner may perform at an organization for a period of time". Its `code` is the
  "Roles which this practitioner is authorized to perform for the organization", and its `period`
  is "The period during which the practitioner is authorized to perform in these
  role(s)".[3]
- Specialty is its own field on the role ("Specific specialty of the practitioner"), not part of
  the role code.[3]
- The newer version names the first use of a role record: "Provider Registries where it indicates
  what a practitioner can perform for an organization".[4]
- The newer FHIR version adds a note: qualifications "do not imply that they are
  allowed/authorized to perform roles relevant to the qualification at any specific
  Organization/Location".[2]
- Privileges are not in FHIR's person model at all. Record systems add them: in OpenMRS,
  "Privileges define what can or cannot be done in the system" and "roles are used to group
  privileges into more manageable groupings".[10]

## 2. How standards and open-source records model "what kind of provider"

### Code lists

| List | What it is | What it says about trainees and students | Limits |
| --- | --- | --- | --- |
| FHIR `practitioner-role` value set | A handful of FHIR's own codes (doctor, nurse, pharmacist and a few more) plus every SNOMED CT concept under 223366009 "Healthcare professional".[5] "doctor" is defined as "A qualified/registered medical practitioner", "nurse" as "A practitioner with nursing experience that may be qualified/registered".[5] | Nothing found on the page | An example list: FHIR does not require it. Using SNOMED CT needs a licence in some countries `[unverified]` |
| HL7 v2 table 0360 | Degrees, licences and certificates, such as "Certified Nurse Practitioner". FHIR offers it as the example list for `qualification`.[7][1] | Not looked at | Mostly United States credentials `[unverified]` |
| NUCC provider taxonomy (United States) | A billing code set in three levels: "Provider Grouping, Classification, and Area of Specialization".[8] | Has a code for a "Student in an Organized Health Care Education/Training Program": "An individual who is enrolled in an organized health care education/training program leading to a degree, certification, registration, and/or licensure to provide health care".[8] | "The taxonomy codes are self-selected by the provider", and choosing one "does not replace any credentialing or validation process that the organization requesting the code should complete".[8] |
| ISCO-08, as WHO maps health workers to it | Five broad groups: "health professionals, health associate professionals, personal care workers in health services, health management and support personnel, and other health service providers not elsewhere classified".[9] Codes include 2211 generalist doctors, 2221 nursing professionals, 2240 paramedical practitioners and 3253 community health workers.[9] | Interns count as doctors: "Medical interns who have completed their university education in basic medical education and are undertaking postgraduate clinical training are included here".[9] Students sit in the last group, with "medical interns and trainees who are providing clinical services as part of their basic medical education".[9] | A statistics tool for counting a workforce. It says nothing about what anyone may do |

- WHO's group 2240 is the home of clinical officers: they "work autonomously or with limited
  supervision of medical doctors".[9] This is the group most likely to be missing from a
  list written from a United States or European point of view.

### Open-source record systems

| System | Where "kind of provider" lives | Supervision | Permissions |
| --- | --- | --- | --- |
| OpenMRS | A Provider is a record of its own, separate from the login: "For every Encounter you must enter one or more Providers".[10] The data model gives a provider a `role_id` and a `speciality_id`.[13] | An add-on module "adds new metadata, Provider Role, which is linked directly to a Provider", and can "Assign/unassign supervisees to providers (via relationships)".[12] | Roles and privileges on the user account: "A Privilege is an authorization to perform a particular action in the system".[11] |
| OpenEMR | On the user form: a "Provider" tick box, a "Provider Type" that is a "customizable list of provider types", and fields for a State License Number and a DEA Number.[14] | A "Supervisor" field: "Select this user's clinical supervisor".[14] | Access groups such as 'Front Office' decide which menus a user sees.[15] |
| GNU Health | A "health professional" is a person record with a list of specialties and a "Practitioner ID": "A health professional might have more than one specialty".[16] It is linked to a login: "That user allows to digitally sign documents, and to audit their actions".[16] | Not found on the page | Not read |
| DHIS2 | Not modelled. Users have roles made of permissions: "each user can have different authorities".[17] | None | User roles and authorities |
| Bahmni | Not modelled as a profession. Built on OpenMRS: "Bahmni has the ability to control the visibility using OpenMRS Privileges".[63] | Not found on the page | Built-in roles are named after parts of the app, not after professions: one "Will have full access to clinical app", another "Will have access to all registration roles".[63] |

- England's health service does it at national scale: "users are assigned pre-defined roles",
  "roles are linked to pre-defined activities", and a national table maps one to the other, for
  example "Clinical Practitioner (R8000)".[18] That works because one country, one employer
  and one law stand behind the table.

### What belongs on an account

- **The kind of provider** (an occupation, and whether in training): yes, as the person's own
  statement that the organization accepts. It is the nearest thing to FHIR's role code.[3]
- **Specialty**: yes, separate from the kind. Every model above keeps it apart.[3][16]
- **Qualifications** (licence number, issuer, expiry): only as documents the organization looks
  at. Stating them as fact needs a check with the issuer, which an app in many countries cannot
  do.[61]
- **Privileges**: not from the kind alone. In every system above a person or an organization
  assigns them; no code list carries them.[8][10]
- **A supervisor**: two of the four systems have a field for one.[12][14]

## 3. Who may prescribe, and under whom

Every row is one country's or one employer's rule. None may be read as a rule for another place.

| Who | Example rules found | Where |
| --- | --- | --- |
| Doctors in training (resident, intern, house officer) | A resident may prescribe controlled drugs under the hospital's registration, if the hospital "has verified that the individual practitioner is so permitted" and "designates a specific internal code number for each individual practitioner so authorized".[19] Supervision comes in levels, from "The supervising physician is physically present with the resident during the key portions of the patient interaction" to one who "is immediately available to the resident for guidance", and "PGY-1 residents must initially be supervised directly".[21] | United States |
| | A provisionally registered doctor is "not allowed to undertake any kind of service post, other than an approved UK F1 programme".[27] One hospital adds its own limit: "F1 doctors must not prescribe, transcribe or initiate discharges for patients who are prescribed oral chemotherapy/cytotoxic agents".[28] | United Kingdom; the second rule is one hospital trust's |
| | First-year doctors "are not permitted to carry out any clinical work outside of their allocated PGY1 position".[30] | Australia |
| Students | "Medical student orders are inactive unless cosigned".[23] | One United States hospital system |
| | "Medical students are not permitted to prescribe"; anything a student writes must be checked by the supervising doctor, who "MUST sign the prescription and retains all responsibility for it".[28] | One United Kingdom hospital trust |
| | For billing, a student takes part "in the physician's or resident's physical presence", and the teaching physician "can verify student documentation in the medical record rather than re-documenting it".[22] | United States (a payer's rule, about notes) |
| Nurse practitioners | Three kinds of state: full practice, where the nurse prescribes "under the exclusive licensure authority of the state board of nursing"; "Reduced Practice"; "Restricted Practice".[24] One review counted: "In 16 states, NPs have reduced authority".[25] | United States, by state; the count is from 2023 |
| | Since 2012, "appropriately qualified nurses and pharmacists will now be able to prescribe controlled drugs like morphine, diamorphine and prescription strength co-codamol".[29] | United Kingdom |
| | The nursing council "may register a professional nurse, midwife or enrolled nurse to assess, diagnose, prescribe treatment, keep and supply medication"; the authors say the rules around it have gaps.[32] | South Africa |
| | A WHO policy brief describes prescribing as limited to medical practitioners, and argues for opening it to mid-level health workers.[33] | India; parts of the PDF text were garbled, so this row is a summary and carries no quote |
| Physician assistants | "All PAs are required to have some level of physician supervision; however, the nature of this supervision varies by state law".[25] In one state, controlled drugs "only with the authorization of their collaborating physician".[26] | United States; the second rule is Alaska's |
| Clinical officers | A profession with its own law and its own council; a clinical officer "is a holder of a diploma or degree certificate in clinical medicine and community health", and private practice is "the practice of medicine, dentistry, orthopaedics or health work by a clinical officer for a fee".[31] In surgery, those who specialise find "their roles are restricted to conservative procedures".[42] | Kenya. The Act as read does not list which medicines they may prescribe |
| Nurse anesthetists and other non-physician anesthesia providers | A survey of 44 member countries found "22 out of 44 countries had more than one type of NPAP", and "Direct supervision by physicians is related to education levels and limited scope of practice".[40] The international standard says they "should be directed and supervised by anesthesiologists, in accordance with their level of training and skill", and where there is none, "leadership should be provided by the most qualified individual".[39] A nursing body reports that in the United States they need not work with a physician anesthesiologist in every state but one.[41] | International; the last point is the United States |
| Midwives | The international competency list includes "Prescribe, dispense and administer medicines or products", limited to "Medicines and products within midwifery scope of practice and according to legal requirements".[34] | International guidance; the law is national |
| Pharmacists | Some countries have "pharmacist independent prescribers".[35] The 2012 change above covers them too.[29] | United Kingdom; the first source is trade press |

### Controlled drugs are a separate question everywhere

- The 1961 treaty most countries have joined asks them to "Require medical prescriptions for the
  supply, or dispensation of drugs to individuals".[37] Who may write one is left to each
  country.
- United States: a "mid-level practitioner" is "an individual practitioner, other than a
  physician, dentist, veterinarian, or podiatrist, who is licensed, registered, or otherwise
  permitted by the United States or the jurisdiction in which he/she practices, to dispense a
  controlled substance in the course of professional practice", and the regulator keeps a table of
  what each state allows.[20]
- United Kingdom: nurses and pharmacists gained this in 2012, and the change "also apply to
  midwives who are registered as nurse independent prescribers".[29]
- The form can differ too: "In some countries it is mandatory to write an opiate prescription on
  a separate prescription sheet".[36]
- On missions: "A strict mechanism for monitoring the use of controlled drugs should be
  established, limiting access to authorized personnel and in accordance with national
  regulations".[43]

### What a prescription says about the prescriber

- WHO's teaching manual lists "Name, address, telephone of prescriber" and the prescriber's
  signature, and warns that "every country has its own regulations".[36]
- In FHIR a prescription names a `requester`, "The individual, organization, or device that
  initiated the request and has responsibility for its activation", and may name a `recorder`,
  "The person who entered the order on behalf of another individual for example in the case of a
  verbal or a telephone order".[6] The page has no field named for a supervisor or a
  countersigner (searched the page text).
- Whether the prescriber's profession or registration number must be printed is national law.
  No source read here settles it for any mission country `[unverified]`.

### What this means for software that runs in many countries

- A built-in table of "kind X may prescribe" would be wrong somewhere on the first day: the same
  nurse practitioner prescribes alone in one United States state and not in the next.[24]
- The stage of training matters as much as the profession, and it changes during a person's
  time with an organization.[21]
- The employer adds limits of its own on top of the law.[28][19]
- So the software can hold three things truthfully: what the person says they are, what the
  organization has decided that kind may do in its own setting, and who signed what. It cannot
  hold "is allowed to".

## 4. The mission setting

### WHO's standard for emergency medical teams (the "Blue Book")

- "All staff are registered to practice in their home country and have current licences for the
  tasks they are assigned."[43]
- "Team leaders and the EMT organization should know the scope of practice of their
  staff".[43]
- People in professions that not every country recognises, such as paramedics, "should work
  within their scope of practice in their home country and be under the supervision of a clinical
  person recognized by the host country".[43]
- Teams register with the host country's authorities, "who are the only body with the legitimate
  authority to accept or refuse a responding EMT".[43]
- "All international teams must have medical indemnity cover for all clinical staff".[43]
- On who makes up a team, it gives numbers, not professions' rights: for the smallest fixed team,
  "at least three doctors trained in emergency and primary care", a "Minimum doctor–nurse ratio
  of 1 : 3" and a "Minimum nurse–patient ratio of 1 : 8 in every shift".[43]
- On anesthesia it names the problem this proposal is about: an anaesthetic technician's
  "qualifications are not recognized in many countries", so during a deployment "they need to
  work under the responsibility of a licenced anaesthesiologist".[43]
- The book says nothing about students or trainees (searched the text for both words).

### How organizations describe their staff

| Organization | What it asks | Trainees and students |
| --- | --- | --- |
| Médecins Sans Frontières | For a doctor: "Medical Doctor degree" and "Minimum two years' experience as a medical doctor or in clinical work".[44] Its United Kingdom office asks for "a minimum of two year's clinical practice after gaining a full license to practice".[45] | "we can't offer elective placements for medical students".[45] |
| Mercy Ships | "The majority of the positions in the hospital require a current license", and "at least 2 years of post-licensed" experience.[46] | Nurse anesthetists are accepted, "However, they must first join as an Anesthetic Assistant".[46] |
| Operation Smile | "All STSP roles must be staffed by volunteers credentialed by Operation Smile"; "Anesthesia team leaders must be physician anesthesia providers".[47] | A provisional status exists: "One (1) provisionally approved volunteer per specialty is permitted on each team", and their work "must be done under the direct supervision of the Team Leader".[47] |
| International Committee of the Red Cross | Lists the "Key people needed for a surgical hospital": among them surgeons, anaesthetists, a head nurse, ward nurses, a physiotherapist and a pharmacist.[48] | Not found |

- The anesthesia plan's own briefing has more on who gives anesthesia on missions
  (`docs/features/anesthesia/research/01-clinical.md`, section 1). It was not re-checked here.

### The host country decides

- "virtually all countries have a medical licensure framework", and "Most of these have a
  provision for short-term licensing of visiting practitioners, generally by application and
  payment of a fee".[50]
- Kenya, as one example: a medical camp needs a licence, applied for "not less than four weeks
  before the commencement of the medical camp", with "a professional indemnity cover from a
  recognized organization"; a foreign practitioner is one "who appears in the register of
  temporary foreign medical or dental practitioners".[54]
- Reviews of short-term missions name "practicing medicine without a license and drug importation
  and distribution" as the two activities most likely to break the law, and list "inadequate
  licensing and credentialing of participants" and "visitors carrying out medical procedures
  without adequate training and/or expertise" among the known harms.[49][51]

### Trainees abroad

- In a survey of 223 health workers and trainees from high-income countries, "Half (49%) of
  respondents reported having been asked to perform outside their scope of training", and
  "Trainees were nearly twice as likely as licensed professionals to report POST" (performing
  outside scope of training).[53]
- The best-known guideline for training abroad asks programmes to "Meet licensing standards, visa
  policies, research ethics review" and stresses "the need to have adequate mentorship and
  supervision for trainees".[52]

### Task shifting, and levels of verification

- WHO's definition: "Task shifting involves the rational redistribution of tasks among health
  workforce teams", moving tasks "from highly qualified health workers to health workers with
  shorter training and fewer qualifications".[38] So on a mission, the person doing a
  doctor's task is often, and properly, not a doctor.
- A United States registry for disaster volunteers sorts people into four levels "based on the
  credentials provided and verified". The lowest covers people whose help is useful but who hold
  no current licence, and "may include health professions students or retired health
  professionals who no longer hold a license".[55] It is the one model found that gives
  unverified and unlicensed helpers a named place instead of leaving them out.

### Mental health staff

- The humanitarian guideline describes help in layers. The third, "Focused, non-specialised
  supports", is given "by trained and supervised workers (but who may not have had years of
  training in specialised care)". The top layer adds "psychological or psychiatric supports" for
  the few who need them.[56]
- WHO's mental health guide is written for non-specialists: "These providers include primary care
  doctors, nurses and other members of the health-care workforce", and "mental health care
  specialists may also" find it useful.[57] Its medicine sections were not read closely.
- For a list of kinds this means three groups that are not ranks of one ladder: specialists
  (psychiatrist, psychologist), general health staff trained to help, and trained lay workers
  who are supervised.

## 5. Asking at sign-up, and what "verified" can mean

| Question | What was found |
| --- | --- |
| How to ask without a wall of choices | Radio buttons are for "when users can only select one option from a list".[58] A follow-up question can appear only when an answer calls for it, "so they only see the question when it's relevant to them", but "If the related question is complicated or has more than one part, show it on the next page in the process instead".[58] The general rule: "Progressive disclosure defers advanced or rarely used features to a secondary screen".[59] |
| Self-declared or verified | At the lowest identity level, "Self-asserted attributes are neither validated nor verified".[60] Verifying a licence means "Verification of an individual practitioner's reported qualifications by the original source or an approved agent of that source", and "It is the responsibility of the accredited organization to complete PSV, not the licensed individual".[61] |
| A product that does verify | Doximity checks that members are practising United States professionals and "Unverified accounts cannot access Doximity features"; people without "a medical domain email address" send documents to support.[62] It works for one country with national registers. |
| What an approving person needs | From the mission standards: what the person is registered as at home, whether the licence is current "for the tasks they are assigned", and their scope.[43] From the United States rule on residents: the institution's own list of who it has authorised.[19] |
| A change of role later | FHIR gives a role a period, and a qualification a period.[3][1] Operation Smile moves a volunteer from provisional to full status after an evaluation by the team leader.[47] |
| Trainees | Named as a stage with a level of supervision,[21] and given a supervisor field in two record systems.[12][14] |

## 6. What follows for Firstline

These feed the proposal; each is argued there.

1. Ask two short things, not one long list: the profession, and whether the person is qualified,
   in supervised training, or a student. Kyle's examples ("doctor attending", "doctor resident",
   "nurse", "student") are these two things multiplied out.
2. Use words that travel. "Attending" and "resident" are United States words; ISCO and WHO say
   medical doctor, intern, and paramedical practitioner for a clinical officer.[9]
3. Include clinical officers and non-physician anesthesia providers from the start.[9][40]
4. Show the kind as the person's own statement, accepted by the organization. Never "licensed",
   "verified" or "certified": the app checks nothing with an issuer.[61][60]
5. Keep permissions out of the kind. If rules are wanted, the organization writes them, per kind,
   for its own setting.[43][8]
6. Record who wrote and who countersigned, and keep the kind as it was on the day.[6]
7. Treat controlled drugs as their own decision, later.[20][43]
8. Leave room for a role per mission: host countries license per visit.[50][54]

## Could not open or verify

- **WHO, Task shifting: global recommendations and guidelines (2008)**: the WHO library returned
  an empty page to every fetch, and the web archive had no usable copy. The definition is quoted
  from a later WHO guideline's glossary, which cites it.[38]
- **GMC guidance for medical students**: fetched, but it has no sentence on prescribing. The
  student rule for the United Kingdom is one hospital trust's policy, an undated copy.[28]
- **What United Kingdom first-year doctors may prescribe in law**: not found in a primary
  source. Only the limit of provisional registration and one trust's rule are cited.
- **SNOMED CT codes for each kind**: not looked up. The FHIR value set only says which branch
  they come from.[5]
- **ISCO-08 itself**: read through WHO's mapping document, not the ILO's own tables.
- **NUCC**: the PDF read is version 20.0 (2020); the site showed version 26.1 that day.
- **Abstract only**: the survey of non-physician anesthesia providers.[40]
- **India**: the PDF's text came out with broken spacing; summarised, not quoted.
- **Pharmacist prescribing**: one trade-press article and one government notice; no survey of
  countries was read.
- **mhGAP for emergencies, MSF's own clinical role descriptions, ICRC on anesthesia staff**: not
  read or not found.
- **No African, Asian or Latin American regulator's prescribing rules** beyond Kenya's and South
  Africa's were read. The partner organizations' host countries are unknown to this research.
- Every "no year on page" in the source list means the page carried no date.

## Sources

[1] https://hl7.org/fhir/R4/practitioner.html — Resource Practitioner, FHIR R4 (v4.0.1). HL7, 2019. Read 22 Dec 2026.

[2] https://www.hl7.org/fhir/R5/practitioner.html — Resource Practitioner, FHIR R5 (v5.0.0). HL7, 2023. Read 22 Dec 2026.

[3] https://hl7.org/fhir/R4/practitionerrole.html — Resource PractitionerRole, FHIR R4 (v4.0.1). HL7, 2019. Read 22 Dec 2026.

[4] https://www.hl7.org/fhir/R5/practitionerrole.html — Resource PractitionerRole, FHIR R5 (v5.0.0). HL7, 2023. Read 22 Dec 2026.

[5] https://www.hl7.org/fhir/R5/valueset-practitioner-role.html — Value set practitioner-role, FHIR R5. HL7, 2023. Read 22 Dec 2026.

[6] https://hl7.org/fhir/R4/medicationrequest.html — Resource MedicationRequest, FHIR R4 (v4.0.1). HL7, 2019. Read 22 Dec 2026.

[7] https://terminology.hl7.org/en/CodeSystem-v2-0360.html — Code system v2-0360, degree/license/certificate. HL7 Terminology, no year on page. Read 22 Dec 2026.

[8] https://www.nucc.org/images/stories/PDF/Taxonomy_20_0.pdf — Health Care Provider Taxonomy, version 20.0. National Uniform Claim Committee (United States), 2020. Read 22 Dec 2026. An older version; the taxonomy site showed version 26.1 (July 2026) on the day read.

[9] https://cdn.who.int/media/docs/default-source/health-workforce/dek/classifying-health-workers.pdf — Classifying health workers: mapping occupations to the international standard classification. World Health Organization, 2019. Read 22 Dec 2026.

[10] https://guide.openmrs.org/administering-openmrs/user-management-and-access-control — User Management and Access Control, OpenMRS Guide. OpenMRS, no year on page. Read 22 Dec 2026.

[11] https://guide.openmrs.org/getting-started/openmrs-information-model — OpenMRS Information Model, OpenMRS Guide. OpenMRS, no year on page. Read 22 Dec 2026.

[12] https://github.com/openmrs/openmrs-module-providermanagement — Provider Management Module, README. OpenMRS, no year on page. Read 22 Dec 2026. Read as the raw README file of the repository.

[13] https://docs.openmrs.org/datamodel/openmrs-data-model-3.4.0.html — OpenMRS 3.4.0 Data Model. OpenMRS, no year on page. Read 22 Dec 2026.

[14] https://www.open-emr.org/wiki/index.php/OpenEMR_7_Create_User_Accounts — OpenEMR 7 Create User Accounts. OpenEMR Project Wiki, no year on page. Read 22 Dec 2026.

[15] https://www.open-emr.org/wiki/index.php/Basic_User_ACLs_In_OpenEMR_And_How_To_Customize_Them — Basic User ACLs In OpenEMR And How To Customize Them. OpenEMR Project Wiki, no year on page. Read 22 Dec 2026.

[16] https://docs.gnuhealth.org/his/userguide/basics/coremodule/healthprofessionals.html — Health Professionals, GNU Health Hospital Information System documentation. GNU Solidario, no year on page. Read 22 Dec 2026.

[17] https://docs.dhis2.org/en/implement/maintenance-and-use/users-and-user-roles.html — Users and user roles, DHIS2 Documentation. University of Oslo (DHIS2), no year on page. Read 22 Dec 2026.

[18] https://digital.nhs.uk/developer/guides-and-documentation/security-and-authorisation/national-rbac-for-developers — National role-based access control (RBAC) for developers. NHS England Digital (England), no year on page. Read 22 Dec 2026.

[19] https://www.ecfr.gov/current/title-21/chapter-II/part-1301/subject-group-ECFRa5bd18e3d01cd02/section-1301.22 — 21 CFR 1301.22, Exemption of agents and employees; affiliated practitioners. US Code of Federal Regulations (United States), current on the day read. Read 22 Dec 2026. Text read through the eCFR renderer API for the same section.

[20] https://www.deadiversion.usdoj.gov/drugreg/practioners/practioners.html — Mid-Level Practitioners Authorization by State. US Drug Enforcement Administration (United States), no year on page. Read 22 Dec 2026.

[21] https://www.acgme.org/globalassets/pfassets/programrequirements/2026-prs/cprresidency_2026.pdf — ACGME Common Program Requirements (Residency). Accreditation Council for Graduate Medical Education (United States), 2026. Read 22 Dec 2026.

[22] https://www.cms.gov/files/document/mln006347-guidelines-teaching-physicians-interns-residents.pdf — Guidelines for Teaching Physicians, Interns & Residents (MLN006347). Centers for Medicare & Medicaid Services (United States), 2026. Read 22 Dec 2026.

[23] https://clinicalhelp.mgb.org/orderEntry/overviewCosignQueue.htm — Overview of Cosign (order entry help page). Mass General Brigham (one United States hospital system), no year on page. Read 22 Dec 2026.

[24] https://www.aanp.org/advocacy/state/state-practice-environment — State Practice Environment. American Association of Nurse Practitioners (United States), no year on page. Read 22 Dec 2026.

[25] https://www.ncbi.nlm.nih.gov/sites/books/NBK574557 — Practitioners and Prescriptive Authority (Zhang, Patel). StatPearls Publishing, on NCBI Bookshelf (United States), 2023. Read 22 Dec 2026.

[26] https://www.ncsl.org/scope-of-practice-policy/practitioners/physician-assistants/physician-assistant-practice-and-prescriptive-authority — Physician Assistant Practice and Prescriptive Authority. National Conference of State Legislatures (United States), no year on page. Read 22 Dec 2026.

[27] https://www.gmc-uk.org/registration-and-licensing/join-our-registers/provisional-registration/purpose-and-limitations-of-provisional-registrations — Purpose and limitations of provisional registration. General Medical Council (United Kingdom), no year on page. Read 22 Dec 2026.

[28] https://www.sth.nhs.uk/clientfiles/File/Enclosure%20K1a%20-%20MedicineCode_Prescribing%20section%202%20_TEG_.pdf — Medicine Code, section 2: prescribing of medicines. Sheffield Teaching Hospitals NHS Foundation Trust (one United Kingdom hospital trust), undated copy; its review date reads 2016. Read 22 Dec 2026.

[29] https://www.gov.uk/government/news/nurse-and-pharmacist-independent-prescribing-changes-announced — Nurse and pharmacist independent prescribing changes announced. Department of Health and Social Care (United Kingdom), 2012. Read 22 Dec 2026.

[30] https://www.medicalboard.gov.au/Registration/Interns — Interns. Medical Board of Australia (Australia), no year on page. Read 22 Dec 2026.

[31] https://new.kenyalaw.org/akn/ke/act/2017/20/eng@2022-12-31 — Clinical Officers (Training, Registration and Licensing) Act, Cap. 253E. Kenya Law (Kenya), 2017, as revised 2022. Read 22 Dec 2026.

[32] https://www.scielo.org.za/j/hsa/a/VxPRpJXWRsMxQtCM6ZsLBTr/?lang=en — Nurse prescribing and dispensing in South Africa: gaps in the current legislative framework. Health SA Gesondheid (South Africa), 2024. Read 22 Dec 2026.

[33] https://cdn.who.int/media/docs/default-source/searo/india/publications/mlhw-prescription-policy-brief.pdf?sfvrsn=87493924_4 — Enabling prescription by mid-level health workers in India: policy brief. World Health Organization, Country Office for India, 2021. Read 22 Dec 2026.

[34] https://internationalmidwives.org/wp-content/uploads/EN_ICM-Essential-Competencies-for-Midwifery-Practice-1.pdf — ICM Essential Competencies for Midwifery Practice. International Confederation of Midwives, 2024. Read 22 Dec 2026.

[35] https://www.medicalrepublic.com.au/how-do-pharmacists-in-other-countries-prescribe/8127 — How do pharmacists in other countries prescribe?. The Medical Republic (Australian trade press), 2022. Read 22 Dec 2026. Secondary source.

[36] https://iris.who.int/server/api/core/bitstreams/4e79820f-9519-4687-91f6-38b89f96d334/content — Guide to Good Prescribing: a practical manual (WHO/DAP/94.11). World Health Organization, 1994. Read 22 Dec 2026.

[37] https://www.jus.uio.no/english/services/library/treaties/04/4-05/narcotics.html — Single Convention on Narcotic Drugs, 1961 (text of the treaty). United Nations; copy hosted by the University of Oslo, 1961. Read 22 Dec 2026.

[38] https://www.ncbi.nlm.nih.gov/books/NBK544153 — Glossary, WHO Consolidated Guideline on Self-Care Interventions for Health. World Health Organization, on NCBI Bookshelf, 2019. Read 22 Dec 2026. Quotes the definition from the WHO 2008 task shifting guideline, which could not be opened.

[39] https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf — World Health Organization-World Federation of Societies of Anaesthesiologists (WHO-WFSA) International Standards for a Safe Practice of Anesthesia. Gelb et al.; eScholarship copy, 2018. Read 22 Dec 2026.

[40] https://pubmed.ncbi.nlm.nih.gov/39361482 — Evaluation of the International Scope of Practice of Nonphysician Anesthesia Providers Between 2012 and 2022 (abstract). AANA Journal, 2024. Read 22 Dec 2026. Abstract only, read through the PubMed API.

[41] https://ifna.site/app/uploads/2021/05/ICN_Nurse-Anaesthetist-Report_EN_WEB.pdf — Guidelines on Advanced Practice Nursing: Nurse Anesthetists. International Council of Nurses, 2021. Read 22 Dec 2026.

[42] https://pmc.ncbi.nlm.nih.gov/articles/PMC5688799 — Bridging the human resource gap in surgical and anesthesia care in low-resource countries. Human Resources for Health, 2017. Read 22 Dec 2026. Read through the Europe PMC full-text API.

[43] https://extranet.who.int/emt/sites/default/files/BlueBook2021.pdf — Classification and minimum standards for emergency medical teams (the "Blue Book"). World Health Organization, 2021. Read 22 Dec 2026.

[44] https://www.msf.org/doctor — Doctor (job profile). Médecins Sans Frontières, no year on page. Read 22 Dec 2026.

[45] https://msf.org.uk/working-overseas-faqs — Working overseas FAQs. Médecins Sans Frontières UK (United Kingdom office), no year on page. Read 22 Dec 2026.

[46] https://volunteer.mercyships.org/faqs — General FAQ, Volunteer Opportunities. Mercy Ships, no year on page. Read 22 Dec 2026.

[47] https://operationsmileacademy.org/wp-content/uploads/webinars/Medical-Global-Standards-Short-Term-Surgical-Programs.pdf — Medical Global Standards 2026: Short-Term Surgical Program. Operation Smile, 2026. Read 22 Dec 2026.

[48] https://www.icrc.org/sites/default/files/external/doc/en/assets/files/other/icrc_002_0714.pdf — Hospitals for war-wounded. International Committee of the Red Cross, 2005. Read 22 Dec 2026.

[49] https://annalsofglobalhealth.org/articles/10.5334/aogh.2451 — Not Above the Law: A Legal and Ethical Analysis of Short-Term Experiences in Global Health. Annals of Global Health, 2019. Read 22 Dec 2026.

[50] https://annalsofglobalhealth.org/articles/10.5334/aogh.4896 — Host Country Regulation of Short-Term Medical Missions. Annals of Global Health, 2025. Read 22 Dec 2026.

[51] https://link.springer.com/article/10.1186/s12992-018-0330-4 — Guidelines for responsible short-term global health activities: developing common principles. Globalization and Health, 2018. Read 22 Dec 2026.

[52] https://pmc.ncbi.nlm.nih.gov/articles/PMC2990028 — Ethics and best practice guidelines for training experiences in global health (WEIGHT). American Journal of Tropical Medicine and Hygiene, 2010. Read 22 Dec 2026.

[53] https://pmc.ncbi.nlm.nih.gov/articles/PMC6823963 — Extent, nature and consequences of performing outside scope of training in global health. Globalization and Health, 2019. Read 22 Dec 2026.

[54] https://kmpdc.go.ke/resources/Medical_camp_Rules.pdf — The Medical Practitioners and Dentists (Medical Camp) Rules, 2016. Kenya Medical Practitioners and Dentists Council (Kenya), 2016. Read 22 Dec 2026.

[55] https://emsa.ca.gov/wp-content/uploads/sites/71/2022/04/Emergency-Credential-Levels-ECL-Volunteers.pdf — Emergency Credential Levels (ECL). California Emergency Medical Services Authority (United States), 2022. Read 22 Dec 2026.

[56] https://www.who.int/docs/default-source/mental-health/iasc-guidelines-on-mental-health-and-psychosocial-support-in-emergency-settings.pdf — IASC Guidelines on Mental Health and Psychosocial Support in Emergency Settings. Inter-Agency Standing Committee, 2007. Read 22 Dec 2026.

[57] https://www.afro.who.int/sites/default/files/2017-06/9789241549790-eng.pdf — mhGAP Intervention Guide, version 2.0. World Health Organization, 2016. Read 22 Dec 2026.

[58] https://design-system.service.gov.uk/components/radios — Radios, GOV.UK Design System. UK Government Digital Service, no year on page. Read 22 Dec 2026.

[59] https://www.nngroup.com/articles/progressive-disclosure — Progressive Disclosure. Nielsen Norman Group, 2006. Read 22 Dec 2026.

[60] https://pages.nist.gov/800-63-3/sp800-63a.html — NIST Special Publication 800-63A, Digital Identity Guidelines: Enrollment and Identity Proofing. US National Institute of Standards and Technology (United States), 2017. Read 22 Dec 2026.

[61] https://www.jointcommission.org/en-us/knowledge-library/support-center/standards-interpretation/standards-faqs/000001472 — What is Primary Source Verification and to whom does it apply?. The Joint Commission (United States), no year on page. Read 22 Dec 2026.

[62] https://support.doximity.com/hc/en-us/articles/55386362531859-How-To-Get-Verified-On-Doximity — How To Get Verified On Doximity. Doximity (United States), no year on page. Read 22 Dec 2026.

[63] https://bahmni.atlassian.net/wiki/pages/viewpage.action?pageId=49545433 — EMR Security and Access Control (OpenMRS). Bahmni Wiki, no year on page. Read 22 Dec 2026.
