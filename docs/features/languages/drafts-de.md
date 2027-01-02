# German first draft: notes for the reviewer

Written on 2026-12-23 by the worker that drafted `packages/shared/src/i18n/review/de.csv`.

**Every German text here is a machine draft. No native speaker has read any of it.** Every
drafted row has status `machine`; none is `reviewed`. I do not know how the texts look on a
screen: nothing was built or opened.

## What was drafted

| Audience | Rows | Drafted | Left in English |
|---|---|---|---|
| patient | 240 | 240 | 0 |
| clinical | 2,612 | 2,612 | 0 |
| admin | 1,138 | 1,138 | 0 |
| it | 729 | 50 | 679 |
| all | 4,719 | 4,040 | 679 |

- The 1,153 rows with `safety` = yes are all drafted. That includes the 50 `it` rows.
- The other 679 `it` rows stay English on purpose (plan D7).
- 111 drafted rows are the same as the English: codes, names, units, short month names,
  words German shares with English (`Status`, `Name`, `Server`, `Plan`), and the rows under
  "Kept in English on purpose".
- Order of work: patient and safety rows, then clinical, then admin.
- Two clinical rows came with the merge of `feat/languages` (the phone's notice after a
  change of language) and are drafted too.

## Rows that hold the patient tables' German

The app shows patients the German of the patient text tables, not the review file's. After
`feat/languages` got German tables, I put the tables' German into the rows of those texts,
through `import`, read from the tables with the tool's own reader (`tables.cjs`).

| What | Rows |
|---|---|
| Rows whose `where` starts with "Patient texts" | 185 |
| … that hold exactly a German text the tables have for that English | 166 |
| … whose English is a table text with no German in any table | 4 |
| … that are not table texts at all | 15 |
| Rows elsewhere whose English a table also holds; they hold the table's German too | 14 |

- Of the 166, 98 already had the same German as the tables; 68 were replaced.
- The 4 without German are the patient portal notices (`r117bc643fc`, `rdcfebb6055`,
  `r9f89aa84d9`, `raebb6b182f`). They keep my draft.
- The 15 are staff texts marked inside the two "Telegram link code" files, which are also
  table files ("Copy Code", "Generate Link Code" and so on). No table holds them. They keep
  my draft.
- The 14 elsewhere are texts the pharmacy page and the intake page also hard-code. 8 already
  matched; 6 were replaced so one English text has one German (`rbd9a055fd3`, `rc346a402da`,
  `r4e31a5553f`, `rdbe7ae583f`, `r1a1ed218ad`, `rf3424e6c18`). This goes one step past the
  rule "where starts with Patient texts"; it is easy to undo.
- The reader could not read 5 table values (a call or a condition instead of a text). I do
  not know their German.
- No English text has two different German texts in the tables.

## Patient table texts I would change

A second opinion on the tables' German. I changed neither the rows nor the tables. Overall
the tables read more simply than my drafts did, and I would keep most of them as they are.

| id | English | The table's German | My suggestion | Why |
|---|---|---|---|---|
| `r6e69306b73` | … Entering it wrong many times will lock the link for a while. | … Wenn der Code mehrmals falsch eingegeben wird, ist der Link für einige Zeit gesperrt. | … Wenn der Code zu oft falsch eingegeben wird, … | "mehrmals" is "several times". A patient may fear a lock after two tries, or not expect one after many. |
| `r32fb01462c` | It made me feel unwell | Ich habe das Medikament nicht vertragen | Mir ging es damit nicht gut | "nicht vertragen" says intolerance, which is more than the English. The code's key is `side-effects`, so the table may be what was meant; then the English is the weak one. |
| `r7b1c708ab1` | Your pharmacy could not fill your prescription, so it has been cancelled. | Ihre Apotheke konnte das Medikament nicht ausgeben. Deshalb wurde Ihr Rezept storniert. | … nicht abgeben. … | Pharmacies "geben ab" (Abgabe). "ausgeben" is understood, but it is not the usual word. |
| `rc74bf68054` | - To give you medical care and follow up with you. | - Um Sie medizinisch zu behandeln und nachzubetreuen. | … und mit Ihnen in Kontakt zu bleiben. | "nachbetreuen" promises aftercare. The English may only mean staying in touch. Legal text: someone who knows the law should decide. |
| `rae4a35df7a`, `rd3209fa44b`, `r99b58df4ba`, `r83732f3fae`, `raa9575b1d2` | … your doctor … | … Ihre Ärztin oder Ihr Arzt … | … Ihre behandelnde Person … (or one word for both) | The glossary says: where the English says Doctor for any clinician, translate as Clinician. Other table rows say "Ihre behandelnde Person" for "your clinician" (`rbd0fc93cb7`, `r634dc53f9c`). A patient now meets both for the same person. I find "Ärztin oder Arzt" the more natural one; the point is to pick one. |
| `ra6471775b1`, `rb36d5ba65c` | Doctor Information; Patient and Doctor Information | Ärztliche Angaben; Patientendaten und ärztliche Angaben | Angaben zur verordnenden Person | "Ärztliche Angaben" reads as "medical details given by a doctor", not "details about the doctor". |
| `r99b58df4ba` | Please contact your doctor to refill your prescription. | Wenn Sie ein neues Rezept brauchen, wenden Sie sich bitte an Ihre Ärztin oder Ihren Arzt. | Für ein Folgerezept wenden Sie sich bitte an … | The table turns an instruction into a condition. Small. |
| `r9e98d7a890` | Order Details | Angaben zum Rezept | keep, but note | The glossary has Order = Anordnung. The table's word is better for a patient; the glossary row may need a second sense. |
| `rf3424e6c18`, `ra786cde369` | Submitting...; … successfully submitted … | Wird gesendet...; … erfolgreich gesendet … | Wird abgesendet...; … abgesendet … | The glossary has Submit = Absenden, and the table itself says "Anmeldung absenden" (`r79d6a9274c`). |
| `rc96341e90d` | … please provide details. | … Bitte beschreiben Sie sie genau. | … Bitte machen Sie nähere Angaben. | "genau" asks for more than the English. Small. |
| `r7c4b01ee28` | Their camera is off | Die Kamera Ihrer behandelnden Person ist aus | keep if the text is only shown to the patient | The English does not say whose camera. |
| `r423ea485f9` | I confirm I am filling this form out on my own. | Ich bestätige, dass ich dieses Formular für mich selbst ausfülle. | keep | The table reads "on my own" as "for myself", which fits the next question about the relation to the patient. My draft had "selbst" (by myself). The English is the unclear one. |

