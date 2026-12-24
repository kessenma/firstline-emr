# Open questions

Every question has a default. Work runs on the defaults until the owner answers.
The same questions, in the same order, are on the questions board `languages`.

**Answered on 2026-12-24** (all 23, board `languages`): see Answers at the end. The table
below is the state before the answers.

| # | Question | Default in force | Touches |
|---|---|---|---|
| Q1 | May the invisible groundwork go to main, or does everything stay on the branch? | Everything stays on the branch | D3, D18, D20 |
| Q2 | One way to write numbers in every language? | 1.5 with Western digits everywhere | D8 |
| Q3 | Machine-written German for patients: off until someone switches it on? | Off for patients until switched on; staff see a draft label | D7 |
| Q4 | Have native speakers read the seven patient languages in use today? | Left as they are | D7, F2 |
| Q5 | How does a native speaker sign off a translation? | Spreadsheet file, initials and date, patient and safety texts first | D5 |
| Q6 | Do the admin pages only IT reads stay English? | Server and IT pages stay English | phases/later.md Phase 4 |
| Q7 | Who chooses the language? | Each person picks; device language on first start | D11 |
| Q8 | Arabic on the phone needs the app closed and reopened once. OK? | A notice to close and reopen | D9, F16 |
| Q9 | Error messages that come from the server | Code plus English; the app translates | D12 |
| Q10 | Tone, and how the app avoids guessing gender | Sie, Modern Standard Arabic, neutral forms | D14 |
| Q11 | Ship an Arabic font with the web app? | Ship one open-licence Arabic font on the web | D16, F22 |
| Q12 | Dates and times | Month as a word in Arabic and German; English unchanged | D8 |
| Q13 | Built-in content and things people typed | Typed text never; built-in lists yes; manual stays English | D13, F26 |
| Q14 | Chat message translation: leave it at Arabic and English? | Left as it is | F21 |
| Q15 | Marketing site and legal texts | English, plus a German draft of patient privacy texts | D15 |

## Shapes the groundwork (before Phase 0)

### Q1. May the invisible groundwork go to main, or does everything stay on the branch?

You said the translations stay on their own branch. The plan keeps **everything** there.

The cost: `main` changes many times a day and the branch must take those changes in every day. The plan keeps that cheap by not editing the screen files at all (a build step marks the text).

If the groundwork alone were on `main` (English only, a switch that is off, nothing visible), new screens would be ready for translation from the start and the branch would hold only the translations.

Choices (the first is the default):

1. Everything stays on the branch; main is merged into it daily (current default)
2. The groundwork may go to main, switched off; translations and the language picker stay on the branch
3. Decide after the first screens work in three languages

### Q2. One way to write numbers in every language?

German writes 1,5. Arabic has its own digits (١٫٥). A dose read wrong is dangerous.

The plan: every dose, lab value and vital sign shows as **1.5** with Western digits, in all three languages. Typing 1,5 or ١٫٥ is accepted and shown back as 1.5. Typing 1.500 is refused, because it could mean 1.5 or 1500.

Units, drug names and codes are never translated.

Choices (the first is the default):

1. Yes: 1.5 with Western digits everywhere; typing 1,5 is accepted and shown as 1.5 (current default)
2. German screens show 1,5 as German paper does; English and Arabic show 1.5
3. Each person picks a number format in their settings

### Q3. Machine-written German for patients: off until someone switches it on?

Arabic and German start as machine drafts. Staff see "draft, not yet reviewed" next to the language in the picker.

For patients, German is not offered until an admin switches it on. Patient pages in a draft language carry one line saying a machine translated the text.

The draft label goes away when a native speaker has read the patient texts and the safety texts (doses, orders, allergies, anesthesia, consent).

Choices (the first is the default):

1. Off for patients until an admin switches it on; staff may pick it with the draft label (current default)
2. Off for everyone until a native speaker has read the patient and safety texts
3. On for everyone from the start, with the draft label

## Patient texts and review (Phase 1)

### Q4. Have native speakers read the seven patient languages in use today?

Patients already get Arabic, Farsi, Pashto, Turkish, Urdu, Spanish and French (intake form, prescriptions, video-call page, bot replies).

The plan leaves these exactly as they are and does not put them behind the new draft switch. If nobody has read some of them, they are in the same state as the new German.

Choices (the first is the default):

1. Leave them as they are (current default)
2. Mark the ones nobody has read as drafts too (I will say which)
3. Put all seven behind the switch until each one is read

### Q5. How does a native speaker sign off a translation?

Each language gets one spreadsheet file (opens in Excel, Numbers or Google Sheets): the English, the translation, where it appears, a note, a status.

The reviewer corrects the text, sets the status to "reviewed" and adds initials and a date. Patient texts and safety texts come first, as a smaller file.

The repository is public, so the initials would be public.

Choices (the first is the default):

1. One spreadsheet file per language; initials and date per row; patient and safety texts first (current default)
2. Same, but no initials in the public repository: who reviewed what is kept privately
3. A page in the admin dashboard where reviewers edit and approve (more to build)

## Later phases

### Q6. Do the admin pages only IT reads stay English?

