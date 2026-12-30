# 05: Five more sources, and what they show next to what is built

Read 28 Dec 2026 from the public pages below, by people who are not clinicians. Kyle sent the five
links on 22 Dec 2026 and asked whether they fill gaps in the record. This file is the research
behind the [round 2 work order](../round-2/README.md).

How to read the citations:

- Every sourced line ends with its source in square brackets, a link. The addresses are listed
  once, under [Sources](#sources).
- Text in double quotes is copied from the fetched page and was checked against it by a script.
- "From a picture" means the fact was read from a screenshot inside the tip sheet, not from text.
- Nothing here is clinical advice, and nothing here says what a team should do.

## 1. Salem Health: the surgeon's workspaces in Epic

A five-page tip sheet for surgeons, dated 01-2019. It is mostly screenshots; the text is about 30
lines. It is about the surgeon's side, not anesthesia. [1][s1]

- Before the operation, one navigator holds the orders and the history: "write preop orders, a new
  H&P, or an H&P Update (interval note) all within" one navigator. [1][s1]
- After it, a navigator with two tabs, Floor and Discharge. [1][s1]
- The short operation note fills itself: "The Brief Op Notes section will automatically populate a
  SmartText with all the required information". [1][s1]
- From a picture (the Brief Op Note screen, one of the sheet's screenshots): the filled note has
  Date, Location, Name with date of birth and record number, Diagnosis, Procedures, Surgeons,
  Anesthesia, ASA, Estimated Blood Loss, Total IV Fluids, Drains, Staff, Indications, and an empty
  Findings line for the surgeon. [1][s1]
- The sheet's footer says the material contains confidential and copyrighted information of Epic
  Systems Corporation. So we link to it and describe it; we copy none of its pictures. [1][s1]

## 2. British Orthopaedic Association: tips for Cerner and Epic

General habits of orthopedic surgeons in two record systems. Almost nothing on anesthesia. [2][s2]

- A comment per patient on the operating list, written ahead of the day. [2][s2]
- Live tracking of theatres on the day ("case tracking" in the page's words). [2][s2]
- Favourites with the required fields already filled in. [2][s2]
- Operation note templates that colleagues share: you can "‘borrow’ your colleague’s operation note
  templates". [2][s2]
- Patient lists that can be shared with the team. [2][s2]

## 3. Niagara Health: the day of surgery, for anesthesia (Cerner)

One hospital's planned workflow, step by step (workflow 1769, version 15, March 2025). The most
useful of the five for the record. [3][s3]

- The assessment before feeds the record: the ASA class and the anesthesia type flow into the
  record and it "should be considered the source of truth". [3][s3]
- A block before the operation is charted in the record before the anesthesia time starts: "Do not
  start the professional time, simply chart any necessary meds/" (the line goes on). [3][s3]
- Drips that are already running are carried in: the provider can "select any Meds/Infusions to
  continue into" the record. [3][s3]
- The provider is asked to "Document the Cardiac Rhythm Interpretation". [3][s3]
- The ASA class and the anesthesia type sit in a banner at the top of the record. [3][s3]
- Theatre drugs reach the ward's medication record: "Medications documented in the Anesthesia
  Module send to the MAR" every 5 minutes, and they "are labelled (ANES)". [3][s3]
- A transfusion in theatre is a workflow of its own. [3][s3]
- There are branches for where the patient goes: a ventilated patient straight to critical care,
  an unexpected admission, a need for a higher level of care. [3][s3]
- A second person signs when the record needs it: "Supervisor signs record". [3][s3]
- At the end the record is suspended, the patient is taken to recovery, and the "receiving RN can
  launch the current anesthesia record" to go through the totals with the provider. [3][s3]
- Closing asks for the drip totals: "Finalize anesthesia record and enter infusion totals". [3][s3]
- A closed record can be opened again when something changes: "Unfinalize the Anesthesia Record as
  needed to update changes in patient" (the line goes on). [3][s3]

## 4. Niagara Health: anesthesia outside the operating room (Cerner)

The same hospital's workflow for work elsewhere in the building (workflow 15276, version 7). [4][s4]

- A request is either for now or for later: "Is this an unanticipated/ ad hoc Anesthesia request
  for a Procedure needed now" or a future need. A later one is booked and shown on tracking
  boards, and the department assigns a person. [4][s4]
- The kinds it lists, one short note each: emergency airway help, an epidural or its follow-up, an
  epidural blood patch, a lumbar puncture, a regional block, a central or arterial line, and
  monitored care for a procedure in another department. [4][s4]
- With an unstable patient, paper comes first: "Anesthesia will use Short Case Anesthesia Record
  (Paper Documentation)", care is written into the system afterwards, and "Any paper
  documentation is scanned into the PowerChart as soon as" possible. [4][s4]

## 5. AlertWatch OR: a decision-support display

A paper describing a display that sits beside the record. It is not a record. [5][s5]

- It "is a Food and Drug Administration (FDA) cleared decision support software device". [5][s5]
- A census view shows one tile per room with the anesthesia providers, a bar for how far the case
  is, and small icons. "A purple dot indicates that there is missing documentation." Other icons
  mark a difficult airway and an ASA class of 4 or 5. [5][s5]
- Two alerts stay on screen on purpose: "The rationale for having these alerts remain is to allow
  this information to be clearly noted/identified when there is a transition of care during a
  hand-over." [5][s5]
- A tab "links to the adult emergency reference algorithms for the most common emergent events in
  the operating room". [5][s5]
- One week at one university hospital: 5970 alerts in 1755 cases; "1568 were for documentation and
  billing reminders"; "approximately 2.5 text alerts per case" were clinical. [5][s5]
- The paper's own aim is to inform "without producing alarm fatigue". [5][s5]

## What they show next to what is built

Firstline's side was read in the code on `feat/my-cases` at 82a15dd6; each row's path is in the
work order's findings.

| # | The sources | Firstline today | In the work order |
| --- | --- | --- | --- |
| 1 | Short notes for work outside theatre [4][s4] | Every record is a full case with checklist pauses | A short kind of case (Phases 5, 8, 10) |
| 2 | A request, now or later, with a person assigned [4][s4] | My cases can call for someone on a case; nothing exists before there is a case | A request on the patient (Phases 5, 9, 10) |
| 3 | Drips carried in, totals at the end [3][s3] | A dose is one moment; no rate and no stop | Start, rate change, stop, a typed total (Phases 5, 7, 8) |
| 4 | Theatre drugs on the ward's medication record [3][s3] | Doses stay inside the record | "Given in theatre", read-only, on the chart (Phases 1, 2) |
| 5 | Where the patient went, and a named receiver [3][s3] | Handover summary and a note; no destination, no receiver | After the case (Phases 5, 7, 8) |
| 6 | A supervisor signs [3][s3] | A supervisor is a name on the case | Waits for an anesthetist |
| 7 | ASA and type in a banner [3][s3]; history on the display [5][s5] | The header has weight, allergies, technique, time | Key facts on the open case (Phases 1, 2) |
| 8 | A tile per room with marks [5][s5]; case tracking [2][s2] | My cases' Theatre list has rows with people and status | Anesthesia facts on those rows (Phases 3, 4) |
| 9 | A short operation note filled from the case [1][s1] | The procedure note is typed by hand | "Fill from the case" (Phases 1, 2) |
| 10 | Emergency algorithms one tap from the display [5][s5] | The manual is two or three steps from an open case | A row at the top of the open case, not fixed (Phase 2) |
| 11 | Rhythm [3][s3]; a transfusion workflow [3][s3] | Rounds have no rhythm; a blood product is a label and a volume | Waits for an anesthetist |
| 12 | Paper first, scanned in later [4][s4] | Entries can be back-timed; no photo on a case | A photo of the paper page on a case (Phases 5, 8, 10) |
| 13 | An update on the day instead of a new history [1][s1] | A changed assessment is a new row | Waits for an anesthetist |

## What they confirm

- A template proposes and a person confirms. Cerner's macro has an Execute step and a To Do
  list. [3][s3]
- A list of what is missing earns its place: about a quarter of one week's alerts were
  documentation and billing reminders. [5][s5]
- Late changes are kept visible, not hidden: Cerner reopens the record. [3][s3]
- Few alerts. The display's own goal is to avoid alarm fatigue. [5][s5]

## Not taken from them

Alerts from readings, a fluid balance worked out by the software, anesthetic depth shown as a
level, and suggestions from lab values are all in the display [5][s5]; reading monitors
automatically and billing times are in the Cerner build [3][s3]. The record's rules exclude all of
them (plan, Non-goals), and the display is a cleared device. [5][s5]

## Limits

- [1][s1] is mostly pictures. One picture was read for this file (the Brief Op Note); the lead
  read four on 22 Dec.
- [3][s3] and [4][s4] are one hospital's planned build. Another Cerner site will differ.
- [5][s5] describes a design and counts alerts. It reports no patient outcomes. Its two additional
  files (the alert list and the ranges) were not read.
- [2][s2] is a short advice page for surgeons.

## Sources

All five answered on 28 Dec 2026.

1. Salem Health, "Changes to Surgeon's Workspaces in Epic (Preprocedure and Postprocedure
   Buttons)", Clinical Informatics 01-2019. [Link][s1]
2. British Orthopaedic Association, "Tips and tricks for Cerner and EPIC". [Link][s2]
3. Niagara Health, "Perioperative - Anesthesiology - Day of Surgery Overview", Cerner workflow
   1769, version 15. [Link][s3]
4. Niagara Health, "Perioperative - Anesthesiology - Out of Department", Cerner workflow 15276,
   version 7. [Link][s4]
5. Tremper and others, "Design of a Novel Multifunction Decision Support Display for Anesthesia
   Care: AlertWatch OR". [Link][s5]

[s1]: https://www.salemhealth.org/docs/default-source/common-ground-docs-and-images/surgeon-buttons-tip-sheet.pdf?sfvrsn=5d1cc7e5_2
[s2]: https://www.boa.ac.uk/resource/tips-and-tricks-for-cerner-and-epic.html
[s3]: https://www.niagarahealth.on.ca/files/Perioperative-Anesthesiology-DayofSurgeryOverview2025-03-141141Approved.pdf
[s4]: https://www.niagarahealth.on.ca/files/Perioperative-Anesthesiology-OutofDepartment2025-03-141142Approved.pdf
[s5]: https://pmc.ncbi.nlm.nih.gov/articles/PMC5799913/