Table texts I first drafted differently and now think are better than mine: "Mikrofon
einschalten" (Unmute microphone), "Patientenformular", "Jetzt nicht", "Möchten Sie beginnen?",
the shorter sentences in the two legal texts, and "Anmeldung" for a patient's registration.

## How to read this draft

- Formal "Sie" everywhere. Pair forms for people: "Patientin/Patient", "Chirurgin/Chirurg".
- Decimal point in numbers. Units, drug names, codes and product names are not translated.
- German quotes „…“. A dash in the English is "–" in German.
- "Failed to …" and "Couldn't …" are "… konnte nicht … werden" or "… fehlgeschlagen".
- The glossary's word was used even where I doubt it. The doubts are listed below.

## Rows I am least sure of

Most important first. "G" means the word comes from the glossary.

| id | English | Draft | Why unsure |
|---|---|---|---|
| `r77f8132916` | Do not dispense this prescription. | Geben Sie auf dieses Rezept nichts ab. | An instruction to a pharmacist. "abgeben" is my guess at the pharmacy's word. |
| `rdbaf2fbbe3` | Partially Filled | Teilweise abgegeben | Same word family; also `r47f4c43187`, `r436f00e9f0`. |
| `r9b26af4d03` | Over the limit in your table | Über der Höchstdosis in Ihrer Tabelle | "limit" is "Höchstdosis" in every local anesthetic row. A reviewer who knows anesthesia should confirm. |
| `r4739519e8d` | Ready for anesthesia? | Narkosefähig? | G, marked unsure there. |
| `re09bdddb15` | … marked as entered in error … | … als irrtümlich eingetragen markiert … | A fixed term in records; German hospitals may have another. Also `rdc6d4b9f5c`. |
| `r269138abb4` | Strike | Streichen | Striking an entry in the anesthesia record. "Durchgestrichen" is used for the state. |
| `r6758157054` | Send as a late entry | Als Nachtrag senden | "late entry" = "Nachtrag", "late note" = "Nachträgliche Notiz" (`rf5f6d4e2c4`). |
| `r2c32c0dd01` | Read it back | Zur Kontrolle vorlesen | Read-back of a dose before giving it. Longer than the English. |
| `r300b55fbb9` | Controlled drug | Betäubungsmittel | The German legal word. It may be narrower or wider than "controlled" where the team works. Log: "Betäubungsmittel-Nachweis" (`ref3ebf0dc8`). |
| `re9157889c4` | Fasting | Nüchternheit | Label in the pre-op assessment. |
| `ra1f541ab2d` | On problem list (resolved) | Auf der Problemliste (abgeklungen) | G, marked unsure. "abgeklungen" fits an infection, less so a healed fracture. |
| `r4b97317912` | … Please ask your clinician for a new one. | … Bitte fragen Sie Ihre behandelnde Person nach einem neuen Code. | G. Patients may find "Ihre behandelnde Person" odd. The tables say "Ihre Ärztin oder Ihr Arzt" where the English says "doctor"; see the table section. |
| `rc74bf68054` | Privacy notice for patients (long) | Datenschutzhinweis … | Legal text, now the tables' German. Needs a legal read, not only a language read. Same for `rd23f9fc5b5`. |
| `r1335ba7485` | No round yet | Noch keine Messrunde | "round" (one set of measurements) = "Messrunde" everywhere. My own word. |
| `r9592900376` | Technique | Verfahren | Anesthesia technique. |
| `rfaaa820ddf` | Drug Use | Drogenkonsum | The field holds recreational drugs, not medicines. `r512d4f3f2c` "Other Drugs" = "Sonstige Drogen". |
| `r2ba4ae902e` | Baseline Ambulation | Gehfähigkeit im Ausgangszustand | Also `re509163fdb`, `r0e884a5262`. |
| `rbdf27b31de` | Smoke Count | Rauchmenge | The code does not say what is counted. `r0847433982` "Drink Count" = "Trinkmenge". |
| `rf8589cf54b` | Attending Physician | Verantwortliche behandelnde Person | Filled from the care team's lead, who may not be a physician. |
| `rea62e99d04` | Refer | Überweisen | Sends the patient to another specialty inside the app. |
| `rd6011b9400` | Patient Follow-Ups | Nachsorge-Nachrichten an Patientinnen und Patienten | A list of follow-up messages. Long. |
| `r29ef5a3818` | Who was on it | Wer beteiligt war | Staff on an anesthesia case. |
| `r8c086a4794` | View Clinician & Triage | Für Behandelnde und Triage: | Leads into two link labels on the sign-in page. |
| `r59b33c51f9` | RX order has been completed … | Die Rezeptanordnung ist abgeschlossen … | G: Rx = Rezept, Order = Anordnung. "Rezeptanordnung" is not a word I know from German practice. |
| `rdea8b633b4` | … users must re-enroll passkeys | … Passkeys müssen neu registriert werden | Passive; "users" is dropped. |

