# Month names in the date field: an admin default per form, and a switch for the patient

## Goal

Kyle's answer on the open-prs board, PR-Q20: "an admin setting per form plus a patient switch".
Each form that uses the shared date field gets a setting where an admin picks which month names
it shows by default (for Arabic, Egyptian and Gulf names, Levantine and Iraqi names, Algerian and
Tunisian names or Moroccan names; for Farsi, Iranian names or Afghan Dari names; or numbers only).
The two Maghreb sets follow Kyle's answer PR-Q24 ("add North African Arabic month names"). On the form, the person filling it can switch
to the names they know with a small control under the boxes. The month number always stays next to
the name, and what the form stores does not change.

## Why this is needed

PR #81 made the shared date field (`apps/web/components/form/DatePickerFormField.tsx`,
`packages/shared/src/patient-utils/dateEntry.ts`) ask for day, month and year, with each month
shown as its number and name (`1 · يناير`) in the eight intake languages. The names are CLDR's
default for each language: Arabic gets the Egyptian and Gulf names (يناير, فبراير…), Farsi the
Iranian names (ژانویه, فوریه…). People from Syria, Lebanon, Jordan, Palestine and Iraq say
كانون الثاني, شباط…; people from Algeria and Tunisia say جانفي, فيفري…; in Morocco the year starts
like the default (يناير, فبراير) but goes on with ماي, يوليوز, غشت, شتنبر…; Afghan Dari speakers, who choose "Farsi" on the intake form, say جنوری,
فبروری…. A patient who doesn't know the names shown has only the number to go by.

## Outcome we want / Non-goals

