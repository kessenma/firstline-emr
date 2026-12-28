# Who works on a surgical case? Assignment models and 'My cases' screens in hospital software

*Research briefing for Firstline, 27 Dec 2026. Scope: established hospital products and staffing tools. Medical missions are covered in a separate briefing and left out here.*

**How to read this.** A URL follows each sourced claim. Text in 'double quotes' is copied word for word from the linked page. **[unverified]** marks things I know from memory but did not confirm in a public source. Most vendor manuals require a login, so the evidence comes mainly from hospital training tip sheets, help sites, and journal papers.

## Plain-language glossary (terms used below)

- **OR**: operating room. A **case** is one scheduled operation on one patient in one room.
- **Anesthesiologist**: a physician who specializes in anesthesia. **CRNA**: certified registered nurse anesthetist, a nurse with advanced anesthesia training. **Resident**: a doctor still in specialty training. **Attending**: the fully trained physician who is responsible for the patient.
- **Medical direction / supervision**: one anesthesiologist oversees several rooms at once, each staffed by a CRNA or resident.
- **Block time**: OR time reserved for a particular surgeon or service. **Add-on case**: a case booked after the schedule was set, often urgent.
- **Treatment team**: the record of which clinicians are currently caring for a patient. **Track board / status board**: a live, shared list of patients or cases with their status.
- **Charge nurse**: the senior nurse on a shift who coordinates the unit and hands out nurse-to-patient assignments.
- **Triage**: sorting patients by urgency. **Acuity**: how sick a patient is, or how much care they need. **LOS**: length of stay.

---

## 1. Epic (OpTime, Anesthesia, patient lists, Haiku/Rover)

### 1a. How a surgical case gets booked: the surgeon requests it and a scheduler places it
- OpTime is Epic's OR module: "OpTime is Epic's operating room management application which serves three primary functions: surgery scheduling, preference card management, and perioperative documentation." https://epicsupport.sites.uiowa.edu/epic-resources/optime
- The surgeon's side, or clinic staff working for the surgeon, places a **Case Request** order. In Seattle Children's go-live guide: "Surgical specialties and others who perform OR procedures place case request orders in Epic." https://depts.washington.edu/dbpeds/EPIC/Epic%20Journey%20Adventure%20Guide.pdf
- Intermountain's clinic-staff guide explains how to "create a case request, enter patient information, and coordinate with Intermountain OR Schedulers". Its required fields are "Location, Patient Class, Provider, Procedure, and Anesthesia type." https://securedrop.intermountain.net/affiliate/pdf/Affiliated-Surgical-Scheduler-Guide-Prep-for-Procedure.pdf
  - The surgeon is named on the request, so **the surgeon is attached to the case from the start**. Nobody assigns the surgeon later.
  - Anesthesia appears only as an "Anesthesia type". **The request does not name an anesthesia person** https://securedrop.intermountain.net/affiliate/pdf/Affiliated-Surgical-Scheduler-Guide-Prep-for-Procedure.pdf.
- **OR Marketplace** works as propose-and-confirm for OR time: "The OR Marketplace activity can be used by surgeons, clinic staff, and OR schedulers to review time, request time, and release individual block times". After a request, "OR Schedulers will approve the request or send a follow up message to your inbasket." The guide adds that "OR Marketplace IS NOT Case Entry." https://www.trinityhealthmichigan.org/sites/default/files/2026-10/2026_epiccare_link_-_or_marketplace.pdf
- Coordinators still make some booking decisions by hand: "Surgical coordinators will continue to manually combine two case requests into one surgical case." https://depts.washington.edu/dbpeds/EPIC/Epic%20Journey%20Adventure%20Guide.pdf