## Glossary terms I would change

I kept every glossary word. These are the ones I would ask the reviewer about first.

| Term | Glossary | Reason |
|---|---|---|
| Clinician (to a patient) | Behandelnde Person | "Ihre behandelnde Person" is correct but stiff in patient texts. The patient tables already say "Ihre Ärztin oder Ihr Arzt" for "your doctor". |
| Order (medication) | Anordnung | With Rx it gives "Rezeptanordnung". "Verordnung" is the word I would expect. |
| Visit | Konsultation | Fine for a video visit; a field visit with vitals may be "Kontakt" or "Termin". The glossary notes this too. |
| Follow-up | Nachsorge | Fits care after treatment. It does not fit a follow-up email to a new staff account; there I wrote "Folge-E-Mail" (8 rows) and "Chat für Rückfragen" (1 row). |
| User | Benutzerkonto | Correct in lists. Sentences about people ("Users re-approved") read as if accounts act. |
| Team | Behandlungsteam | Long on the phone's short buttons ("Leave Team" = "Behandlungsteam verlassen"). |
| Resolved (problem) | Abgeklungen | See the table above. |
| Medical License | Berufszulassung | The glossary notes "Approbation" for doctors. I shortened to "Zulassung" on buttons. |

One-word glossary terms matched other meanings in 100 or so rows. I did not use the
glossary word there, because the meaning differs:

| English word | Glossary | Where it means something else | What I wrote |
|---|---|---|---|
| Open | Laufend | the button that opens a file (`rf60ac86860`) | Öffnen |
| Ready | Narkosefähig | "prescription is ready", "Ready to care for your patients" (`r97be5d3230`) | Bereit |
| Local | Lokalanästhesie | "Reset Local Data", "local times" | Lokal, Ortszeit |
| Signed, Sign | Unterschrieben, Unterschreiben | "Signed in as", "sign-in" | Angemeldet, Anmeldung |
| Cleared | Freigegeben | "Hospital cleared." (a field was emptied) | entfernt |
| History | Anamnese | call history, chat history, edit history | Verlauf |
| Call | Anruf | the button "Call" (`r58bc284f1e`) | Anrufen |
| Note | Notiz | "Note:" before a remark (`r6efae5955a`) | Hinweis: |
| Denied | Abgelehnt | "Access denied", "Microphone permission denied" | verweigert |
| Record | Protokoll | "Record no." of a chart (`r6cb6afaccd`) | Akten-Nr. |

These words need a context mark in the source, as `glossary.md` says for 11 of them.

## My own word choices

Not in the glossary; used the same way everywhere.

| English | German |
|---|---|
| limit (local anesthetic) | Höchstdosis |
| round (of measurements) | Messrunde |
| late entry / late note | Nachtrag / Nachträgliche Notiz |
| strike / struck through | Streichen / Durchgestrichen |
| read back | Zur Kontrolle vorlesen |
| technique (anesthesia) | Verfahren |
| recovery room | Aufwachraum |
| handover | Übergabe |
| backup | Sicherung |
| notice (staff bot) | Mitteilung |
| thread | Verlauf (Telegram), Unterhaltung (staff messages) |
| intake / active intake | Aufnahme / Aktive Aufnahme |
| reinstate | Wieder zulassen |
| boilerplate (legal texts) | Standardtext |
| version (legal texts) | Fassung |
| quiet hours | Ruhezeiten |
| N/A | k. A. |

## Rows that need a code change

| id | English | Problem | What would be needed |
|---|---|---|---|
| `r1c41537f58` | s | A plural made by adding "s" to "prescription" or "medication". The draft "e" happens to work for "Rezept" and "Medikament". | A plural form in the source. |
| `rca15ef476d`, `r8bf5ec7ac4`, `r88658cb6fd` | Add {noun}, Remove this {noun}?, Add another {noun} | The noun's gender and case change the German sentence. Drafts avoid it: "{noun} hinzufügen", "{noun}: Eintrag entfernen?", "{noun}: weiteren Eintrag hinzufügen". | One text per noun. |
| `ra9c00dccf0` | do not close this page | A sentence fragment joined to other text. | One whole sentence. |
| `r8c086a4794` | View Clinician & Triage | Followed by link labels in code. | One sentence with the links marked inside. |
| `r037783372e`, `rc5d9548889` | Approving, Denying | The bold first word of a sentence. The rest of the sentence is not in the review file and stays English. | The whole sentence as one text. |
| `ra63cfd90a5` | {neither} by neither | The last part of a sentence ("Of {n} approved staff: … by both, …"). The other parts are not in the review file. | The whole sentence as one text. |
| `ra0bfa9b35d` | Failed to {action} request. | `{action}` is the English word "approve" or "deny". Draft: "Anfrage konnte nicht bearbeitet werden ({action})." | Two texts, or a translated action. |
| rows with `{CLEARED_STATUS}`, `{NOT_CLEARED_STATUS}` | … | The placeholder inserts the English status name. | Insert the translated status. |
| `rdbace758a4` | DELETE ALL DATA | The code compares what the admin types with these English words. Kept English. | Compare with the translated phrase, or say in the label that the English words are typed. |
| eight rows, see below | "next", "redo", "stop", "save draft" | The dictation listens for the English words. Kept English (8 rows in the voice dictation sheet). | German trigger words in the recognizer. |
| five admin rows | … under Organization Profile, Privacy Settings, Staff Telegram Bot, Legal Documents, Server Setup | The section titles of the admin dashboard are not in the review file, so the screen shows them in English. The drafts quote the English title. | Put the section titles in the review file; then change these rows. |
| `rab0abba5ca` | Privacy Settings | A link to that section; kept English for the same reason. | Same. |

