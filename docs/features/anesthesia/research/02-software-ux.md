# 02 — How existing anesthesia software works for the person using it

Researched 2026-12-19 from public pages only.

How to read the citations:
- Every sourced sentence ends with its URL in square brackets. Text in double quotes is copied verbatim from the fetched page.
- `[unverified]` = from my own knowledge, not sourced. *Not found in public sources* = I searched and found nothing.
- Hospital tip sheets describe that hospital's build. One Reddit commenter (archived 2021-11-04) put it this way: "Every epic install is unique. At my two hospitals it’s totally different look." [https://web.archive.org/web/2023/https://www.reddit.com/r/anesthesiology/comments/qkezuh/epic_shortcuts/]
- Epic's own manuals were not read; they sit behind a customer login. [unverified] One hospital guide shows the pattern for Epic's training videos: "If it is your first time accessing this, follow the prompts to sign up for Epic Earth." [https://www.methodistmd.org/files/epic/user-settings-lab/mlh-provider-user-settings-guides/pdfs/Anesthesia%20Provider%20User%20Settings%20Guide.pdf]
- The Epic section therefore rests on hospital training material, one YouTube screen recording, a user-made flashcard set titled "Anesthesia 100", and Reddit posts by an Epic employee. [https://quizlet.com/530114902/anesthesia-100-flash-cards/]

## 1. Epic Anesthesia

**Shape of the workflow**
- Sites describe three navigators used in order: "still using the Preprocedure/Intraprocedure/Postprocedure navigators". [https://sites.google.com/view/sjanesthesia/epic-tips]
- The user starts from a case list: "The first activity I see is the Status Board". [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- Unplanned work (ward intubation, lines, blocks) uses an ad hoc record with fewer rules: "Most ad hoc records will not have many chart closing requirements". [https://sites.google.com/view/sjanesthesia/epic-tips]

**Pre-procedure evaluation**
- The PreProcedure workspace has two halves: "The left side contains information primarily for review." and "The right side contains items to take action on." [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- The note is opened with "Navigate to Pre-Evaluation" then "Click Create Note", and is written in NoteWriter, "an activity that generates note text based on point-and-click documentation using SmartForms." [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx] [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- History is a plus/minus list tied to the Problem List: "Click plus to document a problem, minus for pertinent negative." [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- One site built that list to mirror its old paper form: "The Problem List was built to closely resemble the current front page of our anesthesia record". [https://sites.google.com/view/sjanesthesia/epic-tips]
- Physical Exam tab: a "Normal" macro, then "Choose a Mallampati score" and "Use the annotated image editor to mark a chipped tooth". [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- Anesthesia Plan tab holds the "ASA Score", the anesthesia type and informed consent; the user then signs and clicks "Ready for Procedure". [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- A dedicated airway-exam form beyond the Mallampati step: not found in public sources.

**Intraprocedure record (the timeline)**
- The Timeline shows "Meds, gases, intake/output, events, labs, vitals, other time based documentation". [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- It is built for per-minute data: "Surgeries and similar procedures include an activity with the Timeline for minute-to-minute data monitoring." [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- A left-hand icon bar, the Anesthesia Toolkit, is "a toolbar specific to the Anesthesia Intraprocedure Activity where providers can find all documentation activities needed during the procedure." [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- An Epic employee posted the keyboard shortcuts, which reveal the toolkit buttons: Meds, LDAs, Blocks, Position, Events, Staff, Macros, Attest, Device, Message, Assess; the Insert key is "File Big Button Event". [https://www.reddit.com/user/EpicAnesthesia/]

**Macros, Quick Events, reminders**
- An intraprocedure Macro "queues up medications, reminders, and the quick event sequence to speed up documentation." [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- In the recording the user picks it first ("The most important thing is to select your macro."), from a "public tab" with choices such as endotracheal tube, LMA, GI and cataract. [https://www.youtube.com/watch?v=j7SOYkRUmts]
- Quick Event is one large button: "Document the event showing at the current time. Cycles to the next event in the sequence based on the Intraprocedure Macro. The keyboard shortcut for this button is Insert." [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- "File at time" back-times it: "Document the current quick event at a different time." [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- Event names seen in public material: "Anesthesia Start", "Intubation/Airway Placed Event", "Anesthesia Stop/Handoff", "Face Time" [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]; "Start Data Collection" [https://sites.google.com/view/sjanesthesia/epic-tips]; induction, timeout, extubate and "stop data collection" [https://www.youtube.com/watch?v=j7SOYkRUmts].
- Exact Epic labels for Incision and Emergence events: not found in public sources.
- Reminders are queued by the macro; "reminder chaining" "allows you to quickly jump from one reminder to the next". [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- Example from the recording: "it'll give you a reminder to make sure you documented your antibiotics". [https://www.youtube.com/watch?v=j7SOYkRUmts]

**Medications and fluids**
- Four entry routes are listed: "Adding the medication to a procedure note", "Clicking the medication's row in the Timeline", "Using a reminder", "Using the medication administration window". [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- The macro pre-loads the drug rows ("as part of your macro all the medications are now populated here"); the user clicks the time on the timeline and types the dose. [https://www.youtube.com/watch?v=j7SOYkRUmts]
- No separate order is needed ("One Step Meds"): "The order is generated automatically behind the scenes when the medication is documented as administered and therefore is not verified by the pharmacy". [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- Medications show as "a single icon at the time of administration"; fluids differ: "rates and actions like New Bag and Stop are more often used for fluids." [https://quizlet.com/530114902/anesthesia-100-flash-cards/]
- Totals sit on the timeline: "medication administrations and Totals on the Intraprocedure timeline are now color coded by medication class." [https://it.houstonmethodist.org/wp-content/uploads/2022/01/Feb-13-2022-Anesthesiologist-Companion.pdf]
- The medication form steers to gaps: "you can quickly jump to the next required field by tapping Next Required." [https://it.houstonmethodist.org/wp-content/uploads/2021/01/Feb-21-2021-Anesthsia-Staff-Companion.pdf]
- The screen for changing an infusion rate: not found in public sources.

**Device data**
- Devices are attached by name or by scan: "Most of the time, your device should automatically associate with your patient’s chart when you file “Start Data Collection” and scan the patient’s wristband." [https://sites.google.com/view/sjanesthesia/epic-tips]
- Capture continues without the workstation: "as long as you’ve started the process of vitals pulling into your chart, they will continue to pull into the chart even if your computer logs out or even turns off". [https://sites.google.com/view/sjanesthesia/epic-tips]
- Where the monitor is not interfaced, vitals are typed: "any anesthetics provided in those locations will need to have manually inputted vitals". [https://sites.google.com/view/sjanesthesia/epic-tips]
- In PACU or on a ward, a "Pull Vitals" button copies the nurses' monitor data into the record. [https://sites.google.com/view/sjanesthesia/epic-tips]
- Review happens in a "Data Validate activity", which can show "unvalidated data" from several devices at once. [https://it.houstonmethodist.org/wp-content/uploads/2021/01/Feb-21-2021-Anesthsia-Staff-Companion.pdf]
- How a single reading is marked as artifact: not found in public sources.

**Staff, attestation, handoff**
- Staff are entered with a start time: "Use Add Me to quickly add yourself to the case". [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- Supervising physicians file timed attestations: "When the faculty uses the “Induction” attestation within the EPIC anesthesia record, this is sufficient to meet this requirement". [https://anesth.utmb.edu/Residents/Joint_Commission/Compliance%20Plan%202024.pdf]
- Billing depends on them: "The anesthesiologist must attest that the documentation reflects the services rendered prior to services being billed." [https://www.utsystem.edu/sites/default/files/documents/ut-system-reports/2024/utsw-revenue-cycle-charge-capture-department-of-anesthesiology-report/utsw-revenue-cycle-charge-capture-department-of-anesthesiology-report.pdf]
- Epic then checks overlap between cases: "Epic automatically conducts a concurrency check". [https://www.utsystem.edu/sites/default/files/documents/ut-system-reports/2024/utsw-revenue-cycle-charge-capture-department-of-anesthesiology-report/utsw-revenue-cycle-charge-capture-department-of-anesthesiology-report.pdf]
- Provider-to-provider handoff uses a sidebar report built with the Multicenter Handoff Collaborative and released in August 2019. [https://d-nb.info/1240264445/34]
- It includes lines and airways ("The LDA (Lines, Drains, and Airways) section displays the invasive devices present in the patient at the moment of the handoff") and ends with one button. [https://d-nb.info/1240264445/34]
- That button "(1) files the “Handoff Event,” marking the formal transition of care and (2) opens the “Staffing” page". [https://d-nb.info/1240264445/34]

**PACU handoff, post-evaluation, closing, billing times**
- "Anesthesia Start" opens billing time ("anesthesia start time (BILLING START)") and "Anesthesia stop ends the billing time." [https://sites.google.com/view/sjanesthesia/epic-tips] [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- After report to the PACU nurse the user clicks "Anesthesia Stop/Handoff" and can adjust the time. [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- The Postprocedure Evaluation note pulls in PACU vitals; "A note can't be signed if it still has wildcards in it." [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- One department's rule: "Post-anesthesia evaluation must be done within 48 hours after the end of the anesthesia care." [https://anesth.utmb.edu/Residents/Joint_Commission/Compliance%20Plan%202024.pdf]
- Missing items are listed under Postprocedure > Requirements: "Recommended items in RED should be reviewed and addressed as needed before closing the encounter". [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]
- Closing is one action: "Click Sign Record to finalize it and indicate it is ready for billing". [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx]

**Mobile (Haiku = phone, Canto = iPad, Rover)**
- Intraop charting is not done on them at one site: "They are not meant to replace any intraprocedure documentation (i.e. intra-op medication administration)". [https://sites.google.com/view/sjanesthesia/epic-tips]
- NoteWriter is missing there too: "it does not support the NoteWriter functionality". [https://sites.google.com/view/sjanesthesia/epic-tips]
- What does exist: a "Guardian" tab listing "all of your actively running anesthetics" [https://sites.google.com/view/sjanesthesia/epic-tips], "anesthesia monitor views in Haiku and Canto on iOS" [https://uctechnews.ucop.edu/news-uc-davis-healths-anesthesia-department-elevates-patient-care-with-cutting-edge-innovations-in-the-february-epic-update/], and post-evaluation notes ("how to write a post eval note using Epic on a mobile device") [https://bpb-us-e2.wpmucdn.com/sites.wustl.edu/dist/8/4853/files/2026/05/Anesthesia-Mobile-Post-Eval-Note-Tip-Sheet.pdf].
- A 2024 update note lists "pull-to-refresh and swipe-to-delete functionality for events and authentication activities" in Haiku and Canto, so some event handling exists on mobile. [https://uctechnews.ucop.edu/news-uc-davis-healths-anesthesia-department-elevates-patient-care-with-cutting-edge-innovations-in-the-february-epic-update/]
- Another site's rollout note: "Haiku/Canto enable Anesthesia Providers to complete basic documentation and review patient information while on the go". [https://www.methodistmd.org/files/epic/Application-Changes/Epic_Changes_Anesthesia.pdf]
- The handoff report was desktop-only when its authors published. [https://d-nb.info/1240264445/34]
- Anesthesia charting on Rover: not found in public sources.
- At one site the OR workstation is a touchscreen, used to "time stamp your Quick Event sequence (induction, airway placed, etc.), then go back after your case is stable/underway and fill in the details". [https://sites.google.com/view/sjanesthesia/epic-tips]

## 2. Oracle Health / Cerner: SA Anesthesia (SurgiNet Anesthesia)

**Names and layout**
- "SA Anesthesia is a specific module within PowerChart which is designed to replace the current state paper charts"; the launch button is spelled "SaAnesthesia"; Stanford's guide calls it "SurgiNet Anesthesia". [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf] [https://hi.northernlighthealth.org/Flyers/Quick-Reference-Guides-(QRGs)/Pharmacy/QRG-4410-Complete-Anesthesia-Intra-Op-Part-1.aspx] [https://ether.stanford.edu/library/LPCH%20Training%20Guide%20-%20SurgiNet%20Anesthesia.pdf]
- One screen with numbered areas, modelled on the paper chart [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf]:
  - Demographics Bar: "the OR, ASA Class and Anes Type can be accessed directly by clicking on the name within the demographics bar". [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf]
  - "Medications- will appear at the top and display the drug name including concentration, dosage, when it was administered and the cumulative amount of drug administered." [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf]
  - Gases and Monitors rows, filled by device integration. [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf]
  - "Vital Signs Graphing- equivalent of the graphical component of the paper record used to capture vital signs." [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf]
  - "Event Pane - Actions/Events from the To Do List can be dragged and dropped here to capture the event details and times". [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf]
  - "Workflow Pane - contains the To Do, Documentation and Reminders views". [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf]

**Macros and the To Do List**
- "Macros are bundles of actions and events that are commonly grouped together for anesthetic care." [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/Create_a_New_Macro_in_SA_Anesthesia.htm]
- Each macro line has two tick boxes. "Items listed as Execute will populate directly on the record when macro is executed." [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/Create_a_New_Macro_in_SA_Anesthesia.htm]
- "Items listed as To Do will flow to the To Do list until appropriate time arrives during a case". [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/Create_a_New_Macro_in_SA_Anesthesia.htm]
- Result, per Stanford: "A Macro will enter all of the medications, fluids, monitored values, and actions to the case with the click of a button." [https://ether.stanford.edu/library/LPCH%20Training%20Guide%20-%20SurgiNet%20Anesthesia.pdf]
- Macros are opened from the toolbar or with F3, and are maintained per institution by an "Anesthesiologist Admin" role. [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf] [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/Create_a_New_Macro_in_SA_Anesthesia.htm]

**Device association (BMDI)**
- "When you log in to an anesthetic record, the first thing you will be prompted to do is associate a device." [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/SA_Anesthesia_-_Device_and_Monitoring.htm]
- Data flows only after a second step: "you must first tell the anesthetic record which values to pull in. To do this, you need to execute your monitor macro." [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/SA_Anesthesia_-_Device_and_Monitoring.htm]
- How artifact is edited or flagged: not found in public sources.

**Medications, fluids, actions**
- Click a cell on the drug row: "Click the dose on the graph. The Add Medication Administration window displays." [https://hi.northernlighthealth.org/Flyers/Quick-Reference-Guides-(QRGs)/Pharmacy/QRG-4410-Complete-Anesthesia-Intra-Op-Part-1.aspx]
- Dose maths is linked: "Documenting the dose amount, volume, or weight-based dose automatically updates all three items." [https://hi.northernlighthealth.org/Flyers/Quick-Reference-Guides-(QRGs)/Pharmacy/QRG-4410-Complete-Anesthesia-Intra-Op-Part-1.aspx]
- Touch is supported: "If using a touchscreen computer, the keypad on the right can also be used." [https://hi.northernlighthealth.org/Flyers/Quick-Reference-Guides-(QRGs)/Pharmacy/QRG-4410-Complete-Anesthesia-Intra-Op-Part-1.aspx]
- Infusions are a bar on the row: "The blue triangle symbol (a.k.a. delta) in this dialog allows rate changes to be made." and "The red circle allows the stop time of the infusion to be entered." [https://ether.stanford.edu/library/LPCH%20Training%20Guide%20-%20SurgiNet%20Anesthesia.pdf]
- Fluids use a "Start Bag" button; timed Reminders can be snoozed: "When the reminder alert displays, snooze, dismiss, or note the item as complete." [https://hi.northernlighthealth.org/Flyers/Quick-Reference-Guides-(QRGs)/Pharmacy/QRG-4410-Complete-Anesthesia-Intra-Op-Part-1.aspx]

**Suspend, finalize, sign**
- At the end there are two paths: "Suspend the Anesthesia Record or Finalize the Anesthesia Record". [https://cstcernerhelp.healthcarebc.ca/Specialties_and_Roles/Surgery/Anesthesia_Workflows/Handover_for_Anesthesia_OR_to_PACU_using_SA_Anesthesia.htm]
- Finalize first opens a "Stop Data" window listing everything still running. [https://cstcernerhelp.healthcarebc.ca/Specialties_and_Roles/Surgery/Anesthesia_Workflows/Handover_for_Anesthesia_OR_to_PACU_using_SA_Anesthesia.htm]
- A count of gaps is shown ("The number of deficiencies displays with the Deficiencies icon.") and "Some tasks are a hard stop and must be addressed in order to be finalized." [https://hi.northernlighthealth.org/Flyers/Quick-Reference-Guides-(QRGs)/Pharmacy/QRG-4410-Complete-Anesthesia-Intra-Op-Part-1.aspx] [https://cstcernerhelp.healthcarebc.ca/Specialties_and_Roles/Surgery/Anesthesia_Workflows/Handover_for_Anesthesia_OR_to_PACU_using_SA_Anesthesia.htm]
- Leftover To Do items must be cleared: "You can either document upon it or ignore it." [https://cstcernerhelp.healthcarebc.ca/Specialties_and_Roles/Surgery/Anesthesia_Workflows/Handover_for_Anesthesia_OR_to_PACU_using_SA_Anesthesia.htm]
- Supervision is a signature rule: "a first year resident requires the attending to sign prior to being able to finalizing the record". [https://cstcernerhelp.healthcarebc.ca/Specialties_and_Roles/Surgery/Anesthesia_Workflows/Handover_for_Anesthesia_OR_to_PACU_using_SA_Anesthesia.htm]
- Downtime rule at one site: "In the case where a downtime occurs lasting more than 30 minutes, the remainder of the case will be documented on a paper Anesthesia Record." [https://ether.stanford.edu/library/LPCH%20Training%20Guide%20-%20SurgiNet%20Anesthesia.pdf]
- A phone or tablet version of SA Anesthesia: not found in public sources.

## 3. Other AIMS

| System | Form factor | What the vendor or users say | Source |
|---|---|---|---|
| GE Centricity Perioperative Anesthesia | Touch screen | "a touch screen designed for intraoperative anesthesia documentation, clinical scripts to help providers follow standard protocols, and vital sign device capture" | [https://www.gehealthcare.com/en/products/software/centricity-software] |
| Philips IntelliSpace Critical Care and Anesthesia (ICCA) | Not stated on page | "ICCA is a high-acuity clinical documentation system designed to complement your EMR." | [https://www.usa.philips.com/healthcare/product/HCNOCTN332/intellispace-critical-care-and-anesthesia] |
| Dräger Innovian Anesthesia | Not stated on page; web-based pre-op assessment | One record "from pre-op assessment to the PACU" | [https://www.draeger.com/en-us_us/Products/Innovian-Anaesthesia] |
| Provation iPro | Mobile, cloud | "Document NORA procedures on a mobile device, in or out of the OR." | [https://www.provationmedical.com/ipro-anesthesia/] |
| Plexus Anesthesia Touch | iPad and Windows touchscreen | "works on an iPad and touchscreen Windows workstation"; vitals "requires separate transmitter connected to patient monitors" | [https://www.anesthesiallc.com/plexustg] [https://apps.apple.com/us/app/anesthesia-touch/id1591014588] |
| Graphium AnesthesiaEMR | iPad-first, Apple Pencil | "We digitize your exact forms and put them on the iPad"; "red means required, and entering data turns it yellow" | [https://graphiumhealth.com/anesthesia-emr/] |
| Talis ACG-Anesthesia | Touchscreen "Cockpit" | "The Talis Cockpit is the interoperative touchscreen user interface that can be configured for all anesthesia case types using case templates." | [https://talisclinical.com/anesthesia-aims/] |
| Medaxion Pulse | iPhone and iPad, per an App Store search snippet | Sold as "Anesthesia EHR Technology"; one App Store review reads "Hire a new UX person!" | [https://www.medaxion.com/products/] [https://apps.apple.com/us/app/medaxion/id362352674] |
| VitalRecorder (VitalDB) | Windows, Mac, Raspberry Pi | "Free for research and clinical use"; records waveforms and vitals from monitors over a serial or network cable | [https://vitaldb.net/vital-recorder/] |

What the tablet-first products do differently:
- Graphium keeps the paper page and allows handwriting: "you can still write anywhere with the Apple Pencil". [https://graphiumhealth.com/anesthesia-emr/]
- Graphium fills fields in bulk: "Macro buttons and custom templates set any red or yellow field on your form with a single tap". [https://graphiumhealth.com/anesthesia-emr/]
- Graphium promises not to block care: "we never block a provider from documenting care." [https://graphiumhealth.com/anesthesia-emr/]
- Graphium is not offline-capable: "AnesthesiaEMR requires a network connection for electronic charting." [https://graphiumhealth.com/anesthesia-emr/]
- Its monitor link buffers instead: "If the iPad briefly loses Wi-Fi, the monitor link keeps recording independently and the trends backfill at their original timestamps when you reconnect." [https://graphiumhealth.com/anesthesia-emr/]
- Anesthesia Touch uses the camera: "Use the iPad's camera to append supporting images to documents". [https://apps.apple.com/us/app/anesthesia-touch/id1591014588]

## 4. Open-source and low-resource options

| What | Finding | Source |
|---|---|---|
| Open-source anesthesia record | One hobby repository: "A digital anesthesia record (*Narkoseprotokoll*) for ambulatory (outpatient) procedures — built for iPad and desktop". German interface, fictional data, no stars. | [https://github.com/BlackPi3/anesthesia-record] |
| OpenEMR | No anesthesia form ships with it: "there is not a specific type for anesthetist". Users are told to build one in the layout editor. | [https://community.open-emr.org/t/creating-an-anesthetist-notes-form/21218] |
| OpenMRS / Bahmni | The Operation Theatre module stores scheduling fields, including "anaesthetist". An intraop anesthesia form: not found in public sources. | [https://bahmni.atlassian.net/wiki/spaces/BAH/pages/2316239224/Operation+Theatre+-+Module] |
| eMission (surgical missions) | "eMission is a web-based open-source electronic health record and database record keeper." Works offline after first load: "content can be accessed and added with or without internet connection." Holds ASA status and anesthesia type; no vitals grid is described. The paper reports no patient data. | [https://link.springer.com/article/10.1007/s44250-023-00035-9] |
| Tablet e-logbook, Nepal | 14 non-doctor providers; "A total of 4143 cases were recorded."; "1% cases were entered incompletely". A case log, not a minute-by-minute record. | [https://pubmed.ncbi.nlm.nih.gov/28504991/] |
| Low-cost AIMS, India | Locally built SQL database with "data entry on personal devices through wi-fi" and "drop down menus for easy data entry". | [https://pmc.ncbi.nlm.nih.gov/articles/PMC4966358/] |
| DHIS2 tracker, South Africa | Proof of concept "capturing patient-level data using the District Health Information Software 2 (DHIS2) tracker module" for surgical indicators. A registry, not an anesthesia record. | [https://pmc.ncbi.nlm.nih.gov/articles/PMC12853495/] |
| Web-based theatre register, Tanzania | First web-based operating theatre recording at one institute; over 4449 procedures logged. | [https://onlinelibrary.wiley.com/doi/10.1002/wjs.12239] |
| Camera capture of monitor screens | Preprint, 6,498 images including Vietnamese ICUs: "The end-to-end extraction accuracy exceeded 98.9% for core physiological parameters". | [https://arxiv.org/html/2511.23355v1] |
| Lifebox or WFSA charting app | Not found in public sources. | — |
| App capturing from a Bluetooth pulse oximeter into an anesthesia record | Not found in public sources. | — |

## 5. Evidence on AIMS

**What improves**
- Accuracy of vitals: handwritten charts flatten the trace. In 81 paired records "the handwritten record peak, standard deviation, and fractional rate of change were less than, and the trough and median were larger than, those in corresponding computer records". [https://europepmc.org/article/MED/10960387]
- Completeness: context-sensitive mandatory fields were "associated with high record completeness rate and data concordance", and "The AIMS implementation was deemed successful by 98% of the anesthesiologists." [https://europepmc.org/article/MED/22244818]
- Antibiotic timing: after an on-screen reminder, compliance "increased from 82.4% to 89.1%". [https://europepmc.org/article/MED/17513642]
- A systematic review found "strong evidence for the inclusion of near real-time and point-of-care CDS in AIMS to enhance compliance with perioperative antibiotic prophylaxis and clinical documentation". [https://europepmc.org/article/MED/27530457]
- Billing: a 2010 review lists "Facilitating capture of anesthesia-related billing charges" among benefits in the peer-reviewed literature. [https://pmc.ncbi.nlm.nih.gov/articles/PMC3387486/]
- Legibility: manual-record errors named in one paper include "illegible entries". [https://pmc.ncbi.nlm.nih.gov/articles/PMC4966358/]

**Time burden**
- Video study, 66 cases: manual 14.11% versus automatic 12.39% of case time, no significant difference; "record keeping still occupies 10–15% of the anaesthetist's intraoperative time". [https://academic.oup.com/bja/article/74/5/619/244606]
- Small 1993 video study, 10 cases: documentation took "14.9% vs. 36.6%" of the anesthetist's time, computer versus manual. [https://europepmc.org/article/MED/8373603]
- 2026 simulation, 27 anesthesiologists: electronic entry was faster, "median 540 vs. 1140 s; p = 0.0016". [https://europepmc.org/article/MED/42278773]
- Randomized simulation: same vigilance ("AIMS, 56.7% vs manual, 56.7%; P=.50") and lower workload ("AIMS, 34.2 vs manual, 46.7; P=.02"). [https://europepmc.org/article/MED/32543440]

**Known problems**
- Artifact gets stored. One prospective study: "0.0 for heart rate", "0.3 for oxygen saturation", "2.3 for noninvasive blood pressure values", and "14 for invasive blood pressure values" (percent of values). [https://link.springer.com/article/10.1007/s12630-012-9754-0]
- A second study of blood pressure points: "the live observed incidence of artifacts was 2.1%". [https://pmc.ncbi.nlm.nih.gov/articles/PMC7943498/]
- Distraction: non-charting use of the workstation was "16 (3, 33)% of a median 80 (39, 143) min of procedure time", but with "no independent association" with hemodynamic variability. [https://europepmc.org/article/MED/23103559]
- Alert fatigue: "Alert fatigue results in end users disregarding up to 9 out of 10 notifications at some facilities." [https://www.apsf.org/article/technologys-escalating-impact-on-perioperative-care-clinical-compliance-and-medicolegal-considerations/]
- Cost, in the same 2010 review: "$4,000-$10,000 per operating room plus an additional $14,000-$45,000 for AIMS server installation". [https://pmc.ncbi.nlm.nih.gov/articles/PMC3387486/]

**What anesthesiologists say they want**
- Korean survey, 102 staff: most preferred AIMS, but complained of "user-discomfort during short, simple or emergency surgeries, doubtful legal status, and inconvenient placement of the system". [https://europepmc.org/article/MED/22558502]
- "Decision-support features embedded within routine workflows were used more frequently than those requiring additional navigation." [https://europepmc.org/article/MED/42278773]
- A Reddit commenter (archived 2025-03-12): "The times I’ve seen over documentation cause trouble are when people use an excessive amount of macros or scripts and ultimately introduce incorrect information into the chart." [https://web.archive.org/web/20250312073040/https://www.reddit.com/r/anesthesiology/comments/1gehc5u/documentation_less_is_more/]

## 6. The paper anesthesia record

- Layout: "Intraoperative anesthesia records invariably consist of a grid with the time across the top in 5-minute increments, and a column down the left side to record information about medications or anesthetic gasses and patient data." [https://www.medleague.com/knowledge-base/decoding-anesthesia-records/]
- Symbols: "Vital signs are recorded using a series of Vs. The upper V is the systolic (top number in the blood pressure). The upside down V below it is the diastolic blood pressure value. It is common to record the pulse as a period." [https://www.medleague.com/knowledge-base/decoding-anesthesia-records/]
- US federal Optional Form 517 shows the classic page; I checked the layout by rendering the PDF. [https://www.gsa.gov/system/files/of517.pdf]
  - Header: procedure, date, OR number, surgeon, and start and stop times for anesthesia and for the procedure. [https://www.gsa.gov/system/files/of517.pdf]
  - Tick-box blocks: PRE-PROCEDURE, MONITORS AND EQUIPMENT, ANESTHETIC TECHNIQUES, AIRWAY MANAGEMENT, RECOVERY ROOM. [https://www.gsa.gov/system/files/of517.pdf]
  - Time runs left to right along a "TIME:" row. Below it, row groups from top to bottom: agents and gas flows, fluids, "Urine" and "EBL", monitors (FiO2, saturation, end-tidal CO2, temperature), the vital-signs graph scaled 20 to 200, then ventilation. [https://www.gsa.gov/system/files/of517.pdf]
  - Right-hand column: "TOTALS" beside the agent and fluid rows, then a "SYMBOLS" legend beside the graph, including "X ANESTHESIA", pulse as a filled dot, and "T TOURNIQUET". [https://www.gsa.gov/system/files/of517.pdf]
  - Bottom: "Symbols for Remarks", position, provider names and a "REMARKS" box. [https://www.gsa.gov/system/files/of517.pdf]
  - Back of the form: "PRE-ANESTHESIA EVALUATION", ASA PS 1–5 and E, and a "POST-ANESTHESIA NOTE". [https://www.gsa.gov/system/files/of517.pdf]
- Other example forms:
  - AANA anesthesia record, 1991, with near-identical blocks. [https://www.aana.com/wp-content/uploads/2023/01/anesthesia-record-form-complex-form-1.pdf]
  - AAOMS sedation record with a drug grid ending in a "TOTAL" column, ASA and Mallampati tick boxes. [https://aaoms.org/wp-content/uploads/2024/04/sample_anesthetic_record.pdf]
  - Ministry of Health Malaysia GA Form 2024. [https://www.moh.gov.my/images/04-penerbitan/penerbitan-klinikal/perkhidmatan-pembedahan/GA_Form_2024_Anaesthesia_Record_Registered.pdf]
- England: an initial 28 hospital record templates were analysed; "at least 75% of records including at least 70 key data items". [https://pmc.ncbi.nlm.nih.gov/articles/PMC10963021/]
- A UK standards report on the anaesthetic chart turned up in search; I did not read it. [https://theprsb.org/wp-content/uploads/2023/07/Anaesthetic-Chart-Standard-Discovery-Report-FINAL.pdf]
- WFSA, Lifebox or Association of Anaesthetists template forms: not found in public sources.

## 7. Data standards (brief)

- **ASA Physical Status**: ASA 1 "A healthy patient", ASA 2 "A patient with systemic disease that is mild", up to ASA 6; a suffix E marks an emergency. [https://www.ncbi.nlm.nih.gov/sites/books/NBK441940/table/article-17453.table1/] [https://www.ncbi.nlm.nih.gov/books/NBK441940/]
- **HL7 FHIR**: an Intra-Procedural Anesthesia implementation guide exists but is a draft ("This guide is not an authorized publication"). [https://build.fhir.org/ig/HL7/intraproc-anesthesia/]
  - Planned scope includes "Milestone events", "Medication administrations (bolus and continuous infusion)" and device or manual vital signs. [https://confluence.hl7.org/display/FHIR/FHIR+IG+for+Intra-Procedural+Anesthesia+Records]
  - Its artifact list currently holds only an example Patient profile. [https://build.fhir.org/ig/HL7/intraproc-anesthesia/artifacts.html]
  - Mapping events to Procedure, drugs to MedicationAdministration and vitals to Observation is the common approach. [unverified]
- **Device data**: the IHE Device Enterprise Communication profile works by "mapping PCD data from proprietary syntax and semantics into a single syntactic and semantic representation for communication to the enterprise". [https://www.ihe.net/uploadedFiles/Documents/DEV/IHE_DEV_TF_Rev10-0_Vol1_FT_2024-11-04.pdf]
  - The message is "PCD-01: Communicate PCD Data"; the terms come from ISO/IEEE 11073-10101. [https://www.ihe.net/uploadedFiles/Documents/DEV/IHE_DEV_TF_Rev10-0_Vol1_FT_2024-11-04.pdf]
- **openEHR**: an ASA archetype exists, "openEHR-EHR-OBSERVATION.asa_status.v1". [https://ckm.openehr.org/ckm/archetypes/1013.1.1336] A whole anaesthetic-record archetype: not found in public sources.
- **AQI NACOR**: the "Minimum Required Data Elements AQI Program" table includes Anesthesia Start Time, Anesthesia End Time, Anesthesia Type and ASA Physical Status. [https://www.asahq.org/aqi/partners/data-submission-resources]
- **LOINC**: 8867-4 Heart rate, 9279-1 Respiratory rate, 59408-5 "Oxygen saturation in Arterial blood by Pulse oximetry". [https://loinc.org/85353-1/panel]
- **SNOMED CT** codes for anesthesia events: not looked up.

## 8. Patterns worth copying, and patterns users complain about

**Worth copying**
| Pattern | Why | Source |
|---|---|---|
| Paper-chart layout: drug rows on top, vitals graph in the middle, events below | Cerner states it is the "equivalent of the graphical component of the paper record"; Graphium digitizes the exact form | [http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_%20Anesthesiologist_2.pdf] [https://graphiumhealth.com/anesthesia-emr/] |
| Case-type macro chosen first, pre-loading drug rows, reminders and the event sequence | Both products start the case this way | [https://quizlet.com/530114902/anesthesia-100-flash-cards/] [https://www.youtube.com/watch?v=j7SOYkRUmts] [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/Create_a_New_Macro_in_SA_Anesthesia.htm] |
| One large "next event" button, plus a back-time option | Lets the user time-stamp during induction and "fill in the details" later | [https://quizlet.com/530114902/anesthesia-100-flash-cards/] [https://sites.google.com/view/sjanesthesia/epic-tips] |
| Per-item choice of *do now* or *remind me* inside a macro | Cerner's Execute versus To Do columns | [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/Create_a_New_Macro_in_SA_Anesthesia.htm] |
| Reminder chain as the driver of documentation | On-time antibiotic dosing rose from 82.4% to 89.1% after a reminder was added | [https://quizlet.com/530114902/anesthesia-100-flash-cards/] [https://europepmc.org/article/MED/17513642] |
| Linked dose, volume and weight-based dose fields | One entry fills the other two | [https://hi.northernlighthealth.org/Flyers/Quick-Reference-Guides-(QRGs)/Pharmacy/QRG-4410-Complete-Anesthesia-Intra-Op-Part-1.aspx] |
| Running totals and colour by drug class on the timeline | Read-at-a-glance drug history | [https://it.houstonmethodist.org/wp-content/uploads/2022/01/Feb-13-2022-Anesthesiologist-Companion.pdf] |
| Visible list or count of missing items, then one sign action | Epic Requirements list and Sign Record; Cerner Deficiencies icon | [https://aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx] [https://hi.northernlighthealth.org/Flyers/Quick-Reference-Guides-(QRGs)/Pharmacy/QRG-4410-Complete-Anesthesia-Intra-Op-Part-1.aspx] |
| Context-sensitive required fields | High completeness with good usability ratings | [https://europepmc.org/article/MED/22244818] |
| Handoff report ending in one button that files the event and opens staffing | Built with a multicentre safety group | [https://d-nb.info/1240264445/34] |
| Capture that survives the client | Epic keeps pulling vitals after logout; Graphium's link backfills after Wi-Fi loss | [https://sites.google.com/view/sjanesthesia/epic-tips] [https://graphiumhealth.com/anesthesia-emr/] |
| Never block care; allow free handwriting or typing | Graphium's stated rule | [https://graphiumhealth.com/anesthesia-emr/] |

**Complained about, or flagged as a risk**
| Pattern | Kind of evidence | Evidence | Source |
|---|---|---|---|
| Macros that chart things that did not happen | User report | Reddit comment on incorrect chart content | [https://web.archive.org/web/20250312073040/https://www.reddit.com/r/anesthesiology/comments/1gehc5u/documentation_less_is_more/] |
| Macro creation locked by administrators | User report | "Ours is locked out per administration; but we used to be able to create entire macros for cases" (archived 2021-11-04) | [https://web.archive.org/web/2023/https://www.reddit.com/r/anesthesiology/comments/qkezuh/epic_shortcuts/] |
| Every site looks different | User report | Same Reddit thread | [https://web.archive.org/web/2023/https://www.reddit.com/r/anesthesiology/comments/qkezuh/epic_shortcuts/] |
| Poor fit for short, simple or emergency cases | Survey | Korean user survey | [https://europepmc.org/article/MED/22558502] |
| Too many alerts | Safety-foundation article | Up to 9 in 10 ignored at some facilities | [https://www.apsf.org/article/technologys-escalating-impact-on-perioperative-care-clinical-compliance-and-medicolegal-considerations/] |
| Stored artifact, worst for invasive pressures | Study | 14 percent of invasive blood pressure values | [https://link.springer.com/article/10.1007/s12630-012-9754-0] |
| Handoff tool with no hard stop | Authors' own limitation | "Without such a “hard stop,” it is possible for the receiving clinician to bypass all the information" | [https://d-nb.info/1240264445/34] |
| Poor UX in a mobile-first product | User review | Medaxion App Store review quoted in section 3 | [https://apps.apple.com/us/app/medaxion/id362352674] |
| No intraop charting on the phone | Site tip sheet | Epic Haiku/Canto at one site | [https://sites.google.com/view/sjanesthesia/epic-tips] |
| Double-click hazards | Training-guide warning | "double mouse clicks can launch two of the same command, so use with caution!" | [https://ether.stanford.edu/library/LPCH%20Training%20Guide%20-%20SurgiNet%20Anesthesia.pdf] |
| Two-step device set-up | My inference | Cerner needs device association and then a monitor macro | [https://cstcernerhelp.healthcarebc.ca/Applications/SA_Anesthesia/SA_Anesthesia_-_Device_and_Monitoring.htm] |
| Cloud tablet apps that need a live network | My inference, for offline sites | Graphium and Anesthesia Touch both require a connection | [https://graphiumhealth.com/anesthesia-emr/] [https://apps.apple.com/us/app/anesthesia-touch/id1591014588] |

## Could not verify

- Epic's own documentation and any screenshots: behind login, not read.
- Epic: the exact labels of the Incision and Emergence events, the infusion rate-change screen, how one reading is marked as artifact, a dedicated airway-exam form, anything on Rover.
- How much intraop charting Epic allows on Haiku or Canto: sources conflict. A 2024 update note mentions events and monitor views on mobile; a site tip sheet says mobile is not for intraprocedure documentation. [https://uctechnews.ucop.edu/news-uc-davis-healths-anesthesia-department-elevates-patient-care-with-cutting-edge-innovations-in-the-february-epic-update/] [https://sites.google.com/view/sjanesthesia/epic-tips]
- Cerner: artifact handling, any mobile client, the pre-anesthesia note screens (covered in a workbook I did not fetch).
- Reddit: live threads were blocked. I read two archived snapshots and the Epic employee's profile page; several threads on likes and dislikes were not readable.
- Medaxion and Philips CompuRecord screens; Medaxion's iPhone and iPad support comes from a search snippet, not a fetched page.
- The folio3 vendor blog names an Epic "Quick Event Sequence" and "Close Encounter" check; I could not confirm those labels in hospital material. [https://digitalhealth.folio3.com/blog/epic-anesthesia-module/]
- Any WFSA, Lifebox or Association of Anaesthetists template record, and any Lifebox or WFSA charting app.
- Any published pilot of a full intraoperative electronic anesthesia record in a low-income country with outcome data. The pilots found are logbooks and registries.
- The PRSB anaesthetic chart report and a 2021 scan of AIMS vendors in the US and Canada were found but not read in full. [https://link.springer.com/10.1007/s10916-021-01781-0]
- SNOMED CT codes, and LOINC codes for blood pressure, end-tidal CO2 and ASA class.
- All tip-sheet details are site-specific and may differ in another hospital's build.