### 1b. Snapboard: staff are assigned to rooms and cases
- **Snapboard** is Epic's drag-and-drop board of rooms and cases for the day. At University of Iowa, "The Snapboard is used to assign Nursing resources to rooms and cases." and "After hours OR cases will be scheduled on the Snapboard." https://epicsupport.sites.uiowa.edu/epic-resources/optime
- The same tool handles anesthesia: "The Snapboard is used to assign Anesthesia resources to rooms and cases." https://epicsupport.sites.uiowa.edu/epic-resources/anesthesia
- Vanderbilt calls the person who makes anesthesia assignments the **anesthesia-in-charge (AIC)**: "The AIC uses this information to optimally allocate anesthesia staff and providers across operating rooms." AICs use a "snapboard" "system that AICs utilize for reviewing surgical cases when making assignments". https://pmc.ncbi.nlm.nih.gov/articles/PMC7929715/
  - The researchers built a high-acuity flag for that board. Their stated goal was to "lower the cognitive burden, uncertainty, and time requirements of making the daily assignments" https://pmc.ncbi.nlm.nih.gov/articles/PMC7929715/.
- Epic's anesthesia record has a **staffing** form that tracks who is responsible right now. Houston Methodist's upgrade notes mention "the staffing window" and say "the currently responsible anesthesiologist is selected by default". https://it.houstonmethodist.org/wp-content/uploads/2022/01/Feb-13-2022-Anesthesiologist-Companion.pdf
- Epic also lets clinicians add themselves. Aspirus's anesthesia practice guide says: "Use Add Me to quickly add yourself to the case". https://www.aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx
  - In other words, the board can pre-assign anesthesia staff, and the clinician can still record 'I'm on this case' at the point of care.

### 1c. What anesthesia and OR clinicians open first: a room or status board, not a personal list
- In the Aspirus guide, the anesthesia provider's starting screen is a board: "The first activity I see is the Status Board". https://www.aspirus.org/Uploads/public/Documents/Integration/TrainingMaterials/Epic%20Anesthesia%20Guided%20Practice.docx
- University of Utah: "Users can view the status board to see cases and procedures scheduled in Epic." Users can save a "my default" board. https://education.hrit.utah.edu/ITS/Tip%20Sheets/Status%20Board.pdf
- Two people can work on a case at once: "A patient's anesthesia chart can be opened by multiple users simultaneously." Other parts of the chart behave differently: "Epic will lock for editing, if two people are in the same area of the chart at the same time." https://depts.washington.edu/dbpeds/EPIC/Epic%20Journey%20Adventure%20Guide.pdf

### 1d. Patient lists: My List, treatment-team Sign In, and Assign Me
- **Self sign-in (nurses, inpatient).** Northwestern Medicine's sign-in tip sheet says signing in lets RNs "Automatically add themselves to the patient's treatment team". They also "Be automatically removed from the patient treatment team three hours after the end of the shift if they do not sign out before they leave". https://physicianforum.nm.org/uploads/1/1/9/4/119404942/sign-in_and_create_patient_assignment.pdf
  - Clinicians can leave a single patient: right-click and pick **End My Assignments**, after which "The patient will no longer display on your My Patient List."
  - "Charge RNs can select all the patients on the unit to create a unit census in the home workspace." https://physicianforum.nm.org/uploads/1/1/9/4/119404942/sign-in_and_create_patient_assignment.pdf
- Houston Methodist: "Once the end time is reached, patients will be automatically removed from your My Patients list." Also: "Your assigned patients should also display in Rover." **Rover** is Epic's phone app for nurses. https://it.houstonmethodist.org/wp-content/uploads/2020/09/CLN010-Sign-In-and-Sign-Out-Functionality.pdf
- Rover troubleshooting: "Use the Sign In activity to assign yourself to your patients." https://it.houstonmethodist.org/wp-content/uploads/2020/10/Rover-Smartphone-FAQs.final_.5-4-2020_101620.pdf
- **Charge-nurse assignment in the same system.** Methodist Le Bonheur's manager guide: "You are the charge Nurse/PCC making assignments for the next shift." It continues: "The Wizard may suggest Nurses based on workload score and previous assignments." Then "The assignments completed will show up for the oncoming RN when they sign into their shift, placing the assigned patients on the brain and patient list." https://www.methodistmd.org/files/epic/Day-in-the-Life/Acute-Nursing-Support-Staff/NurseManager_Exploration_Guide.pdf
  - Epic therefore supports **both** routes into a "My Patients" list: a nurse signs in and picks patients, or the charge nurse's assignments appear when the nurse signs in.