The voice command rows are the eight in "Phone › Patient chart › Notes › Voice dictation"
whose English is in double quotes; I did not copy their ids here.

## Kept in English on purpose

- `DELETE ALL DATA`, the spoken dictation commands, the admin section titles (see above).
- `/url`, `/start`, `/newbot`: bot commands.
- CSV column names in the bulk upload help: `country:`, `gender:`, `language:`,
  `phoneCountryCode:`, `specialty:`, and the field names in `rb1196bf12f`.
- Coolify's labels "Environment Variables", "Redeploy", "Secure Coolify": that product shows
  them in English.
- "Full Migration", "Past runs", "Code lists", "Missed call", "Answered call": labels of
  pages or messages that are not in the review file or stay English.
- Sample clock times `10:38 PM`, `10:39 PM` in the Telegram preview: the import flags changed
  numbers, so they are as written. A German screen would show 22:38.
- Names of services, variables, ports and tables in the push troubleshooting list.

## Rows that may not fit

I could not look at a screen. By length alone: 574 rows have a short English text (up to
22 characters and 3 words) and a German draft more than a third longer. 381 are clinical,
177 admin, 15 patient, 1 it. Most come from three choices the glossary or the rules make:
"Patientin/Patient" pairs, "Benutzerkonto", and "… wird geladen" / "… fehlgeschlagen".
The longest on what look like buttons, tabs or headers:

| id | English | Draft |
|---|---|---|
| `rd6011b9400` | Patient Follow-Ups | Nachsorge-Nachrichten an Patientinnen und Patienten |
| `rf1b86f15c4` | Patient's Full Name | Vollständiger Name der Patientin/des Patienten |
| `r966481234e` | Patient join link | Beitrittslink für die Patientin/den Patienten |
| `r778dbd0cac` | Mark triage cleared | Als von der Triage freigegeben markieren |
| `ra840cd23b9` | Telegram Patients Only | Nur Telegram-Patientinnen und -Patienten |
| `rb9e4b2f1e1` | Pharmacist RX View | Rezeptansicht für Apothekerin/Apotheker |
| `r2e45f1404d` | Staff Call Logs | Protokolle der Anrufe unter dem Personal |
| `r0c8304700b` | Any patient | Beliebige Patientin/beliebiger Patient |
| `r93a6b03863` | Patient City | Stadt der Patientin/des Patienten |
| `r8495ca312d` | Patients | Patientinnen und Patienten |
| `r1818966223` | New Patient | Neue Patientin/neuer Patient |
| `r000959444e` | Add Patient | Patientin/Patient hinzufügen |
| `rdfa6120a25` | Leave Team | Behandlungsteam verlassen |
| `r83c32d8e55` | View Full Chart | Vollständige Patientenakte ansehen |
| `rf8589cf54b` | Attending Physician | Verantwortliche behandelnde Person |
| `r961dff6d7e` | Clinician Specialty | Fachgebiet der behandelnden Person |
| `r897e88235f` | Reconnecting... | Verbindung wird wiederhergestellt... |
| `r733b03a80d` | Force Sync | Synchronisierung erzwingen |
| `rc0c108805f` | Sync status | Synchronisierungsstatus |
| `r4c57cb9765` | Usual route | Üblicher Applikationsweg |
| `rd27609308c` | Med Request | Medikamentenanforderung |
| `rbf33e61bba` | Add visit | Konsultation hinzufügen |
| `rcbc9502572` | Mark done | Als erledigt markieren |

The list is not complete. A screen check in German is still needed.

## English texts that are unclear, misspelt or inconsistent

Not changed; listed for whoever owns the English.

| Where | English | What |
|---|---|---|
| `re4adaa9566`, `r7257cff93c` (patient) | "… registration form-ui" | "form-ui" looks like a code name left in a patient text. |
| `r73e5d49d60`, `rf3d39e38d2` | "Medication Prescription Referral", "RX Prescription" | Two long names for a prescription; the glossary says both mean "Prescription". |
| sign-in rows | "Log in", "Login", "Log Out", "Logout", "Sign In", "Sign out" | Six spellings for two actions. German: "Anmelden", "Abmelden". |
| `r39d2cceca0` and others | "6-character code" and "6-digit code" | Both are used; one code has letters (ABC123). |
| `rbdf27b31de`, `r0847433982` | "Smoke Count", "Drink Count" | No unit or period. |
| `r2ba4ae902e`, `re509163fdb`, `r0e884a5262` | "Baseline Ambulation", "Baseline Ambulatory Status", "Baseline Ambulatory" | Three names for one field. |
| statistics views | folder name `staistics` | Misspelt in the path, so also in the `where` column. |
| push device rows (admin) | "All Environments" and "All environments", "All Platforms" and "All platforms" | Same text in two cases (the tool counts 245 such groups). |
| admin create-user view | "Countries of Operation (BETA-- this data is not saved yet …)" | A note to developers inside a label. |
| patient intake view | "You can preview each languages message …" | "language's". |
| onboarding modal | "full access to{displayName}" | No space before the placeholder. |
| `rc96341e90d` | "What is your medical complaint? please provide details." | Lower-case start of the second sentence. |
| phone notifications screen | "• Run: cd apps/web && pnpm dev" | A developer hint in a text marked for clinical staff. |

I did not copy an id for every row in this table. Search the review file for the English.

## What the second look changed

Method: after the 1,275 patient and safety rows were imported, I printed only the German,
wrote for each row what it says in English, and compared that with the English text. The
comparison by words alone agreed for 797 of 1,275 rows; I read the other 478 one by one.
Nearly all were the same meaning in other words ("limit" came back as "maximum dose").

