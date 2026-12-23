# German first draft: notes for the reviewer

Written on 2026-12-23 by the worker that drafted `packages/shared/src/i18n/review/de.csv`.

**Every German text here is a machine draft. No native speaker has read any of it.** Every
drafted row has status `machine`; none is `reviewed`. I do not know how the texts look on a
screen: nothing was built or opened.

## What was drafted

| Audience | Rows | Drafted | Left in English |
|---|---|---|---|
| patient | 240 | 240 | 0 |
| clinical | 2,610 | 2,610 | 0 |
| admin | 1,138 | 1,138 | 0 |
| it | 729 | 50 | 679 |
| all | 4,717 | 4,038 | 679 |

- The 1,153 rows with `safety` = yes are all drafted. That includes the 50 `it` rows.
- The other 679 `it` rows stay English on purpose (plan D7).
- 111 drafted rows are the same as the English: codes, names, units, short month names,
  words German shares with English (`Status`, `Name`, `Server`, `Plan`), and the rows under
  "Kept in English on purpose".
- Order of work: patient and safety rows, then clinical, then admin.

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
| `rdbaf2fbbe3` | Partially Filled | Teilweise abgegeben | Same word family; also `r47f4c43187`, `r436f00e9f0`, `r7b1c708ab1`. |
| `r9b26af4d03` | Over the limit in your table | Über der Höchstdosis in Ihrer Tabelle | "limit" is "Höchstdosis" in every local anesthetic row. A reviewer who knows anesthesia should confirm. |
| `r4739519e8d` | Ready for anesthesia? | Narkosefähig? | G, marked unsure there. |
| `re09bdddb15` | … marked as entered in error … | … als irrtümlich eingetragen markiert … | A fixed term in records; German hospitals may have another. Also `rdc6d4b9f5c`. |
| `r269138abb4` | Strike | Streichen | Striking an entry in the anesthesia record. "Durchgestrichen" is used for the state. |
| `r6758157054` | Send as a late entry | Als Nachtrag senden | "late entry" = "Nachtrag", "late note" = "Nachträgliche Notiz" (`rf5f6d4e2c4`). |
| `r2c32c0dd01` | Read it back | Zur Kontrolle vorlesen | Read-back of a dose before giving it. Longer than the English. |
| `r300b55fbb9` | Controlled drug | Betäubungsmittel | The German legal word. It may be narrower or wider than "controlled" where the team works. Log: "Betäubungsmittel-Nachweis" (`ref3ebf0dc8`). |
| `re9157889c4` | Fasting | Nüchternheit | Label in the pre-op assessment. |
| `ra1f541ab2d` | On problem list (resolved) | Auf der Problemliste (abgeklungen) | G, marked unsure. "abgeklungen" fits an infection, less so a healed fracture. |
| `rae4a35df7a` | Ask your doctor to send a new code. | Bitten Sie Ihre behandelnde Person, … | G says Doctor for any clinician = Clinician. Patients may find "Ihre behandelnde Person" odd. 7 patient rows. |
| `rc74bf68054` | Privacy notice for patients (long) | Datenschutzhinweis … | Legal text. Needs a legal read, not only a language read. Same for the patient agreement rows. |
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
| Clinician (to a patient) | Behandelnde Person | "Ihre behandelnde Person" is correct but stiff in patient texts. "Ihr Behandlungsteam" or "Ihre Ärztin/Ihr Arzt" may read better. |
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
| `r4afd`… see below | "next", "redo", "stop", "save draft" | The dictation listens for the English words. Kept English (8 rows in the voice dictation sheet). | German trigger words in the recognizer. |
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

I could not look at a screen. By length alone: 580 rows have a short English text (up to
22 characters and 3 words) and a German draft more than a third longer. 381 are clinical,
177 admin, 21 patient, 1 it. Most come from three choices the glossary or the rules make:
"Patientin/Patient" pairs, "Benutzerkonto", and "… wird geladen" / "… fehlgeschlagen".
The longest on what look like buttons, tabs or headers:

| id | English | Draft |
|---|---|---|
| `r4e31a5553f` | Verify the patient | Identität der Patientin/des Patienten bestätigen |
| `rd6011b9400` | Patient Follow-Ups | Nachsorge-Nachrichten an Patientinnen und Patienten |
| `rf1b86f15c4` | Patient's Full Name | Vollständiger Name der Patientin/des Patienten |
| `r966481234e` | Patient join link | Beitrittslink für die Patientin/den Patienten |
| `r778dbd0cac` | Mark triage cleared | Als von der Triage freigegeben markieren |
| `ra840cd23b9` | Telegram Patients Only | Nur Telegram-Patientinnen und -Patienten |
| `rb9e4b2f1e1` | Pharmacist RX View | Rezeptansicht für Apothekerin/Apotheker |
| `r2e45f1404d` | Staff Call Logs | Protokolle der Anrufe unter dem Personal |
| `rec2e1e83d6` | Unmute microphone | Stummschaltung des Mikrofons aufheben |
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
| `rd3ea…` push device rows | "All Environments" and "All environments", "All Platforms" and "All platforms" | Same text in two cases (the tool counts 245 such groups). |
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

Later checks over the whole draft (not part of the second look) changed 22 more rows: one
word for "round", the glossary's "Absenden" for submit, three clinical rows aligned with
their neighbours, numbers kept as written, and admin section titles quoted in English.

## What was not done

- No native speaker has read anything.
- The clinical and admin rows had no second look, only automatic checks: placeholders, line
  breaks, end punctuation, informal address, decimal commas, glossary words.
- The 679 `it` rows without a safety mark are not drafted.
- Nothing was looked at on a screen, so length and line breaks are unchecked.