- **ED Track Board, Assign Me (physicians, self-select).** UNC's ED guide: "If you do not Sign In, you will not be able to assign yourself to patients." Next step: "To assign yourself to a patient, hover over the patient name on the Track Board, right-click and click on Assign Me." The result: "This will put your initials on the track board and route Hospital Chart Completion deficiencies to your In Basket." https://static1.squarespace.com/static/60e73120a7367601b809526c/t/60e737ef56b8a504622ed151/1625765872921/ED+EPIC+WORKFLOW.pdf
  - Views on the board: "My Patients view will list patients you have assigned yourself to." Patients nobody has picked up are flagged: "You will look for the RED patient status color to know which patients do not have a provider assigned to them." https://static1.squarespace.com/static/60e73120a7367601b809526c/t/60e737ef56b8a504622ed151/1625765872921/ED+EPIC+WORKFLOW.pdf
- University of Kansas defines the board's views. "My Patients – Patients that have you assigned to their treatment team." The unclaimed queue is "MD Next to See – Patients that still need an Attending assigned to their treatment team." https://www.kansashealthsystem.com/-/media/project/website/pdfs-for-download/covid19/surge/ed-provider-asap-quick-start-guide.pdf?la

### 1e. Mobile apps: Haiku (phone)
- In Haiku, surgeons find their cases on their **schedule**, not on a patient list: "If you're a surgeon and your cases are scheduled in Epic, they also appear on your schedule." "The schedule shows each patient's age and sex, as well the appointment type." Users can also look at other people's schedules: "To see schedules for other groups, departments, or colleagues, tap". https://www.chsbuffalo.org/wp-content/uploads/2024/06/haiku-for-ios-users-quick-start-guide-101720.pdf
- Haiku patient lists show icons for new information ("indicates new abnormal results"), and the default list is set on the desktop https://www.chsbuffalo.org/wp-content/uploads/2024/06/haiku-for-ios-users-quick-start-guide-101720.pdf.
- I found no public source for an Epic screen literally called 'My Cases' for anesthesia staff.

---

## 2. Oracle Health / Cerner (SurgiNet, Perioperative Tracking, PowerChart, PowerChart Touch)

- **Staff Assign (SurgiNet), a coordinator assigns anesthesiologists to rooms.** From British Columbia's CST Cerner help: "Staff Assign is an application used to assign an Anesthesiologist to an OR Location which will appear on Perioperative Tracking (the Surgical Slate)." https://cstcernerhelp.healthcarebc.ca/Applications/SurgiNet_apps/Staff_Assign_for_Anesthesia.htm
  - The steps run a day ahead ("Click Tomorrow's Date"). The left pane lists available staff ("Window on the left displays Scheduleable Anesthesiologist Resources"). The scheduler drags across a time range for each room, then checks for clashes ("Verify Conflicts displays as None") and saves https://cstcernerhelp.healthcarebc.ca/Applications/SurgiNet_apps/Staff_Assign_for_Anesthesia.htm.
- **Perioperative Tracking**, the shared OR board. "Perioperative Tracking is the equivalent of a slate with real-time updates on current status." To open a chart, the anesthesiologist states their role: "You will need to establish a relationship with your patient in order to view patient chart". http://learn.phsa.ca/cst/learningmaterials/workbooks/Surgery_Provider_Anesthesiologist%20_1.pdf
  - UPMC's tip sheet offers two views, **Case Tracking List** and **Perioperative Tracking**. The large-format list "shows all of the ORs in the system", and users then pick the OR "based on procedure and" current location. https://www.neuro.pathology.pitt.edu/sites/default/files/surginetcasetracking.pdf