**10 rows changed.** I found no lost or added negation, no swap of before and after or of
stop and pause, and no dialog whose buttons did not match its question. This was one reader
checking its own draft, so it will have missed things a second person would see.

| id | Before | After | Why |
|---|---|---|---|
| `r4e31a5553f` | Patientin/Patient überprüfen | Identität der Patientin/des Patienten bestätigen | "überprüfen" reads as examining the patient; the page checks identity. |
| `r47f4c43187` | Nicht einlösbar – dieses Rezept stornieren | Abgabe nicht möglich – dieses Rezept stornieren | The pharmacy dispenses ("abgeben"); the patient redeems ("einlösen"). |
| `rdbaf2fbbe3` | Teilweise eingelöst | Teilweise abgegeben | Same. |
| `r436f00e9f0` | Anmerkungen zum teilweise eingelösten Rezept | Anmerkungen zur Teilabgabe (Rezept) | Same. |
| `r7b1c708ab1` | Ihre Apotheke konnte Ihr Rezept nicht einlösen, … | Ihre Apotheke konnte Ihnen das Medikament auf Ihr Rezept nicht abgeben, … | Same; a pharmacy does not redeem. |
| `r6e69306b73` | Wird er mehrfach falsch eingegeben, … | Wird er zu oft falsch eingegeben, … | "mehrfach" is "several times"; the English says "many times". Softer warning than meant. |
| `rc96341e90d` | Bitte beschreiben Sie sie genau. | Bitte machen Sie nähere Angaben. | "genau" asked for more than "provide details". |
| `r26547be540` | Formular für Patientenangaben | Formular für Patientendaten | Same word as the other patient data labels. |
| `r39d2cceca0` | … den 6-stelligen Code … | … den Code mit 6 Zeichen … | "6-stellig" suggests digits; this code has letters. |
| `rc74bf68054` | … und Ihre Nachsorge zu übernehmen. | … und Ihre Behandlung weiter zu begleiten. | "follow up with you" is staying in touch, not a promise of aftercare. |

Six of these ten rows are table texts or share their English with one, and now hold the
tables' German instead: `r4e31a5553f`, `r7b1c708ab1`, `r6e69306b73`, `rc96341e90d`,
`r26547be540`, `rc74bf68054`. For three of them the table has the wording I had moved away
from; they are in "Patient table texts I would change". The other four rows are as shown.

Later checks over the whole draft (not part of the second look) changed 23 more rows: one
word for "round", the glossary's "Absenden" for submit, three clinical rows aligned with
their neighbours, numbers kept as written, and admin section titles quoted in English.

## What was not done

- No native speaker has read anything.
- The clinical and admin rows had no second look, only automatic checks: placeholders, line
  breaks, end punctuation, informal address, decimal commas, glossary words.
- The tables' German had no second look of the kind above: I compared it with my drafts
  where the two differed (74 rows), not row by row with the English hidden.
- The 679 `it` rows without a safety mark are not drafted.
- Nothing was looked at on a screen, so length and line breaks are unchecked.

## Catch-up round (2027-01)

Written on 2027-01-01 by the worker that drafted the German rows main's newer screens added
(my cases, the theatre list, drips, two-factor resets, backup codes, admin sections). Same
rules as above: every row is a machine draft with status `machine`; nobody has read them;
nothing was looked at on a screen. Existing drafts were not changed.

### What was drafted

| Audience | Rows `new` before | Drafted | Left in English |
|---|---|---|---|
| patient | 3 | 3 | 0 |
| clinical | 590 | 590 | 0 |
| admin | 628 | 628 | 0 |
| it | 671 | 8 (the `safety` rows) | 663 |
| all | 1,892 | 1,229 | 663 |

- 231 of them have `safety` = yes (sign-in, two-factor resets, drips, medical orders, deleting).
- Order: patient and safety rows, then clinical, then admin; screen by screen.
- The import refused no row. Later fixes to my own rows of this round: 6 (4 from the second
  look, 1 glossary word, 1 section title now quoted in German).

### What the second look changed

Same method as above, on the 231 patient and safety rows: German only, what it says written
down in English, then compared. **4 rows changed.** No negation lost, no before/after or
stop/pause swap, no dialog whose buttons did not match.

| id | Before | After | Why |
|---|---|---|---|
| `r5d4a0d762b` | Übernehmen | Diesen Wert verwenden | Button under a worked-out drip total. "Übernehmen" is also this screen's word for taking over the case. |
| `r477d9bca94` | Kam nach | Weiter nach | "kam nach" can read as "came later". |
| `r3a5ba7eea9` | Ich habe die Identität dieser Person geprüft | Ich habe mich vergewissert, wer diese Person ist | "geprüft" (checked) is weaker than "confirmed". |
| `rfb128b534a` | Ich habe die Identität … geprüft: … | Ich habe mich vergewissert, wer diese Person ist: … | Same. |

### New words of this round

Not in the glossary; used the same way in every row.