- An admin sets, per form, the month names it shows by default. Nothing set: today's behaviour.
- Anyone filling the form can switch to another set for the field's language, or to numbers only.
- Not: changing what is stored (`YYYY-MM-DD` for a date of birth, the ISO time of local midnight
  for a prescription's valid-till date), the calendar popover (English only, as before), the phone
  app (it has no such date field), or per-mission settings (the forms are the organization's).
- Not: remembering the switch for a patient. It holds while the form is open (see "Remembering
  the switch" below).

## Findings that shape the design

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Six forms use the field (seven call sites); only the intake form passes a language, all the others show English. | see "Forms" below | Arabic and Farsi choices matter on the intake form only today; English forms get names or numbers only. |
| F2 | Organization-wide admin settings live as columns on the single `organization_profile` row, read through `lib/org/profile.ts` (cached 60 s) and written through `updateOrgProfile`. Privacy Settings is the model: `/api/admin/{GET,POST}/privacy-settings`, `requireAdmin`, a validator in `@firstline/shared/org`. | `apps/web/db/schema/organization.ts`, `apps/web/lib/org/` | One new column on that row; no new table. |
| F3 | Every web page gets the public part of that row (`PublicOrgProfile`) from the root layout through `OrgProvider` / `useOrg()`, with no session. The intake form and sign-up are public pages. | `apps/web/components/org/OrgProvider.tsx`, `apps/web/app/ClientLayout.tsx` | The field reads the setting with `useOrg()`; no fetch, no new public route. |
| F4 | CLDR 48 has the Levantine/Iraqi names under `ar-SY`, `ar-LB`, `ar-JO`, `ar-IQ` and `ar-PS` (all five the same), the Algerian/Tunisian names under `ar-DZ` and `ar-TN` (the same), the Moroccan names under `ar-MA` (different from both), and the Afghan Dari names under `fa-AF`. | Node 26.12.1 (ICU 78.3, CLDR 48.0) and Bun 1.4.5 `Intl.DateTimeFormat` | The new sets are data from CLDR, held in a table like PR #81's and checked against the runtime's `Intl` in a test. |
| F5 | `organization_profile` is in the backup column map and in the demo reset's keep list; every `/api/admin` route needs a demo policy rule. | `apps/web/lib/backup/columnMaps.ts`, `apps/web/lib/demo/resetPlan.ts`, `apps/web/lib/demo/policy.ts` | The new column joins the backup map; the two routes get rules (read allowed, write blocked on a demo, like Privacy Settings). |

## Forms

| Form id | Form | File | Field language |
| --- | --- | --- | --- |
| `patient_intake` | Patient intake form (date of birth) | `apps/web/components/telegram-patient/container/intake-form/view/form-ui/PatientInfoFields.tsx` | The patient's intake language (8) |
| `new_patient` | Staff: new patient | `apps/web/components/create-patient/CreatePatientForm.tsx` | English |
| `patient_info` | Patient Info in the chart | `apps/web/components/patient-chart/patient-info/PatientInfoView.tsx` | English |
| `sign_up` | Staff sign-up (clinician and triage forms) | `apps/web/components/auth/signup/user-type-forms/DoctorSignupForm.tsx`, `TriageSignupForm.tsx` | English |
| `profile` | Staff profile | `apps/web/components/user-profile/ProfileFields.tsx` | English |
| `rx_valid_till` | Prescription valid-till date | `apps/web/components/patient-chart/Medications/rx/RXOrderView.tsx` | English |

`DatePickerFormField` takes a `form` prop with the form id. A guard test
(`apps/web/components/form/datePickerForms.guard.test.ts`) fails when a call site leaves it out or
a form id is used nowhere, so a new form using the field has to be added to the list.

## Decisions

- **D1 Storage.** One `jsonb` column, `organization_profile.month_names`, not null, default `{}`,
  added by a generated Drizzle migration. It holds only what differs from the defaults, per form:
  `{ "patient_intake": { "arabic": "ar-levant" } }`. `{}` is today's behaviour. Rejected: a new
  table (one row per form) for six forms with three small choices each.
- **D2 The setting per form** is three choices (`FormMonthNames` in
  `packages/shared/src/patient-utils/monthNames.ts`):
  - `show`: `names` (default: number and name) or `numbers` (the number only);
  - `arabic`: `ar` (default, Egyptian and Gulf), `ar-levant` (Levantine and Iraqi), `ar-dz`
    (Algerian and Tunisian) or `ar-ma` (Moroccan);
  - `farsi`: `fa` (default, Iranian) or `fa-af` (Afghan Dari).
  The admin screen shows the Arabic and Farsi choices only for forms whose field can show those
  languages (today the intake form); the stored shape is the same for every form.
- **D3 Where it is set.** A "Month names in date fields" card in Admin → Organization Profile, one
  row per form, saving on change like Privacy Settings. A form's selects sit one under the other:
  side by side they cut off the sample months, which is where the Arabic choices differ. Rejected: a new admin section, which also
  needs the shared section list and the phone's admin menu for a web-only setting.
- **D4 Routes.** `GET /api/admin/GET/month-names` and `POST /api/admin/POST/month-names`,
  admins only (`requireAdmin`, 403 for everyone else), the same as Privacy Settings. POST takes
  `{ <form id>: { show?, arabic?, farsi? } }`, changes only what is sent, refuses unknown forms and
  values with 400 and writes nothing then, and answers the whole set. On a demo, GET is allowed and
  POST blocked (a change would apply to every visitor); the card shows its controls locked.
- **D5 Reading it on the form.** `toPublicProfile` adds `monthNames` (the whole set, defaults
  filled in) to the public profile; the field reads it with `useOrg()` and its `form` prop. The
  setting is not private (it is visible on the form itself).
- **D6 The switch.** A small labelled select under the boxes ("Month names" in the field's
  language). Its choices are the sets for the field's language plus numbers only (Arabic: Egyptian
  and Gulf, Levantine and Iraqi, Algerian and Tunisian, Moroccan, numbers; Farsi: Iranian, Afghan
  Dari, numbers; every other language: its names, numbers). Each choice is written as three months
  of that set, so the choice needs no translated words of its own. The three months are the same
  for every choice of a field: the first three in a row in which every two sets differ in at least
  two (`monthSampleMonths`). That is January to March (`ژانویه / فوریه / مارس`, `1 / 2 / 3`) except
  in Arabic, where the Moroccan names begin like the default ones (يناير / فبراير / مارس) and the
  field shows May to July instead (`مايو / يونيو / يوليو`, `أيار / حزيران / تموز`,
  `ماي / جوان / جويلية`, `ماي / يونيو / يوليوز`). Numbers only is always `1 / 2 / 3`. The admin
  card writes its choices the same way, with the numbers (`5 · ماي, 6 · جوان, 7 · جويلية…`). It starts at the form's default and is kept in the field's state
  only: nothing about it is stored or sent.
- **D7 Labels.** With names: `1 · كانون الثاني` (number first, as PR-Q11 decided). Numbers only:
  `1` … `12`. The month a date already holds stays selected when the set changes (the value is the
  month's number, 0-11 as before). In Arabic, Farsi, Pashto and Urdu the month select and the
  switch are set right to left (`monthNamesDir`), so `1 · يناير` reads number first and a sample's
  `…` falls at its end; the rest of the intake form keeps its left-to-right layout, as before.

## The name sets

| Set id | Shown as | Source | Option on |
| --- | --- | --- | --- |
| `en` | 1 · January … | CLDR 48 `en` | English fields |
| `ar` | 1 · يناير … (Egyptian and Gulf) | CLDR 48 `ar` | Arabic fields (default) |
| `ar-levant` | 1 · كانون الثاني … (Levantine and Iraqi) | CLDR 48 `ar-SY` (`ar-LB`, `ar-JO`, `ar-IQ`, `ar-PS` the same) | Arabic fields |
| `ar-dz` | 1 · جانفي … (Algerian and Tunisian) | CLDR 48 `ar-DZ` (`ar-TN` the same) | Arabic fields |
| `ar-ma` | 1 · يناير, 5 · ماي, 7 · يوليوز, 8 · غشت … (Moroccan) | CLDR 48 `ar-MA` | Arabic fields |
| `fa` | 1 · ژانویه … (Iranian) | CLDR 48 `fa` | Farsi fields (default) |
| `fa-af` | 1 · جنوری … (Afghan Dari) | CLDR 48 `fa-AF` | Farsi fields |
| `ps`, `tr`, `ur`, `es`, `fr` | as in PR #81 | CLDR 48, same locale | their language |
| `numbers` | 1 … 12 | none | every field |

All names are CLDR's Gregorian "long" month names (format context) as
`Intl.DateTimeFormat("<locale>-u-ca-gregory", { month: "long" })` gives them under Node 26.12.1
(ICU 78.3, CLDR 48.0); Bun 1.4.5 gives the same, and `monthNames.test.ts` compares the table with
the runtime. Sources: the Unicode CLDR project, <https://cldr.unicode.org/> (locale data
`ar_SY.xml`, `ar_DZ.xml`, `ar_TN.xml`, `ar_MA.xml`, `fa_AF.xml` under
<https://github.com/unicode-org/cldr/tree/main/common/main>). No name was written by hand. The two
Maghreb sets were also read from CLDR's `release-48` XML (each file overrides some of `ar.xml`'s
format-context wide names: `ar_DZ`/`ar_TN` months 1, 2, 4-8; `ar_MA` months 5, 7, 8, 9, 11, 12),
and the resolved lists equal what Node 26.12.1 and Bun 1.4.5 give.

| Month | `ar` | `ar-dz` (DZ, TN) | `ar-ma` |
| --- | --- | --- | --- |
| 1 | يناير | جانفي | يناير |
| 2 | فبراير | فيفري | فبراير |
| 3 | مارس | مارس | مارس |
| 4 | أبريل | أفريل | أبريل |
| 5 | مايو | ماي | ماي |
| 6 | يونيو | جوان | يونيو |
| 7 | يوليو | جويلية | يوليوز |
| 8 | أغسطس | أوت | غشت |
| 9 | سبتمبر | سبتمبر | شتنبر |
| 10 | أكتوبر | أكتوبر | أكتوبر |
| 11 | نوفمبر | نوفمبر | نونبر |
| 12 | ديسمبر | ديسمبر | دجنبر |

Not offered: `ar-LY` and `ar-EH` (CLDR gives the default `ar` names) and `ar-MR` (Mauritania, a
few spellings of its own); they can be added the same way if an organization asks.

## Translations

- The month names are CLDR data (above) and are not listed for confirmation.
- The switch's label, "Month names", is new text in the eight intake languages. The seven
  non-English labels are machine translations, marked `not confirmed` in
  `translations-to-confirm.md` (section "The switch's label") and in
  `MONTH_NAMES_LABEL_TO_CONFIRM`; `monthNames.test.ts` holds the two together, as for PR #81's
  messages.
- The admin card is staff-facing and English only, like the rest of the admin dashboard.

## Edge cases

| Case | Handling |
| --- | --- |
| Fresh server, or the migration not applied yet | `getOrgProfile` falls back to defaults: today's behaviour. |
| A stored value from a later version, or junk in the column | Read through `monthNameSettingsOr`: unknown forms and values are dropped, defaults filled in. |
| The admin changes the setting while a patient has the form open | The page keeps the profile it loaded; the next page load (within the 60 s cache) shows the new default. |
| A date is filled in and the patient switches | The month stays selected; the form value is not touched. |
| Arabic chosen for an English-only form | Stored like any other choice; no field shows it until that form shows Arabic. The admin card doesn't offer it there. |
| A demo visitor | Sees the setting, can't change it (policy blocks the POST); the switch on forms works. |
| Backup and restore | `month_names` is in the backup column map as JSON text. |

## Open questions

| Question | Default (built) |
| --- | --- |
| Should the switch on English staff forms also offer other languages' names (a clinician typing a date a patient says in Arabic)? | No: English names or numbers only (Kyle, PR-Q22: no change). |
| Should the switch be remembered for the patient (next form, next visit)? | Kyle (PR-Q23): yes, save their preferred month format; where is asked separately. Not built: it holds while the form is open; nothing is stored. |

Answered: English staff forms keep English names or numbers only (PR-Q22); the Maghreb names
were added as two sets (PR-Q24).

## Remembering the switch (PR-Q23, not built)

Kyle would save a patient's preferred month names; where they are kept is still open. Two places:
**the browser** (local storage, keyed by language) needs no server change and works on the public
intake form, where the visitor is not a patient yet, but an intake tablet shared by a clinic would
hand one person's choice to the next, and the choice doesn't follow the patient to another device
or to the staff forms; **the patient record** (a new `patients` column and migration, read and
written by the intake and chart routes) follows the patient everywhere and suits staff entering
dates for them, but an intake visitor has no record until the form is submitted, so the choice can
only be saved then (with the form) and used from the next form on, and every reader of the column
needs the chart access rule and a place in backups and sync.

## Rules for agents working on this

- New form with the date field: add its id to `DATE_FORMS` and pass `form=`; the guard test says so.
- New name set: CLDR data only, add it to the table here and to the test's source locales.
- A confirmed label goes into `MONTH_NAMES_LABEL` and its line in `translations-to-confirm.md` says
  `confirmed by <name>`.

## Tracking

| Phase | Status |
| --- | --- |
| Admin setting per form, the switch, CLDR sets, routes, migration, tests | built in this branch (draft PR; Kyle reviews) |
| Algerian/Tunisian and Moroccan Arabic sets (PR-Q24), switch samples that tell the Arabic sets apart | built in this branch |
| Remembering the switch (PR-Q23) | waiting for where (browser or patient record) |