- **SurgiNet Anesthesia opens cases by room.** "The next screen that displays is called the Case Selection screen." It defaults to the current OR and searches "for the day's cases scheduled for that room". If the case isn't booked yet, "Blank records are only to be opened in Emergency situations" and get linked to the case afterwards. https://ether.stanford.edu/library/LPCH%20Training%20Guide%20-%20SurgiNet%20Anesthesia.pdf
- **PowerChart patient list types.** All from one page: https://cstcernerhelp.healthcarebc.ca/Applications/Patient_List/Patient_List_Overview.htm
  - "Assignment lists – Display a list of patients assigned to the user through Staff Assignment." These come from a coordinator.
  - "Relationship lists – Display a list of patients for which the user has a qualifying relationship." The clinician claims these. "Relationships can be inactivated by right-clicking a patient in a Relationship Patient List."
  - "Schedule lists – Display a list of patients that have scheduled appointments" for a resource.
  - Location lists update automatically: patients "are added and removed from the list as they are admitted, transferred or discharged".
  - "Proxy – Patient Lists can be shared from one user to another in PowerChart." This supports covering for a colleague.
  - The page does not name a list called 'My Patients' in Cerner. That label varies by site [unverified].
- **Staff Assignment (PowerChart), the charge-nurse model.** The page is addressed to "those designated with the responsibility of making Staff Assignment". The user drags a patient icon onto a clinician ("Drag it over to the clinician who will be caring for the patient", dropped "head to head"). It also says "A manual process of allocating staff to patients may also still exist outside CST Cerner." Nurses then see the list in **CareCompass**. https://cstcernerhelp.healthcarebc.ca/Applications/PowerChart/Staff_Assignement/Staff_Assignment_and_Assignment_List_Overview.htm
- **PowerChart Touch** (iPad/phone) reuses the desktop lists: "Users are advised to set up their Desktop version of PowerChart with their Patient Lists". From the main menu, users "Click Search Patient Clinic Schedule or Patient List as required". https://www.ruh.nhs.uk/careers/millennium/PowerChart/documents/PowerChart_Touch_Full_Guide.pdf

---

## 3. Anesthesia staffing: monthly schedule vs. the daily room board

Anesthesia staffing happens in two layers. A long-range schedule decides who works which day. A daily board decides which room each person covers.
- PerfectServe (Lightning Bolt) describes the two layers as "managing both a long-range staffing schedule and a daily OR case assignment layer—matching the right provider to the right procedure, room, and surgeon simultaneously". On swaps: "Administrators can require approvals or allow self-service". https://www.perfectserve.com/resources/faq
- QGenda: "an administrator can make daily OR room assignments within QGenda's Daily Tab". The administrator can "schedule direct providers and supervisors in different rooms as well as assign cases to each room". In addition, "the administrator can use the program to send notifications when changes are made". https://www.qgenda.com/blog/hipaa-compliant-anesthesia-provider-scheduling/
- Swaps in QGenda need both people to agree. Clinicians can "Give away, pick up or trade shifts by selecting 1-Way or 2-Way swaps". Then "the other provider(s) involved will receive an email notification from QGenda asking them to login and approve or deny the swap". https://physicianforum.nm.org/uploads/1/1/9/4/119404942/tip_sheet_-_qgenda_schedule_overview_-_clinicians.pdf
- How one residency publishes room assignments: "QG schedule should be published weekly, no later than Friday for the following week". "Chief will be granted Admin access to make assignments in QG". https://sites.google.com/view/mdairhandbook/mda/for-chiefs-schedule-makingqgenda
- **The board runner role.** At Ochsner: "The Board Runner, a staff anesthesiologist who coordinates the department's clinical activities, makes daily case assignments." Assignments are matched to each trainee's learning needs: "The Board Runner selects from the broad menu of the cases available to meet each resident's needs." https://education.ochsner.org/gme/training-programs/anesthesiology-residency/clinical-experience/
  - Nuvance's rotation covers "staffing, room analysis, balancing resources/demands, and running the board for anesthesia scheduling". https://learning.nuvancehealth.org/wp-content/uploads/2023/09/2023-2024-Anesthesia-Block-Schedule-2.pdf
  - Vanderbilt's name for the same job is AIC (see 1b).
  - Another common name is 'OR czar' [unverified]; I found no public source for it.