| English | German |
|---|---|
| theatre list / room / room team | OP-Plan / Saal / Saalteam |
| planner, planners | planende Person, Planende |
| drip / rate / total (of a drip) | Infusion / Laufrate / Gesamtmenge |
| short case (anesthesia outside an operation) | Kurzer Fall |
| standby (case) | Auf Abruf |
| put on / take off (a case) | eintragen / austragen |
| cancel a case | absagen (as a visit; not "Stornieren") |
| clearing plan | Freigabeplan |
| Suggest a plan / Order this day | Plan vorschlagen / Tag ordnen |
| two-factor sign-in / reset | Zwei-Faktor-Anmeldung / Zurücksetzung |
| backup codes / recovery code / temporary code | Sicherungscodes / Wiederherstellungscode / Temporärer Code |
| local staff / visiting providers | lokales Personal / Angereiste Behandelnde |
| batch (MedGemma) / dry run | Sammellauf / Probelauf |
| redeploy | erneutes Deployment (Coolify's button "Redeploy" stays English) |

### Rows I am least sure of

| id | English | Draft | Why unsure |
|---|---|---|---|
| `rb0f3017b32` | Airway expected to be difficult | Schwieriger Atemweg erwartet | Safety. Anesthesia staff may say "Erwarteter schwieriger Atemweg". |
| `r91cefb4bac` | Rate | Laufrate | Drip rate. "Infusionsrate" is the other candidate. |
| `r918b4396f1` | Short case | Kurzer Fall | My own word; a German team may have a better one. |
| `ra3e68623ed` | Standby (done if time allows) | Auf Abruf (wird gemacht, wenn die Zeit reicht) | "Standby" is also used as a loanword. The short badge "SB" became "Abruf" (`r6bfe7f022d`). |
| `r05f23cb73b` | Order this day | Tag ordnen | Sorts the day's cases. Quoted the same way in 2 help texts. |
| `rb0e66553b6` | Recovery code | Wiederherstellungscode | Not the glossary's "Recovery" (recovery room). |
| `r54805fd8ca` | Where did the patient go? | Wohin kam die Patientin/der Patient? | Handover after anesthesia. Stiff, but does not add "transferred". |
| `rd27993052b` | Batch | Sammellauf | My own word. |

### Rows that need a code change

| id | English | Problem |
|---|---|---|
| `r363047740c` | Your default is in {TIME_SETTINGS_PLACE}. | The value is the English "Settings, Time display". |
| `r7b72cc3243` | … accept you as the new {leadRole}. | The value is the English "lead surgeon" or "lead clinician". Draft: "… als neue Leitung ({leadRole}) …". |
| `ra45ba27622` and the row after it | Cases {rangeWord}. | The value is English ("on 4 Mar", "this week"). |
| `ra06430c697` | Request {done}. | The value is the English "approved" or "denied". Draft: "Anfrage: {done}." |
| `r70f9e8eb27` and two rows next to it | Create New {one} | `{one}` is the organization's word for a mission, in English; its gender would change the German. Draft: "Neu erstellen: {one}". |
| `ra3cee4d138` | Search patients ({mode} preview) | `{mode}` is the English "light" or "dark". |
| `rae9bab1179`, `r0e27b0535e` | Room teams: … By load: … / Spread … Fill … | The option labels are not marked, so the drafts quote them in English. |
| `rb1a452e02b`, `r148ea0293d`, `r8612347efb` | … Appearance … / (Analytics) | Section titles not in the review file; quoted in English. "Server Setup" is in it now, so those rows say „Server-Einrichtung“. |

### Rows that may not fit

By length alone, 220 rows of this round have a short English text and a German draft more
than a third longer. Mostly "Patientin/Patient", "… wird geladen" and "Zwei-Faktor-…". On
buttons: `ra186082a5b` Up = Nach oben, `rab67dda52b` Down = Nach unten, `r5d4a0d762b` Use
this = Diesen Wert verwenden, `r7ca14d3619` Clock = Uhrzeitformat, `r44ada5cb1e` Recipient =
Empfängerin/Empfänger, `r0b75777733` Retry upload = Hochladen erneut versuchen.

### Existing drafts I would change (not changed)

| id | English | Draft | Why |
|---|---|---|---|
| `r305ac45ed5` | Switching... | Wird gewechselt... | `r1ff94d19a7` "Switching…" says "Wird umgeschaltet…"; one wording would be better. |
| `r84ee5dd2b6` | Previous | Zurück | In the image gallery this is the previous picture; "Vorheriges" is clearer. Small. |
| `r957c0545d1` | Password Reset | Passwort zurücksetzen | A section label; the phone now titles it "Password & 2FA Reset" (`Passwort- und 2FA-Zurücksetzung`). |

### English texts that are unclear or inconsistent

- "licence" and "license" both appear in new rows (`Open licence: {specialty}`, `Licence`).
- "Try again." (a sentence, drafted "Versuchen Sie es erneut.") next to "Try again" (a
  button, "Erneut versuchen").
- The tool's example values for some placeholders are wrong (`{draftStart}` e.g. "Amina
  Yusuf" is a clock time); the drafts follow the code, not the example.

### What was not done

- No second look on the 998 clinical and admin rows; only the automatic checks and a read of
  the rows whose English has a glossary term the German lacks (1 row changed).
- The 663 `it` rows without a safety mark stay English.

## Anesthesia rows (2027-01)

Written by the drafting worker on 2027-01-01, branch `lang/drafts-anes-words`: the rows the
anesthesia thread's new screens left `new` (requests for anesthesia, paper pages, the phone's
assessment). **Machine drafts, status `machine`; no native speaker has read them.**

### What was drafted

| Audience | Rows drafted |
|---|---|
| patient | 0 |
| clinical | 115 |
| admin | 1 |
| all | 116 (of them safety: 114) |

- German: one batch of 116 rows through the tool's import, then one second-look batch. The tool
  refused no row; `check` passed after each. No row drafted before this round changed (a script
  compares every row with main 5da2c8ae).
