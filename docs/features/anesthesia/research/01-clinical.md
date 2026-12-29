# Anesthesia for a developer: what providers do, what the record must hold, and what changes on surgical missions

Briefing for Firstline Care, 19 Dec 2026. Reader: a developer, not a clinician.

- **Not clinical guidance.** Doses appear only to show the shape of the data; an anesthesia clinician must review anything that reaches the app.
- **Citations.** The bracketed URL is the page the claim was read from. Text inside curly quotation marks is verbatim from the fetched page. [unverified] means my own knowledge, not sourced.
- **Spelling.** US "anesthesia" = UK "anaesthesia".

## 1. Who gives anesthesia

| Provider | Plain meaning | Source |
|---|---|---|
| Anesthesiologist | “A graduate of a medical school who has completed a nationally recognized specialist anesthesia training program” | [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| Nurse anesthetist | “A graduate of a nursing school who has completed a nationally recognized nurse anesthetist training program” | [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| CRNA (US title) | “an advanced practice registered nurse who specializes in administering anesthesia” | [https://www.aana.com/about-us/about-crnas/] |
| Non-specialist physician | A doctor with some anesthesia training but no specialist program | [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| Anesthetic officer, technician, assistant | “other health workers (e.g., anesthetic officers, technicians, or assistants) who have completed training recognized in their own countries” | [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| The surgeon | Local infiltration alone is outside the WHO-WFSA standards. Surgeons in poor settings also describe “trying to monitor the patient's anesthesia while operating” during ketamine cases. | [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] [https://www.sciencedirect.com/science/article/pii/S2405857220301352] |

What is common where:

- “NPAPs make up a large part of the global anesthesia workforce, especially in countries with limited resources.” (NPAP = non-physician anesthesia provider.) [https://pubmed.ncbi.nlm.nih.gov/28753173/]
- Sub-Saharan Africa has a median of 0.38 physician anesthesiologists per 100,000 people; non-physicians deliver most anesthesia. [https://pmc.ncbi.nlm.nih.gov/articles/PMC13794895/]
- In four Sudanese hospitals NPAPs ran 46% of cases alone, with 2.8 times more adverse events when unsupervised. [https://pmc.ncbi.nlm.nih.gov/articles/PMC12604394/]
- MSF uses “anesthesiologists, nurse anesthetists, other types of physicians or nurses, and anesthesia technicians”. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf]
- ICRC insists on “fully trained, registered specialists with a licence to practice”. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf]
- Operation Smile: “Anesthesia team leaders must be physician anesthesia providers”; each general-anesthesia table gets one physician or non-physician provider. [https://operationsmileacademy.org/wp-content/uploads/webinars/Medical-Global-Standards-Short-Term-Surgical-Programs.pdf]

So provider type and an optional supervisor are data fields, not assumptions. [unverified]

## 2. Phases: what is done, what is written

| Phase | What the provider does | What is written down |
|---|---|---|
| Pre-anesthesia assessment | Reviews the record, interviews and examines the patient, confirms consent. [https://www.asahq.org/standards-and-practice-parameters/basic-standards-for-preanesthesia-care] | History, medications, “Allergies/Adverse Drug Reaction (including reaction type)”, “NPO status”, vitals, height, weight, airway exam, ASA class, plan, consent. [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] |
| – ASA class | Grade I–VI of how sick the patient is. [https://dam.assets.ohio.gov/image/upload/med.ohio.gov/portals/0/resources/asa%20physical%20status%20classification%20system.pdf] | I “A normal healthy patient”, II “A patient with mild systemic disease”, up to V “A moribund patient who is not expected to survive without the operation”; “E” marks an emergency. [https://dam.assets.ohio.gov/image/upload/med.ohio.gov/portals/0/resources/asa%20physical%20status%20classification%20system.pdf] |
| – Mallampati | Mouth open, tongue out: how much of the throat shows predicts a hard intubation. [https://www.ncbi.nlm.nih.gov/sites/books/NBK585119/] | Class I (all visible) to IV, where pillars, uvula and soft palate “are all obscured from view”. [https://www.ncbi.nlm.nih.gov/sites/books/NBK585119/] |
| – Fasting (NPO, nothing by mouth) | Lowers the risk of regurgitation and aspiration. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] | Last intake; ICRC allows clear fluids “up to 2 hours before induction”, breast milk 4 hours, solids 6. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] |
| – Weight | Dosing is per kilogram; in malnourished children age-based weight formulae “do not work”. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] | Measured kg. [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] |
| Equipment check | “all medications and equipment (including the anesthesia machine/delivery system) have been checked prior to commencing the anesthetic”. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] | “record of anaesthetic machine and circuit check”. [https://www.ihrdni.org/317-022.pdf] |
| WHO Surgical Safety Checklist | Three team pauses: “Before induction of anaesthesia”, “Before skin incision”, “Before patient leaves operating room”. [https://www.who.int/docs/default-source/patient-safety/9789241598590-eng.pdf] | Anesthesia items: machine check, pulse oximeter on, allergy, difficult airway, risk of >500 ml blood loss (7 ml/kg in children), antibiotic within 60 minutes. [https://www.who.int/docs/default-source/patient-safety/9789241598590-eng.pdf] |
| Induction | Awake to anesthetized: “General anesthesia is most commonly achieved via IV sedatives and analgesics induction, followed by volatile anesthetics maintenance.” [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | Pre-induction vitals [https://www.ihrdni.org/317-022.pdf]; each drug with dose, time, route [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]. |
| Airway management | Face mask, supraglottic airway (sits above the voice box [unverified]) or endotracheal tube (ETT, passes through it [unverified]). [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] Position “must be verified by clinical assessment and by identification of carbon dioxide in the expired gas”. [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring] | Device, size, attempts, depth, confirmation. [unverified] |
| Maintenance | Keeps the patient asleep and stable, watching continuously. [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring] | Vitals, drugs, fluids, events (section 4). [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] |
| Emergence | Stops the anesthetic, reverses the relaxant, removes the airway. [unverified] Laryngospasm “occurs most frequently during intubation or extubation”. [https://resources.wfsahq.org/wp-content/uploads/New-Update-35-Laryngospasm.pdf] | Reversal drugs, time airway removed. [unverified] |
| Handover to recovery (PACU) | Accompanies the patient and reports verbally to the nurse. [https://www.asahq.org/standards-and-practice-parameters/standards-for-postanesthesia-care] | “The patient’s status on arrival in the PACU shall be documented.” [https://www.asahq.org/standards-and-practice-parameters/standards-for-postanesthesia-care] |
| Recovery | Oxygenation, ventilation, circulation, consciousness, temperature are monitored. [https://www.asahq.org/standards-and-practice-parameters/standards-for-postanesthesia-care] | “An accurate written report of the recovery period shall be maintained.” [https://www.asahq.org/standards-and-practice-parameters/standards-for-postanesthesia-care] Pain score. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| – Aldrete score | Five items scored 0–2: activity, breathing, circulation, consciousness, oxygen saturation. [https://www.ncbi.nlm.nih.gov/books/NBK594237/] | “A score of 8 or higher indicates that a patient is suitable for discharge from the PACU.” [https://www.ncbi.nlm.nih.gov/books/NBK594237/] Thresholds vary, so make it configurable. [unverified] |
| – Nausea (PONV) | Antiemetics such as ondansetron or dexamethasone. [https://www.ncbi.nlm.nih.gov/books/NBK500029/] | Drug, dose, time. [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] |
| Post-op follow-up | Review once the patient can take part. [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] | “presence/absence of anesthesia related complications or complaints”. [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] Operation Smile wards chart vitals and pain every 4 hours. [https://operationsmileacademy.org/wp-content/uploads/webinars/Medical-Global-Standards-Short-Term-Surgical-Programs.pdf] |

## 3. Types of anesthesia and what changes in the record

| Type | Plain meaning | Record differences |
|---|---|---|
| General, inhalational | “a drug-induced loss of consciousness during which patients are not arousable, even by painful stimulation” [https://www.asahq.org/standards-and-practice-parameters/statement-on-continuum-of-depth-of-sedation-definition-of-general-anesthesia-and-levels-of-sedation-analgesia], maintained with a breathed vapor. [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | Adds airway, agent and concentration, inspired and expired oxygen, waveform capnography. [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501] |
| General, TIVA (total intravenous) | Maintained with IV drugs such as propofol instead. [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | Infusion rates replace vapor percentages. [unverified] Processed EEG when combined with a muscle relaxant. [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501] |
| Spinal | “Spinal anesthesia is a neuraxial technique where local anesthetic is placed directly in the intrathecal (subarachnoid) space.” [https://www.ncbi.nlm.nih.gov/books/NBK537299/] MSF uses it below the umbilicus, including lower-limb surgery. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] | Needle, level, drug, dose, block height. [unverified] ECG, blood pressure and SpO2 for at least 30 minutes after the block. [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501] |
| Epidural | Same region, through a catheter that stays in. [unverified] MSF: “In precarious settings, the implementation of this technique might be difficult and may not be recommended.” [https://www.msf-azg.be/sites/default/files/imce/GAS/Orthopaedic%20Surgeon/2017-02_Global%20Anesth_Anes%20in%20Disasters%20&%20Conflicts.pdf] | Catheter depth, test dose, top-ups. [unverified] |
| Peripheral nerve block | Local anesthetic around a nerve, often ultrasound-guided, with “built-in” post-operative analgesia. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] | A published block note lists 38 elements, including block name, side, approach, needle, how the nerve was found, “Local anesthetic(s) used, concentration, and volume”, epinephrine dose, adequacy. [http://www.jvsmedicscorner.com/Anaesth-Regional_Anesthesia_files/Standardized%20block%20form.pdf] |
| Sedation / monitored anesthesia care | A continuum from minimal to deep; monitored anesthesia care is “a specific anesthesia service performed by a qualified anesthesia provider, for a diagnostic or therapeutic procedure.” [https://www.asahq.org/standards-and-practice-parameters/statement-on-continuum-of-depth-of-sedation-definition-of-general-anesthesia-and-levels-of-sedation-analgesia] | Same standards as general anesthesia for moderate and deep sedation. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] Capnography once verbal response is lost. [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501] |
| Local only | Infiltration at the site. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] | Drug, concentration, volume, total mg against the maximum. [https://medicalguidelines.msf.org/en/viewport/EssDr/english/lidocaine-lignocaine-injectable-16682881.html] |
| Ketamine | MSF calls it “an excellent choice for field settings”. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] It counts as general anesthesia: “ketamine administration for a surgical procedure usually results in general anesthesia or deep sedation and therefore the HIGHLY RECOMMENDED standards apply.” [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] | Repeated boluses with times (IV maintenance about every 15 minutes). [https://medicalguidelines.msf.org/en/viewport/EssDr/english/ketamine-injectable-16682848.html] Cases under an hour can run without an airway device. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] |

Reality check: MSF logged only 7.3% of 2013 cases as local/regional against 37.2% spinal and 41.0% general, and calls regional “underused”. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] [https://www.msf-azg.be/sites/default/files/imce/GAS/Orthopaedic%20Surgeon/2017-02_Global%20Anesth_Anes%20in%20Disasters%20&%20Conflicts.pdf]

## 4. The intraoperative anesthesia record

### 4a. Published minimum standards

**ASA Standards for Basic Anesthetic Monitoring** (US, amended 2025) [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]

- “Qualified anesthesia personnel shall be present in the room throughout the conduct of all general anesthetics, regional anesthetics and monitored anesthesia care.” [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]
- “During all anesthetics, the patient’s oxygenation, ventilation, circulation and temperature shall be continually evaluated.” [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]
- “Every patient receiving anesthesia shall have arterial blood pressure and heart rate determined and evaluated at least every five minutes.” [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]
- ECG “continuously displayed”; “a quantitative method of assessing oxygenation such as pulse oximetry”. [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]
- A waived monitor “should be so stated (including the reasons) in a note in the patient’s medical record”. [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]

**ASA Statement on Documentation of Anesthesia Care** (amended 2023): a “time-based record of events” with [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]

- “recording of results from routine and nonroutine monitoring devices” [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]
- “Medications administered: dose, time, route, response (where appropriate).” [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]
- “Anesthetic technique(s) used.” [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]
- “Patient positioning and actions to reduce the chance of adverse patient effects/complications related to positioning.” [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]
- Lines: “vessel location, catheter type/size, specific insertion technique”. [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]
- “Unusual or noteworthy events during surgery and anesthesia care.” [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]
- “Documentation of fluid or product administration, output types and amounts (e.g., blood loss, urine output, blood products).” [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care]

**WHO-WFSA International Standards (2018)**; HIGHLY RECOMMENDED means mandatory in practice. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]

- “A record of the details of each anesthetic should be made and preserved with the patient’s medical record”, covering “the preoperative assessment, the anesthetic plan, and intra- and the postoperative management, including any complications that occurred.” [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]
- “The most important monitor is a trained and vigilant anesthesia provider.” [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]
- Highly recommended: continuous pulse oximetry, intermittent blood pressure, a carbon dioxide detector for intubated patients. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]
- Blood pressure “usually at least every five minutes and more frequently if a patient is unstable”. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]
- Waveform capnography “will be HIGHLY RECOMMENDED when appropriately robust and suitably priced devices are available.” [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]

**Association of Anaesthetists (UK) 2021** [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501]

- “General anaesthesia requires minimum monitoring of ECG, SpO2, NIBP and capnography”. [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501]
- “When manual anaesthetic charts are used, these should be structured to allow heart rate, blood pressure, SpO2, ETCO2 and (where used) pEEG to be recorded at least every 5 min and other values at least every 15 min.” [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501]
- “Temperature, before anaesthesia and every 30 min until the end of surgery”. [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501]
- After an emergency, “gaps in the record should be completed once the clinical situation permits”. [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501]

**RCoA / AAGBI Good Practice guide (2006)**: “There is no standard anaesthetic record in the UK.” Its minimum data set: [https://www.ihrdni.org/317-022.pdf]

- “basic data entry: names of surgeon(s) and anaesthetist(s), date, operation.” [https://www.ihrdni.org/317-022.pdf]
- “patient identification: name, date of birth, gender, hospital number” [https://www.ihrdni.org/317-022.pdf]
- “pre-operative assessment: relevant history, physical examination, drugs, allergies, ASA grade” [https://www.ihrdni.org/317-022.pdf]
- “intravenous drugs administered: clear record of pre-operative and intra-operative drugs given, doses and time of administration” [https://www.ihrdni.org/317-022.pdf]
- “physiological variables recorded: time based chart recordings of relevant parameters including pre-induction values” [https://www.ihrdni.org/317-022.pdf]
- “fluid balance: evidence of venous cannulation; record of fluids administered; blood loss where relevant” [https://www.ihrdni.org/317-022.pdf]

**ICRC**: “Records of each anaesthetic given, including preoperative assessment, must be made and stored with each patient’s medical record.” [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf]

**Minimum-dataset papers**

- A 1994 minimum dataset from two anesthesia computing societies was accepted by the Royal College of Anaesthetists (abstract only). [https://academic.oup.com/bja/article/73/2/256/391862]
- Blank charts from 71 English trusts held 38 to 216 data items; “42% of records omitted documentation of fasting status”. [https://pmc.ncbi.nlm.nih.gov/articles/PMC10963021]
- Of 420 Ethiopian records, 91% named drug and dose, but under 70% had complete postoperative orders. [https://pubmed.ncbi.nlm.nih.gov/35860144/]

### 4b. Field list for an app

| Item | How often | Source |
|---|---|---|
| Patient ID, date, operation, surgeon, anesthesia provider | Once | [https://www.ihrdni.org/317-022.pdf] |
| Anesthesia start and end (US: starts when the practitioner “begins to prepare the patient for anesthesia services”) | Timestamps | [https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/clm104c12.pdf] |
| Induction, incision, surgery end, airway out, arrival in recovery | Timestamps | [unverified] |
| Heart rate, blood pressure | At least every 5 min | [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring] |
| SpO2 (oxygen saturation), EtCO2 (exhaled carbon dioxide) | Continuous; charted every 5 min | [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501] |
| Respiratory rate | By observation | [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| Temperature | Before, then every 30 min | [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501] |
| Drugs: name, dose, route, time, response | Each dose | [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] |
| Fluids in, blood products, blood loss, urine out | Running totals | [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] |
| Oxygen fraction (FiO2), agent concentration | Every 15 min | [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501] |
| Ventilator disconnect alarm; settings [unverified] | When ventilated | [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring] |
| Airway device and size [unverified]; CO2 confirmation | Once, plus changes | [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring] |
| Positioning; lines (site, catheter, technique) | Each | [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] |
| Events and complications, timed | As they happen | [https://www.asahq.org/standards-and-practice-parameters/statement-on-documentation-of-anesthesia-care] |
| Monitor unavailable or waived, with reason | Once | [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring] |

## 5. Common drugs

| Class | Examples and purpose | Typical where resources are low |
|---|---|---|
| Induction agents | Propofol (fast on and off), etomidate, ketamine (“produces intense analgesia”). [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | Ketamine, thiopental. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] |
| Sedatives | Midazolam: “anxiolysis, sedation, and amnesia”. [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | Diazepam or midazolam. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| Opioids (strong painkillers) | Fentanyl; “All opioids can cause profound respiratory depression”. [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | Morphine. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| Muscle relaxants | Succinylcholine (suxamethonium) paralyzes in under a minute for under 10; atracurium, vecuronium, rocuronium last longer. [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | Suxamethonium, vecuronium, atracurium. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] |
| Reversal | “neostigmine plus glycopyrrolate or atropine”. [https://www.thepsf.org/documents/Programs/Volunteers/guidelines-for-pediatric-perioperative-care-during-short-term-plastic-reconstructive-surgical-projects-in-less-developed-nations.pdf] | Neostigmine. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| Volatile agents (vapors) | Halothane, isoflurane, sevoflurane; strength is quoted as MAC, the concentration that stops movement in 50% of patients. [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | Halothane. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] Operation Smile prefers sevoflurane. [https://operationsmileacademy.org/wp-content/uploads/webinars/Medical-Global-Standards-Short-Term-Surgical-Programs.pdf] |
| Local anesthetics | Lidocaine, bupivacaine. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] Maximum: lidocaine 4.5 mg/kg, or 7 with epinephrine; bupivacaine 2.5 mg/kg, or 3 with epinephrine. [https://www.ncbi.nlm.nih.gov/sites/books/NBK574554/table/article-135278.table1/] | Hyperbaric bupivacaine for spinals (cesarean sections). [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] |
| Vasopressors (raise blood pressure) | Ephedrine, phenylephrine, epinephrine. [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] | Ephedrine, epinephrine. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] |
| Antiemetics | Ondansetron, dexamethasone. [https://www.ncbi.nlm.nih.gov/books/NBK500029/] | Not found. [unverified] |
| Antibiotic prophylaxis | “Has antibiotic prophylaxis been given within the last 60 minutes?” [https://www.who.int/docs/default-source/patient-safety/9789241598590-eng.pdf] | Same. [https://www.who.int/docs/default-source/patient-safety/9789241598590-eng.pdf] |
| Emergency drugs | Epinephrine, atropine [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]; dantrolene [https://www.mhaus.org/healthcare-professionals/managing-a-crisis/]; 20% lipid emulsion [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf]. | ICRC kits carry lipid emulsion. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] |

- **LAST (local anesthetic systemic toxicity)**: overdose or injection into a vein causes ringing ears, confusion, seizures, then cardiac arrest; “Careful calculation of local anaesthetic (LA) doses is crucial”. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf]
- **WHO-WFSA list**: ketamine, diazepam or midazolam, morphine and a local anesthetic come first, then thiopental or propofol, halothane or isoflurane, succinylcholine, neostigmine. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]
- **Weight-based dosing**: MSF ketamine is 2 mg/kg IV or 8 to 10 mg/kg IM for “Child and adult”. [https://medicalguidelines.msf.org/en/viewport/EssDr/english/ketamine-injectable-16682848.html] Operation Smile requires an “Emergency code sheet in patient health record with calculated doses per weight”. [https://operationsmileacademy.org/wp-content/uploads/webinars/Medical-Global-Standards-Short-Term-Surgical-Programs.pdf]
- **No infusion rate**: the same MSF page names infusion only as a way to give the ampoule, “250 mg in 5 ml ampoule (50 mg/ml) for IM, IV injection or infusion”, and gives maintenance as repeated injections, “IV: 0.5 to 1 mg/kg depending on recovery signs (approximately every 15 minutes)”; it gives no rate for a drip. [https://medicalguidelines.msf.org/en/viewport/EssDr/english/ketamine-injectable-16682848.html] (read 2026-12-29) So the demo's sample record has no drip: a rate is a dose, and none can be cited from this page.
- **Children**: complex pediatric missions should bring an anesthesiologist with pediatric experience. [https://www.thepsf.org/documents/Programs/Volunteers/guidelines-for-pediatric-perioperative-care-during-short-term-plastic-reconstructive-surgical-projects-in-less-developed-nations.pdf]

## 6. Missions and low-resource settings

**What the organizations publish**

- **WHO-WFSA**: in poorer countries “anesthesia-related mortality can be as high as one in 300”. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf] Its equipment table lists oxygen (“oxygen concentrator, cylinders or pipeline”), a pulse oximeter and a “draw-over or plenum” machine. [https://escholarship.org/content/qt8qj6d507/qt8qj6d507.pdf]
- **MSF**: “around 90 % of all surgeries in 2010–2013 used either general or spinal anesthesia”. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] Minimum kit: oxygen “(mainly with oxygen concentrators)”, stethoscope, blood pressure cuff, pulse oximeter. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf] 44 deaths in 19,395 operations in 2013. [https://www.msf-azg.be/sites/default/files/imce/GAS/anesthesist/2015-01_Anesthesiology%20in%20Health_Anes%20Resource-Poor%20Settings.pdf]
- **ICRC**: “The WHO checklist must be used for every surgical case.” [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] “the ICRC has traditionally regarded ketamine as the general anaesthetic of choice.” [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] Draw-over machines need no compressed gas: “the carrier gas is air, with oxygen supplementation if available”. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] “Oxygen may not be available 24 hours a day since power is needed for oxygen concentrators.” [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf]
- **Operation Smile**: requires battery-backed ECG, pulse oximetry, capnography, temperature and blood pressure monitoring. [https://operationsmileacademy.org/wp-content/uploads/webinars/Medical-Global-Standards-Short-Term-Surgical-Programs.pdf] Its electronic record needs a trained volunteer, “or the use of the electronic system might need to be omitted”. [https://operationsmileacademy.org/wp-content/uploads/webinars/Medical-Global-Standards-Short-Term-Surgical-Programs.pdf] Of 8,000-plus cases in 2005–2006, about 1% had complications needing treatment, 30% of them anesthetic. [https://pubmed.ncbi.nlm.nih.gov/19557956/]
- **Mercy Ships**: 2,037 cases in Madagascar, anesthesia adverse events 2.0%, postoperative complications 10.7%, one death. [https://pubmed.ncbi.nlm.nih.gov/29889708/] The commonest event was a spinal wearing off during long surgery. [https://pubmed.ncbi.nlm.nih.gov/29889708/]
- **Lifebox and the monitoring gap**: about 77,700 operating theatres (19.2%) lacked a pulse oximeter in 2010. [https://pubmed.ncbi.nlm.nih.gov/20598365/] In Malawi in 2017 one theatre had a capnograph, a 97% gap. [https://acrjournals.onlinelibrary.wiley.com/doi/full/10.1111/anae.14426] The Smile Train-Lifebox capnograph costs US$1,000 and has six hours of battery backup. [https://www.lifebox.org/our-work/capnography/smile-train-lifebox-capnograph/]
- **SIGN Fracture Care**: no anesthesia guidance found. [unverified] In a Malawi nailing study using SIGN's database endpoints, 79 of 137 patients returned as scheduled. [https://www.tandfonline.com/doi/abs/10.3109/17453674.2013.850014]

**Guidelines for short-term missions**

- 2011: “At least 1 anesthesiologist should be included as a part of all surgical teams.” [https://www.thepsf.org/documents/Programs/Volunteers/guidelines-for-pediatric-perioperative-care-during-short-term-plastic-reconstructive-surgical-projects-in-less-developed-nations.pdf]
- 2020: “data collection for quality assessment/improvement and research” is essential. [https://pubmed.ncbi.nlm.nih.gov/32621783/]
- American Academy of Pediatrics: “Ascertain standards for context-appropriate documentation including preoperative anesthesia assessment, anesthesia consent, required preoperative lab testing, intraoperative record keeping, and PACU orders.” [https://medschool.cuanschutz.edu/docs/librariesprovider74/global-surgery-documents/articles/guidelines-and-checklists-for-short-term-missions-in-global-pediatric-surgery.pdf?sfvrsn=1b64a0bb_1] “Consider nursing documentation needs, as host-language forms may not be useful to visiting team nurses.” [https://medschool.cuanschutz.edu/docs/librariesprovider74/global-surgery-documents/articles/guidelines-and-checklists-for-short-term-missions-in-global-pediatric-surgery.pdf?sfvrsn=1b64a0bb_1] Teams should bring portable monitors if none exist locally. [https://medschool.cuanschutz.edu/docs/librariesprovider74/global-surgery-documents/articles/guidelines-and-checklists-for-short-term-missions-in-global-pediatric-surgery.pdf?sfvrsn=1b64a0bb_1]

**Outcomes and quality concerns**

- Across 41 mission studies, those with 6 months of follow-up found 22.3% complications; those silent on follow-up reported 1.2%. [https://gh.bmj.com/content/4/2/e001176]
- Short-term missions showed “worse results and a lack of cost-effectiveness” against other charitable platforms. [https://pmc.ncbi.nlm.nih.gov/articles/mid/NIHMS617542/]
- “Only 45% of partnerships included follow-up care”. [https://pmc.ncbi.nlm.nih.gov/articles/PMC9448389/]
- The Sudan audit found 94% of adverse events unreported. [https://pmc.ncbi.nlm.nih.gov/articles/PMC12604394/]
- No published count of paper anesthesia records lost on missions was found. [unverified]

## 7. Critical incidents

The Stanford Emergency Manual is a free set of cognitive aids, checklists read aloud in a crisis: “This FREE perioperative Emergency Manual contains 25 critical events as well as Crisis Resource Management key points.” [https://emergencymanual.stanford.edu/]

| Incident | Plain meaning | What the aid says first |
|---|---|---|
| Difficult airway | Cannot place the tube, or cannot ventilate. [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] | “Limit total number of DL attempts to 2.” (DL = direct laryngoscopy.) [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] UK plans end at “Plan D: Emergency front-of-neck access”. [https://academic.oup.com/bja/article/115/6/827/241440] |
| Anaphylaxis | Severe allergy: low blood pressure, wheeze, rash. [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] | Epinephrine IV: “Start at 10-100 μg IV and increase dose every 2 minutes until clinical improvement is noted.” [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] |
| Local anesthetic toxicity | See section 5. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf] | “Rapidly give 1.5 mL/kg bolus of 20% Intralipid IV”. [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] |
| Malignant hyperthermia | Inherited reaction to vapors or succinylcholine: rising CO2, rigidity, fever. [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/] | “Discontinue anesthetic triggers (volatiles and succinylcholine).” [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] “Give IV dantrolene 2.5 mg/kg rapidly through large-bore IV, if possible.” [https://www.mhaus.org/healthcare-professionals/managing-a-crisis/] |
| Massive bleeding | Rapid, life-threatening blood loss. [unverified] | “Follow local protocol to order Massive Transfusion Guideline”; oxygen, fluid, vasopressors. [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] |
| High or total spinal | The spinal spreads too high: weak arms, no breathing, slow heart. [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] | Sign: “Unexpected rapid rise in sensory blockade.” Support breathing; epinephrine. [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] |
| Laryngospasm | Vocal cords clamp shut; “an incidence of 0.78-5%”. [https://resources.wfsahq.org/wp-content/uploads/New-Update-35-Laryngospasm.pdf] | Jaw thrust, 100% oxygen under gentle pressure, propofol, then succinylcholine. [https://resources.wfsahq.org/wp-content/uploads/New-Update-35-Laryngospasm.pdf] |
| Cardiac arrest | No pulse. [unverified] | Separate pages for asystole, PEA and VF/VT. [https://www.bumc.bu.edu/anesthesiology/files/2021/07/semv3.1.pdf] |

An app could offer one-tap timestamped event buttons, offline aids, doses pre-calculated from weight, and a prompt to finish the note afterwards. [unverified]

## 8. Glossary

- **Capnography / EtCO2**: measuring exhaled carbon dioxide; it shows the tube is in the windpipe. [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]
- **Continual vs continuous**: “repeated regularly and frequently in steady rapid succession” vs “prolonged without any interruption at any time.” [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]
- **Draw-over**: a machine that pulls room air through the vaporizer, needing no compressed gas. [https://alnap.cdn.ngo/media/documents/4270_002_Anaesthesia_Handbook_WEB_1.pdf]
- **ETT / intubation**: breathing tube in the windpipe, and placing it. [unverified]
- **FiO2**: fraction of oxygen in the gas breathed in. [unverified]
- **Induction / maintenance / emergence**: going under, staying under, waking. [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/]
- **MAC**: minimum alveolar concentration, a vapor's strength [https://www.ncbi.nlm.nih.gov/sites/books/NBK493199/]; also monitored anesthesia care [https://www.asahq.org/standards-and-practice-parameters/statement-on-continuum-of-depth-of-sedation-definition-of-general-anesthesia-and-levels-of-sedation-analgesia].
- **Neuraxial**: spinal or epidural. [https://www.ncbi.nlm.nih.gov/books/NBK537299/]
- **NIBP**: blood pressure by cuff. [https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15501]
- **PACU**: post-anesthesia care unit, the recovery room. [https://www.asahq.org/standards-and-practice-parameters/standards-for-postanesthesia-care]
- **SpO2**: oxygen saturation from a pulse oximeter, the fingertip clip. [https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring]

## Could not verify

- **WHO-WFSA 2018**: Springer blocked the fetcher; quotes come from the eScholarship copy. The drug table's three tiers were flattened in the text, so tier per drug is unconfirmed.
- **Association of Anaesthetists 2021**: its own page says “This guideline is currently under review and will be updated in due course.” [https://anaesthetists.org/Guidelines-and-publications/Guidelines/Recommendations-for-standards-of-monitoring-during-anaesthesia-and-recovery-2021]
- **RCoA**: current GPAS chapter 2 and the quality-improvement compendium section on record keeping could not be fetched in full. The 2006 Good Practice guide came from a public-inquiry archive and may be superseded.
- **ASA Physical Status**: asahq.org returned 404; definitions come from a copy on the Ohio medical board site.
- **PubMed and PMC**: both blocked the fetcher. The six PubMed abstracts were read through NCBI's E-utilities API, and PMC9448389, PMC12604394 and PMC13794895 through the Europe PMC API, using the same record IDs.
- **Abstract only**: Mercy Ships, WFSA workforce, Operation Smile outcomes, Ethiopia audit, Funk 2010, the 2020 mission guideline, the 1994 dataset, the England chart study.
- **Third-party copies**: the nerve-block note paper (doi:10.1016/j.rapm.2004.11.001) and the Stanford manual v3.1 PDF (2016; newer editions exist).
- **Difficult Airway Society 2015**: the extract lacked Plan B; only Plans A, C and D were seen.
- **Not found or not fetched**: WHO's 120-minute antibiotic window; Lifebox's pulse oximeter page (403); SIGN anesthesia guidance; counts of lost paper records; a cesarean anesthesia minimum-dataset paper (403).
- **Left out on purpose**: ICRC's adrenaline doses for anaphylaxis, because the PDF text showed "mg" where micrograms are meant.
- **Reuse**: ASA pages carry a notice restricting copying and AI use. Quotes here are short and attributed; ask ASA before reproducing its lists in the product.