- **Supervision ratios limit how the board can be filled.**
  - US Medicare rule: an anesthesiologist medically directs when "The physician directs qualified individuals involved in two, three, or four concurrent cases." https://www.ecfr.gov/current/title-42/section-414.46
  - Virginia state report: "The medical direction model uses one physician anesthesiologist who is responsible for overseeing up to four CRNAs, or a 1:4 ratio." https://jchc.virginia.gov/documents/CRNA%20Final%20Report.pdf
  - Vanderbilt's local rule: "Our supervision requirements allow anesthesia faculty to staff up to two rooms if an anesthesia resident or student nurse anesthetist is involved, or up to four rooms if only certified registered nurse anesthetists are involved." https://pmc.ncbi.nlm.nih.gov/articles/PMC7929715/
  - So one supervising anesthesiologist appears on 2 to 4 rooms at once, with a different person in each room. A supervisor's 'my cases' list therefore spans several rooms at the same time.
- **Newer apps.** AnesthesiaFlow (iOS) sells an "Assignment Board" with "AI-powered assignment suggestions with built-in fairness scoring". For staff, the pitch is "Walk in already knowing your room, your surgeon, and their preferences." It also offers "one-tap Notify Attending". https://apps.apple.com/us/app/anesthesiaflow/id6759236349

---

## 4. ED track boards: the main example of clinicians picking their own patients

- Most EDs let physicians pick. In Epic this is **Assign Me** on the Track Board, with an unclaimed queue such as **MD Next to See** (section 1d). A 2022 paper says "In most EDs, residents self-assign patients at their discretion." https://pmc.ncbi.nlm.nih.gov/articles/PMC9187128/
- **Known problems with self-assignment:**
  - *Cherry-picking.* Wisconsin measured "pickup time", the gap between a patient being roomed and a resident claiming them. In their data, "the median time to pickup was 6 minutes". Pickup varied by complaint, which suggests "preferentially choosing patients with simpler workups and less perceived diagnostic ambiguity". https://pubmed.ncbi.nlm.nih.gov/26874338/
  - *Preference shapes measured performance.* A 294,915-visit study found choice effects that disappeared when one doctor was alone: "These differences were absent or highly attenuated during overnight shifts, when only 1 physician was on duty and there was limited room for patient selection." https://pmc.ncbi.nlm.nih.gov/articles/PMC6991274/
  - *Gaming the queue.* The literature names "foot dragging (holding up patient dispositions to avoid taking new patients), social loafing (waiting for other physicians to take patients from a queue when working in teams or before shift changes), and cherry picking/selection bias". https://pmc.ncbi.nlm.nih.gov/articles/PMC9338821/
  - *Batching* (claiming several patients at once). In one ED, "batched patients on average spent 15.9 minutes longer in room, a 5.6% increase over single assignment patients". https://pmc.ncbi.nlm.nih.gov/articles/PMC9338821/
  - A five-ED study and experiment found "94% of healthcare workers and 73% of physicians choosing to batch even when it reduces their own payoffs". The authors "suggest changes to the assignment interface in the electronic health record system as a more promising remedy". https://arxiv.org/html/2605.24208
- **Fixes: rotational or automatic assignment.**
  - Mayo Clinic compared the two models. Under rotational assignment, "patients are assigned to physicians automatically according to an algorithm". After switching, "median arrival to provider time 39 to 22 minutes (44%)" and "left before being seen 0.73% to 0.36% (51%)". https://pubmed.ncbi.nlm.nih.gov/26452721/
  - Their algorithm: at shift start, "the algorithm assigned 3 consecutive patients to the oncoming physician". After that it rotated, and "The algorithm did not assign new patients to a physician within 90 minutes of the end of the shift." https://pubmed.ncbi.nlm.nih.gov/26452721/
  - Another automated system "assigns one patient at the start of the shift, another 30 minutes later, and one patient every hour thereafter, throughout the shift". Resident visits rose from about 0.52 to 0.82 per hour. https://pmc.ncbi.nlm.nih.gov/articles/PMC9187128/
- **Relevance to Firstline.** These problems come from a continuous stream of unscheduled patients. Elective OR lists are planned a day ahead, which mostly removes the 'who grabs the next patient' race. Triage and add-on cases are the exception [unverified inference].