The admin dashboard is the largest area (about 2,800 texts on the web alone). Part of it is read only by whoever runs the server: server settings, sync, backups, data exchange, deploy.

Leaving those in English saves translation and review work for texts few people read.

Choices (the first is the default):

1. Yes: server and IT pages stay English; what admins use day to day is translated (current default)
2. Translate everything
3. The whole admin dashboard stays English for now

### Q7. Who chooses the language?

Staff: each person picks. On first start the app takes the phone's or browser's language when it is English, Arabic or German.

At first the choice is kept on that device. Later it follows the account (one small database change) and an organization can set a default for new staff.

Patients keep their own language, as today.

Choices (the first is the default):

1. Each person; device language on first start; follows the account later; an organization default (current default)
2. The organization sets one language for all its staff
3. Always the device's language; no picker in the app

### Q8. Arabic on the phone needs the app closed and reopened once. OK?

The phone app decides left-to-right or right-to-left when it starts. Switching to or from Arabic changes the words at once and the layout after the app is closed and reopened. The app would show a notice.

Switching between English and German needs nothing. This is read from the documentation and not yet tried on a device.

Choices (the first is the default):

1. Show a notice: close and reopen the app (current default)
2. The app restarts itself (an extra native library and a store build)
3. The phone follows the system language only; no in-app switch on the phone

### Q9. Error messages that come from the server

Many error texts are written by the server in English and shown as they are ("Patient not found").

The plan: the server keeps sending the English and adds a short code; the app shows its own translated text for that code. Older app versions keep working.

The other way, the server translating by itself, changes every answer at once.

Choices (the first is the default):

1. The server sends a code plus the English; the app translates (current default)
2. The server answers in the person's language
3. Leave server error texts in English for now

### Q10. Tone, and how the app avoids guessing gender

German: formal "Sie" for patients and staff. Arabic: Modern Standard Arabic, kept simple for patients.

The app never guesses a person's gender. Where German or Arabic forces a form, a glossary fixes one neutral wording per term.

The glossary (about 250 clinical terms in three languages) is written before the bulk translation, so one term has one translation.

Choices (the first is the default):

1. Sie; Modern Standard Arabic; neutral forms from a glossary (current default)
2. German "du" among staff, "Sie" for patients
3. Ask each person for a form of address in their profile

### Q11. Ship an Arabic font with the web app?

The fonts shipped with the web app have Latin letters only. Arabic falls back to whatever the computer has, so it looks different on each machine and in print.

The plan ships one open-licence Arabic font, loaded only for Arabic. The phone uses its system fonts.

Choices (the first is the default):

1. Ship one open-licence Arabic font for web and print; the phone uses system fonts (current default)
2. System fonts everywhere
3. I will pick the font

### Q12. Dates and times

3/4/2026 is March 4 to an American and April 3 to a German.

The plan: Arabic and German show the month as a word (4 Mar 2026 style), in the Gregorian calendar, with 24-hour times. English stays exactly as it is today, so nothing changes for current users.

Choices (the first is the default):

1. Arabic and German: month as a word, 24-hour; English unchanged (current default)
2. All three: month as a word (English screens change too)
3. German as 04.03.2026; Arabic as numbers too

### Q13. Built-in content and things people typed

Never translated: notes, names, messages, anything a person typed, and code lists (diagnosis codes, drug names).

Translated: built-in lists while nobody has edited them (default specialties, default bot prompts).

The emergency manual bundled in the phone app is a large English reference text. The plan leaves it in English.

Choices (the first is the default):

1. Typed text never; built-in lists while unedited; the emergency manual stays English (current default)
2. Also translate the emergency manual (large, safety-critical, needs its own review)
3. Built-in lists stay English too

### Q14. Chat message translation: leave it at Arabic and English?

The existing service translates chat messages between Arabic and English. It is a separate thing from translating the app's screens.

A German-speaking clinician would read the English translation of a patient's Arabic message.

Choices (the first is the default):

1. Leave it as it is (current default)
2. Add German to it later, as its own project

### Q15. Marketing site and legal texts

The plan: the marketing site and the staff agreements stay English. The patient privacy texts get a German draft, marked "translation not checked", as the other patient languages have.

A legal text translated by machine may not mean the same thing.

Choices (the first is the default):

1. Marketing site and staff agreements stay English; patient privacy texts get a German draft marked not checked (current default)
2. No German legal text until a lawyer or native speaker has written it
3. Translate the marketing site too

## Answers

Kyle answered all 23 questions on the board `languages` on 2026-12-24. The last answer per
question counts; notes are quoted as written. "Changed" means the answer is not the plan's
default. Q16-Q23 were added to the board while building; their text is on the board.