- Worded as the drafted anesthesia rows are. New words this round:
  Request Anfrage (as the existing "Anfrage zurückziehen"; not Anforderung, too close to the
  glossary's Anordnung for Order); Ask for anesthesia „Anästhesie anfragen“; take übernehmen; give
  to übergeben an; give back zurückgeben; withdraw zurückziehen; close as done „Als erledigt
  schließen“; notice Benachrichtigung; told informiert; passed up weitergegeben; head of anesthesia
  Anästhesieleitung; planners Planende; Theatre list OP-Plan; paper pages Papierseiten.

### The second look

I read the German of all 116 rows alone (all are safety rows), wrote down what each says in
English, and compared by script. **0 rows changed in meaning.** No lost negation, no
swapped before/after or now/later was found; the same reader wrote and re-read the texts.

| Id | Before | After | Why |
|---|---|---|---|
| `r56d5465320` | Keine Anfrage ist offen. | Es ist keine Anfrage offen. | Word order only: German says „Es ist keine Anfrage offen.“ |

### Rows I am least sure of

| Id | English | Draft | Why |
|---|---|---|---|
| `ra4c27c49f1` | Assessment before anesthesia | Einschätzung vor der Anästhesie | Glossary has Assessment (anesthesia) = Präoperative Einschätzung; the drafted anesthesia rows all say Einschätzung. Kept the house word with „vor der Anästhesie“ |
| `r941e73796c` | Still not taken after 10 minutes: it was passed up once, to the missio… | Nach 10 Minuten noch nicht übernommen: Sie wurde einmal weitergegeben,… | "passed up" (escalated) drafted as weitergegeben; „eskaliert“ is the other choice |
| `ra7a6cd1eff` | I'll take it | Übernehmen | "I'll take it" as the infinitive Übernehmen (buttons are infinitives) |
| `r6b7f64d58b` | Line placement | Anlage eines Gefäßzugangs | Line placement drafted as a vascular access; a reviewer may prefer „Katheteranlage“ |
| `rc284ea5b1b` | {age} ago | {age} her | "{age} ago" as „{age} her“, not „vor {age}“ (see below) |
| `r476b0c4837` | Who can take one: a clinician who is this mission's head of anesthesia… | Wer eine Anfrage übernehmen kann: eine behandelnde Person, die die Anä… | The clinician rule holds for all three ways, as the server's rule does |

### Needs a code change

| Id | English | Draft | Why |
|---|---|---|---|
| `rc284ea5b1b` | {age} ago | {age} her | "{age} ago" wraps "# days", which is also shown alone. „vor {age}“ would need the dative „Tagen“. Drafted „{age} her“; a separate plural for the "ago" line would allow „vor 2 Tagen“ |

### May not fit

| Id | English | Draft |
|---|---|---|
| `ra7f147c893` | Close as done | Als erledigt schließen |
| `re949761065` | Epidural or pain procedure | Epiduralanästhesie oder schmerztherapeutischer Eingriff |
| `rf603c61d5c` | Give this request to | Diese Anfrage übergeben an |
| `r6b7f64d58b` | Line placement | Anlage eines Gefäßzugangs |

### Glossary

- Done (button) = Fertig: "Close as done" and its three lines use „erledigt“ (a state, not a button).
- In person (label: visit) = Vor Ort is a visit type; "tell them in person" uses „persönlich“
  (as the two-factor rows do).
- Assessment (label: anesthesia) = Präoperative Einschätzung, while the drafted anesthesia rows say
  Einschätzung: one of the two should change.

### Drafts from before this round that look wrong (not changed)

| Id | English | Draft today | Why |
|---|---|---|---|
| `re31e727f70` | The case is in the draft for {day}. Publish it from the Theatre list. | Der Fall ist im Entwurf für {day}. Veröffentlichen Sie ihn über die OP… | „OP-Liste“ where every other row says „OP-Plan“ |

### English texts that are unclear

- "passed up" (escalated) is an idiom a reader may not know.
- "Give it", "Give it to" and "Give this request to" are three rows for one dialog.

## Anesthesia settings rows (2027-01)

Written by the drafting worker on 2027-01-01, branch `lang/drafts-anes-settings`: the rows the
phone's new Anesthesia settings page (`apps/mobile/src/utils/anesthesia/settingsWords.ts`) left
`new`. **Machine drafts, status `machine`; no native speaker has read them.**

- 27 rows, all audience clinical and safety yes, in one batch through the tool's import.
- The tool refused no row; `check` passed after each import. No row drafted before this round
  changed (a script compares every row with main 516d91660).
- Worded as the drafted anesthesia rows are:
  Theatre list OP-Plan, drip Infusion, round Messrunde, recovery Aufwachraum, worked out berechnet,
  total Gesamtmenge, places Orte, limit table Höchstdosis-Tabelle, Admin-Dashboard, Medikamentenliste,
  Fallvorlagen (as the drafted rows say). New this round: level Qualifikationsstufe, history (of
  changes) Verlauf, drugs sheet Medikamentenblatt, built-in defaults eingebaute Standardwerte.

### The second look

I read the German of all 27 rows alone, wrote down what each says in English, and compared by
script. **0 rows changed in meaning.** No lost negation, no swapped before/after or on/off
was found; the same reader wrote and re-read the texts.

### Rows I am least sure of

| Id | English | Draft | Why |
|---|---|---|---|
| `rc71c98d5af` | A level is what is stated on the account. It is a label: nobody is ask… | Die Qualifikationsstufe ist das, was im Konto angegeben ist. Sie ist n… | Level ("Nurse anesthetist, in training") drafted as Qualifikationsstufe; „Ausbildungsstand“ is the other choice. The line "Level: …" is not marked yet and should take the same word |
| `r5b55461d24` | Case templates are edited on the web, where there is room for them. Th… | Fallvorlagen werden im Web bearbeitet, wo Platz dafür ist. Ihr Verlauf… | History here is the list's change history: Verlauf, not the glossary's Anamnese (same in the drug list row) |
| `r68cde69b93` | Drip totals: show a worked-out figure | Gesamtmenge der Infusion: berechneten Wert anzeigen | Card title, singular „Gesamtmenge der Infusion“ for "Drip totals" |
| `r475abf9e9b` | The drugs sheet of a mission is not built yet. It will be reached from… | Das Medikamentenblatt eines Einsatzes gibt es noch nicht. Es wird von … | "Drugs sheet" (a page not built yet) drafted as Medikamentenblatt |

### Glossary

- History (label) is a medical history in the glossary. The two "Its history is on the web too"
  rows mean the change history of a list; they use another word. A glossary row "History (noun:
  changes)" would settle it.