---

## 5. Nursing: the charge nurse assigns

- Assignment by a charge nurse is the default. Workload balance is the recurring complaint. "Traditional methods of assigning patients to nurses may lead to unbalanced nursing workload." https://europepmc.org/article/med/32427663
- EHR tools: Epic's Assignment wizard suggests nurses by workload score (1d). Cerner Staff Assignment uses drag-and-drop, and its lists can't be edited by the nurse (2).
- **OR charge nurse.** An observational study of a 12 ft board found "Very rarely does anyone, beside the charge nurse, update the display board." Still, around 7 am "staff receive or sometimes discuss room assignments democratically". Even in this model, assignments are partly negotiated. https://pmc.ncbi.nlm.nih.gov/articles/PMC419423/
- At UHN's EPR, signing in does not lock a patient: forgetting to sign out "will not block other nurses from adding the patient(s) to their own assignment". Sign-out checks for missed documentation. https://www.uhnmodules.ca/For_Staff/computer_education/Robohelp/RNs_-_Staff_Assignment.htm

---

## 6. Patterns across products

| Topic | What the products do |
|---|---|
| **Assign** | A coordinator places people on rooms or cases: Snapboard (Epic), Staff Assign (Cerner), QGenda Daily Tab, board runner/AIC, charge-nurse wizard (sources in sections 1–5). |
| **Claim** | The clinician adds themselves: ED **Assign Me**, nurse **Sign In**, anesthesia **Add Me** (1d, 1b). |
| **Propose and confirm** | OR Marketplace requests approved by OR schedulers (1a). QGenda swaps approved by the other provider (3). Lightning Bolt "require approvals or allow self-service" (3). |
| **Two people on one item** | Epic allows several people on one anesthesia chart and locks other chart sections (1c). Cerner Staff Assign flags clashes before saving ("Verify Conflicts") (2). UHN lets more than one nurse add the same patient (5). I found no public source that describes an explicit 'already claimed by X' message. |
| **Unassigned queue** | Epic **MD Next to See** list. RED status for patients with no provider (1d). |
| **Notifications** | Assign Me sends chart-completion tasks to the In Basket (1d). QGenda sends notifications on change and swap emails (3). AnesthesiaFlow offers Notify Attending (3). |
| **Reassigned / finished** | Epic drops the patient 3 h after shift end if the nurse forgets to sign out (Northwestern), or exactly at shift end (Houston Methodist). **End My Assignments** removes one patient. Cerner location lists drop discharged patients. Relationships can be inactivated (1d, 2). |

### Comparison table

| Model | Who decides | Where used | Strengths | Known problems |
|---|---|---|---|---|
| Coordinator assigns (board) | Board runner / AIC / OR scheduler / charge nurse | Epic Snapboard, Cerner Staff Assign, QGenda Daily Tab, nurse assignment wizards | Respects supervision ratios and skill mix. Gives balanced workload and a single source of truth. | Needs a dedicated person every day. High cognitive load (Vanderbilt). Unbalanced if done by hand (nursing papers). |
| Clinician claims (self-assign) | Each clinician | ED Track Board "Assign Me", nurse Sign In, anesthesia "Add Me" | Fast. No coordinator needed. Works at the point of care. | Cherry-picking, batching, foot dragging, unclaimed patients. Needs an unassigned queue and a visual flag. |
| Automatic / rotational | Algorithm with rules | Some EDs (Mayo, others) | Shorter waits. Fewer patients leave unseen. Fair distribution. | Needs reliable data on arrivals and shifts. Less flexibility. |
| Propose and confirm | Requester proposes, owner approves | OR Marketplace, QGenda swaps, Lightning Bolt approvals | Audit trail. Neither side is surprised. | Slower. Requires someone to watch the approval queue. |
| Hybrid (pre-assigned, self-adjustable) | Coordinator sets the plan, clinicians correct it | Epic: Snapboard staffing + "Add Me" in the record. OR desk room talk (section 5) | Plan exists ahead of time and reality gets captured. | Plan and actual record can drift apart unless the UI shows both. |