| # | Question | Answer | Default | What it changes |
|---|---|---|---|---|
| Q1 | May the invisible groundwork go to main, or does everything stay on the branch? | The groundwork may go to main, switched off; translations and the language picker stay on the branch | changed | Groundwork may go to main, switched off. Plan only for now: `phases/groundwork-to-main.md`. |
| Q2 | One way to write numbers in every language? | Each person picks a number format in their settings | changed | Number format is a personal setting, like units (D8, D21). |
| Q3 | Machine-written German for patients: off until someone switches it on? | On for everyone from the start, with the draft label | changed | German and the Arabic staff screens are on for everyone from the start, with the draft label (D7). |
| Q4 | Have native speakers read the seven patient languages in use today? | Put all seven behind the switch until each one is read | changed | Farsi, Pashto, Turkish, Urdu, Spanish and French become draft languages with a machine-translation line; each has an admin switch, on by default (D7, D23). |
| Q5 | How does a native speaker sign off a translation? | One spreadsheet file per language; initials and date per row; patient and safety texts first (current default) | kept | Kept. |
| Q6 | Do the admin pages only IT reads stay English? | Yes: server and IT pages stay English; what admins use day to day is translated (current default) | kept | Kept. |
| Q7 | Who chooses the language? | Each person; device language on first start; follows the account later; an organization default (current default) | kept | Kept. |
| Q8 | Arabic on the phone needs the app closed and reopened once. OK? | The app restarts itself (an extra native library and a store build) | changed | The phone restarts itself after a change of direction. Needs a native library and a store build: queued as a later package (`phases/groundwork-to-main.md` → Queued). |
| Q9 | Error messages that come from the server | The server sends a code plus the English; the app translates (current default) | kept | Kept. |
| Q10 | Tone, and how the app avoids guessing gender | Sie; Modern Standard Arabic; neutral forms from a glossary (current default) | kept | Kept. |
| Q11 | Ship an Arabic font with the web app? | Ship one open-licence Arabic font for web and print; the phone uses system fonts (current default) | kept | Kept. |
| Q12 | Dates and times | All three: month as a word (English screens change too) | changed | Date format is a personal setting; month by name is the default in every language, English too; patient pages always use the month by name (D8, D21). |
| Q13 | Built-in content and things people typed | Typed text never; built-in lists while unedited; the emergency manual stays English (current default) | kept | Kept. |
| Q14 | Chat message translation: leave it at Arabic and English? | Add German to it later, as its own project | changed | English <-> German chat translation becomes its own project, queued (F21). |
| Q15 | Marketing site and legal texts | Marketing site and staff agreements stay English; patient privacy texts get a German draft marked not checked (current default) | kept | Kept. |
| Q16 | Live today: the Arabic privacy notice leaves things out | Put a machine-written corrected notice on a branch for the reviewer to start from | changed | A machine-written corrected Arabic privacy notice on a branch for the reviewer: queued as a later small package. |
| Q17 | May a draft language collect consent? | Yes, with a line saying the text is a machine translation (current default: no line yet) | changed | Consent may be collected in a draft language, with the machine-translation line next to the consent text; the stored consent says it was given on a draft text (D7). |
| Q18 | German privacy notice | Keep the translation, marked "not checked" | changed | The German privacy notice stays as a translation marked "not checked" (D15). |
| Q19 | An emergency line for patients? | Leave it out: the app is not for emergencies (current default) | kept | Kept. |
| Q20 | German word for the patient's doctor | Keep both as they are (current default) | kept | Kept: both German words stay as they are (the last answer; the first was "Ihre Ärztin oder Ihr Arzt"). |
| Q21 | Arabic month names | Other: Oh yikes can make this a toggle in the admin dashboard i think. | changed | The Arabic month-name set is an organization-wide admin switch: Egypt/Gulf (default), Levant/Iraq, or both (D22). |
| Q22 | When do phone builds get the languages? | Every build from the languages branch | changed | Phone builds from the languages branch carry the languages (D24). |
| Q23 | First start on a phone set to Arabic | Fine: English first, then the phone's language (current default) | kept | Kept. |

Kyle's notes, verbatim:

- Q2: "Yeah .. i want this to be as multi cultural as possible and work in a similar fashion to how the Fahrenheit + Celsius and metric + empirical translations. I just want to setup some tests to make sure this works and doesn’t break"
- Q4: "The only one that has been read is Arabic. The others are machine generated. I’m ok with getting some warnings for these languages, but it’s hard to find native speakers"
- Q12: "Ya I know it’s so messy to handle multi national dates like this. But … I would like to add a setting in the user profile to let them decide the date format. The default can be with month by name and then if they go in the settings it can be updated. For patient forms can just keep the month as name"
- Q14: "Yeah… I do very much want the English <—-> German translation option. I know there are probably other libraries for that though."
- Q18: "That’s all fine. When / if this would be used in a more official setting in Germany I’m sure lawyers would look this over."
- Q21 (as "Other"): "Oh yikes can make this a toggle in the admin dashboard i think."
- Q13 of the sync board (2026-12-23): "We can change the rule about having native readers
  read every translation. I don't have those sort of resources right now."

From that note, the review rule is now: **a named person confirms a translation; a native
reader is preferred** (README D5, D7).

Answer history where Kyle changed his mind on the board: Q20 "Ihre Ärztin oder Ihr Arzt"
first, then "Keep both as they are". The other repeated entries repeat the same choice.

## Blocked edits

- The worker guide of this folder is `workers.md`. The plan worker could not create a file with
  the usual name; the lead may rename it and its references.