### Needs a code change, may not fit

- None found. Titles on this page are full-width sentences that wrap.
- Not marked yet, so still English on the page: "Level: …", the built-in minutes' draft note,
  "Last changed by …" and the member's read-only sentence (see the comment in settingsWords.ts).
  When they are marked, they should reuse the words above.

## Anesthesia rows, second build (2027-01)

Written by the drafting worker on 2027-01-02, branch `lang/drafts-anes-tonight`: the rows tonight's
anesthesia work left `new` outside audience `it`. **Machine drafts, status `machine`; no native
speaker has read them.**

- 52 rows, all audience clinical, 50 of them safety rows, in one batch through the tool's
  import, then one second-look batch of 2 rows. Files:
  `apps/mobile/src/components/patient-chart/anesthesia/SummaryView.tsx` 4,
  `apps/mobile/src/components/start-here/startHereContent.ts` 6,
  `apps/mobile/src/utils/anesthesia/assessment.ts` 3,
  `apps/mobile/src/utils/anesthesia/settingsWords.ts` 1,
  `apps/mobile/src/utils/anesthesia/shortCase.ts` 18,
  `apps/web/components/anesthesia-drugs/MissionDrugsButton.tsx` 2,
  `apps/web/components/anesthesia-drugs/MissionDrugsView.tsx` 13,
  `packages/shared/src/anesthesia/caseMission.ts` 5.
- The tool refused no row; `check` passed after each import. No row drafted before this round
  changed (a script compares every row with main a0752c3e5).
- Worded as the drafted anesthesia rows are:
  Theatre list OP-Plan, drip Infusion, drip totals Gesamtmenge(n) der Infusion(en), recovery
  Aufwachraum, round Messrunde, mission Einsatz, record Protokoll, chart (verb) protokollieren,
  limit check Höchstdosis-Prüfung, struck gestrichen, Short case Kurzer Fall, the After tab Tab
  „Nachher“, Done „Fertig“ (as the drafted rows say). New this round: wheels Auswahlräder, store
  room Lagerbestand, requests for unavailable medicines Anforderungen (the medication rows' word;
  a request for a person stays Anfrage).
- The four short case kinds that already had a draft elsewhere (Airway help, Line placement,
  Epidural or pain procedure, Sedation outside the operating room) and Other reuse that draft
  letter for letter.

### The second look

I read the German of all 52 rows alone, wrote down what each says in English, and compared by
script. **2 rows changed.** No lost negation, no swapped before/after, no changed limit was
found; the same reader wrote and re-read the texts.

| Id | Before | After | Why |
|---|---|---|---|
| `r01adcc2852` | …Der Tab „Nachher“ in der Telefon-App rechnet damit… | Wie oft in diesem Einsatz Messrunden im Aufwachraum protokol… | „rechnet damit“ reads "expects it"; the tab counts by it |
| `ra2b7dfd39c` | Wählen Sie aus, wofür der kurze Fall ist. | Wählen Sie aus, wofür der kurze Fall dient. | grammar: „dient“ |

### Rows I am least sure of

| Id | English | Draft | Why |
|---|---|---|---|
| `r58088713b9` | Asked for | Angefordert | Medicine requests are Anforderungen (as "Request for Unavailable Medications" is drafted), not the Anfrage of anesthesia requests; same in the count and the empty line |
| `rff024f5808` | Where: {where} | Ort: {where} | The short case's place as „Ort: {where}“; the drafted label "Where" of the same form says „Wohin“ (see below) |
| `r3b00385c34` | Nothing is kept until you turn the wheels and tap Done. | Es wird nichts gespeichert, bis Sie die Auswahlräder drehen und auf „F… | The phone's date and time wheels: Auswahlräder |
| `r5d9252a60e` | In an open case: Drip instead is at the top of the dose form. After th… | In einem geöffneten Fall: „Stattdessen Infusion…“ steht oben im Dosisf… | "In an open case" as „In einem geöffneten Fall“, not the glossary's „Laufend“ (status: visit) |
| `r0957e0557e` | Finish | Beenden | Finish (charts the end time, does not sign) as „Beenden“, not „Abschließen“ |
| `r0d0caacaa0` | Drip totals | Gesamtmengen der Infusionen | Card title „Gesamtmengen der Infusionen“; the settings row says „Gesamtmenge der Infusion“ |

### Glossary, code, older drafts

- Glossary words met in another meaning, kept out on purpose: Open (status: visit) in "an open
  case"; Emergency (priority) in "the emergency room"; Chart (noun) in "Chart a short case"
  (the verb); Signed (status) in "until it is signed" (the verb).
- Needs a code change: none found. May not fit: none (the buttons are two or three words).
- The English note of "Drugs for {name}" gives a person's name as the example; the code passes
  the mission's name.
- An older draft I would change:
  `Where` (short case, shortCase.ts, id `radd28f97e7`) is drafted „Wohin“ (where to). On the short
  case form it is the place where the work is done: „Ort“ would fit. Not changed (an older draft).