---

## What a 'My cases' screen usually shows

Based on the Epic, Cerner, Haiku, PowerChart Touch, and staffing tools above:
- **Default scope: today**, with a date picker for tomorrow, since assignments are made the day before (Cerner "Tomorrow's Date", Ochsner, MDA). Haiku's schedule has a calendar and day selection (sections 1e, 2, 3).
- **Columns (OR/anesthesia):** scheduled time, room, patient name, age/sex, procedure, surgeon, anesthesia type, case status (pre-op / in room / PACU, the recovery room / done), and alert or acuity flags. Haiku shows age, sex, and appointment type. Intermountain's case request records location, provider, procedure, and anesthesia type. Vanderbilt added a high-acuity flag (1a, 1b, 1e). Exact column sets vary by site [unverified].
- **Grouping:** by day, then by room in time order. Status boards and Perioperative Tracking work by room, and SurgiNet Case Selection defaults to the current room (1c, 2).
- **Views and filters:** My Patients / Next to See (unassigned) / All Patients, plus care area and status (1d). Schedules for colleagues and departments are one tap away (1e). Users can choose a default list (1d, 1e).
- **Indicators:** new results, new notes, and the patient's status color. RED means no provider is assigned (1d, 1e).
- **Lifecycle:** patients drop off automatically when a shift ends, on discharge, or on "End My Assignments". There is no separate 'completed' tab in the public guides (1d, 2).

## Design implications for a small team app

- **Separate 'planned' from 'actual'.** Store a planned assignment (from the coordinator or the case request) apart from the actual staff recorded in the case (Epic's staffing form, "Add Me"). Many mission teams will skip the planning step. The case record still needs a 'who did it' field.
- **The surgeon is already known.** Case requests name the provider (1a). Assignment UI mainly matters for anesthesia and nursing roles.
- **Assign or claim can be one data model with a per-org policy.** Products use both on the same records: Epic nurse Sign In and the charge-nurse wizard both feed **My Patients**. A per-organization toggle (coordinator-only / self-claim / both) matches what the industry does.
- **If self-claim is enabled, build an unassigned queue and make it loud.** Copy **MD Next to See** and the RED badge. Claim one case at a time, since the ED studies show batching cost.
- **Support one anesthesiologist on several rooms at once.** Medical direction runs 1:2 to 1:4. A per-case role field (supervising vs. in-room) beats a single 'assignee' field.
- **Handle conflicts at save time.** Follow Cerner's "Verify Conflicts": warn on double-booking or overlapping times, but allow it. Epic lets several people share an anesthesia chart.
- **Plan offline.** Assignments are mostly made the evening before. Sync the next day's list to phones in advance, then let changes merge in.
- **Notify on change**, the way QGenda does. Show reassignment in the list (for example 'moved to Dr X') instead of making the case disappear silently.
- **Remove cases on rules.** Completed cases leave Today but stay under Past or History. Mirror Epic's automatic removal after the shift.
- **Small teams don't need an algorithm.** Rotational assignment helps in high-volume EDs. A 3–10 person mission is closer to the OR desk, where one coordinator or a quick group discussion settles rooms.

---

## Could not verify (not found in public sources)

- Epic's Snapboard anesthesia handouts (Iowa OnBase links) and any Epic screen named 'My Cases' for anesthesia: the handouts require login.
- Epic's internal role name for the anesthesia coordinator. Public sources use local names: Board Runner, AIC.
- 'OR czar' as a role title: no public source found.
- Reddit r/anesthesiology 'Who runs the board' thread: blocked to fetchers. Its search snippet says the board runner makes next-day assignments and decides when people go home, but I did not read the page.
- Cerner list named 'My Patients' and PowerChart Touch column layout: not found.
- What Epic or Cerner displays when two clinicians claim the same patient (e.g., an 'already assigned' warning): not found.
- ShiftAdmin's assignment features; Lightning Bolt's daily OR board screens: marketing text only.
- Northwestern 'OR Case Request' order page: returned 403/empty.
