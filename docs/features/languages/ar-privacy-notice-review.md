# Arabic patient privacy notice: comparison with the English

**Machine draft. No native speaker of Arabic has read the proposed lines.** They are a
starting point for a reviewer, on the branch `draft/arabic-privacy-notice` only. That branch
is not meant to be merged as it is.

- Text: `PATIENT_TEMPLATES.Arabic.privacy` in
  `packages/shared/src/legal-content/templates/patient.ts` (the built-in notice).
- English base: the same file, `PATIENT_TEMPLATES.English.privacy`. The English gained the
  health problems, past operations, family history and the records-system sentence in
  0d3d8abd ("Approved wording", template version 2026-12b). The Arabic was not changed then.
- Terms: the glossary on `origin/feat/languages` (`packages/shared/src/i18n/glossary.csv`,
  notes in `docs/features/languages/glossary.md`). Its rows are machine drafts too.
- Each changed line is in
  [translations-to-confirm.md](../specialties-and-demo-entry/translations-to-confirm.md),
  section "Arabic privacy notice", as `not confirmed` (rule D34).

## Sentence by sentence

"Same" means I found no difference in meaning. Only rows 5 and 14 change.

| # | English | Arabic today | Missing or different | Proposed Arabic |
| --- | --- | --- | --- | --- |
| 1 | # Privacy notice for patients | # إشعار الخصوصية للمرضى | Same. Glossary: إشعار الخصوصية. | unchanged |
| 2 | This notice explains what {{org.name}} does with your information. | يوضح هذا الإشعار ما يفعله فريق {{org.name}} بمعلوماتك. | Adds فريق ("the team of"). Probably on purpose: the verb then does not have to agree with a name of unknown gender (see the note at the top of the file). | unchanged |
| 3 | ## What we collect | ## المعلومات التي نجمعها | Same ("the information we collect"). | unchanged |
| 4 | - Your name, date of birth, phone number, city and country. | - اسمك وتاريخ ميلادك ورقم هاتفك ومدينتك وبلدك. | Same. | unchanged |
| 5 | - Your health information: your symptoms, health problems and past operations, family health history, medicines, allergies, notes from your care team, and photos or voice messages you send. | - معلوماتك الصحية: أعراضك وأدويتك وحساسيتك وملاحظات فريق الرعاية، والصور أو الرسائل الصوتية التي ترسلها. | **Leaves out health problems, past operations and family health history.** | - معلوماتك الصحية: أعراضك ومشكلاتك الصحية والعمليات الجراحية السابقة والتاريخ الصحي العائلي وأدويتك وحساسيتك وملاحظات فريق الرعاية، والصور أو الرسائل الصوتية التي ترسلها. |
| 6 | - Your messages with the care team. | - رسائلك مع فريق الرعاية. | Same. | unchanged |
| 7 | ## Why we use it | ## لماذا نستخدمها | Same. | unchanged |
| 8 | - To give you medical care and follow up with you. | - لتقديم الرعاية الطبية لك ومتابعتك. | Same. | unchanged |
| 9 | - To contact you about your care. | - للتواصل معك بشأن رعايتك. | Same. | unchanged |
| 10 | - To keep a record of the care you received. | - للاحتفاظ بسجل للرعاية التي تلقيتها. | Same. | unchanged |
| 11 | ## Who can see it | ## من يمكنه رؤيتها | Same. | unchanged |
| 12 | Only the {{org.name}} staff who care for you can see your information. | لا يرى معلوماتك إلا موظفو {{org.name}} الذين يقدمون لك الرعاية. | Same in meaning ("only ... see", not "can see"). | unchanged |
| 13 | We may share it with other organizations that help with your care or provide medicine, as described in the registration terms. | قد نشاركها مع منظمات أخرى تساعد في رعايتك أو توفر الدواء، كما هو موضح في شروط التسجيل. | Same. | unchanged |
| 14 | {{org.name}} may also copy your information into another medical records system that {{org.name}} runs, such as OpenEMR. | (none) | **The whole sentence is missing.** | قد ينسخ فريق {{org.name}} معلوماتك أيضًا إلى نظام آخر للسجلات الطبية يديره فريق {{org.name}}، مثل OpenEMR. |
| 15 | We do not sell your information. | نحن لا نبيع معلوماتك. | Same. | unchanged |
| 16 | ## How it is kept | ## كيف نحفظها | Same ("how we keep it"). | unchanged |
| 17 | Your information is stored on servers controlled by {{org.name}}. | تُخزَّن معلوماتك على خوادم يديرها فريق {{org.name}}. | Small: "run by the {{org.name}} team" where the English says "controlled by". A reviewer may want a word closer to "controlled". | unchanged |
| 18 | Access is protected and limited to staff who need it. | الوصول إليها محمي ومقتصر على الموظفين الذين يحتاجون إليها. | Same. | unchanged |
| 19 | ## Your rights | ## حقوقك | Same. | unchanged |
| 20 | You can ask to see your information, to correct it, or to delete it. | يمكنك أن تطلب الاطلاع على معلوماتك أو تصحيحها أو حذفها. | Same. | unchanged |
| 21 | Some information may need to be kept as a medical record. | قد يلزم الاحتفاظ ببعض المعلومات كسجل طبي. | Same. | unchanged |
| 22 | ## Contact | ## للتواصل | Same. | unchanged |

Rows 12 to 15 are one paragraph, on one line of the file. The proposals file therefore
records that whole line as changed (`privacy.ar.whoCanSee`); row 5 is
`privacy.ar.healthInformation`.

## Words chosen, and what a reviewer should look at first

| English | Proposed | Why | Open point |
| --- | --- | --- | --- |
| health problems | مشكلاتك الصحية | Glossary "Problems": المشكلات الصحية. | none known |
| past operations | العمليات الجراحية السابقة | Glossary "Surgeries": العمليات الجراحية ("operations the patient had before"). | A reader may prefer "التي أُجريت لك من قبل". |
| family health history | التاريخ الصحي العائلي | Glossary "Family history": التاريخ العائلي; الصحي added for "health", as in the English. | "التاريخ الصحي لعائلتك" may read plainer to a patient. |
| {{org.name}} may also copy | قد ينسخ فريق {{org.name}} ... أيضًا | فريق as in rows 2 and 17, so the verb does not depend on the name's gender. | Whether "فريق" is right for an organization at all. |
| medical records system | نظام آخر للسجلات الطبية | Glossary "Medical record": السجل الطبي. | none known |
| OpenEMR | OpenEMR | Glossary: never translated. | On the page it is a left-to-right word inside right-to-left text; check where the full stop shows. |

Not seen: the proposed text on a screen. I did not open `/patient-privacy?lang=Arabic` in a
browser.

## The same gap in the other languages (not changed here)

Farsi, Pashto, Turkish, Urdu, Spanish and French also list only symptoms, medicines and
allergies, and none has the records-system sentence. I can follow the Spanish, French and
Turkish lines; the Farsi, Pashto and Urdu lines need a reader of those languages even to
confirm the gap.

## What happens to consents given on the old text, if this were merged

From reading the code (`packages/shared/src/legal-content/templates/index.ts`,
`apps/web/lib/org/legal.ts`). Nothing about this is changed on the branch.

- **The privacy notice itself is never recorded as agreed.** A patient's consent row
  (`patient_consents`) names only the patient agreement: its published version id, or, for
  the built-in text, `templateId` = `patient_agreement@<LEGAL_TEMPLATE_VERSION>`, plus the
  language and the ticked boxes. The privacy notice is only linked from the intake form and
  the prescription page.
- **The built-in version is one number for all documents and languages.** `templateId` is
  `<kind>@2026-12c` today. The file says to bump `LEGAL_TEMPLATE_VERSION` when the text
  changes, and the earlier wording changes did (2026-12 → 12b → 12c). This branch does not
  bump it. Merged as it is, new and old consents would carry the same `@2026-12c`, and
  nothing would tell them apart.
- **With a bump (to 2026-12d, say)**, consents given from then on would read
  `patient_agreement@2026-12d`. Old rows keep `@2026-12c`. Since the agreement text itself
  did not change, the new id would only say "the texts of 2026-12d were in force", for
  every language.
- **No re-consent for patients.** Re-acceptance exists only for staff documents
  (`requiresReacceptance` on a published version, `getPendingStaffAgreements`). Nothing
  asks a patient who already registered to agree again; a patient sees the new notice only
  when opening it again.
- **Who would see the new Arabic at all**: only organizations that have published no
  privacy notice in Arabic or in English. A published Arabic notice is served as it was
  published (versions are never updated). A published English notice is served to Arabic
  readers when there is no Arabic one. An organization that started an Arabic draft from
  the old template keeps that draft; the admin page does not say that a newer template
  exists.

## The guard test on this branch

`apps/web/lib/patientWords.test.ts` fails on this branch on purpose. Rule D34: a text in
another language changes only when a reader of it has confirmed the new wording. The two
Arabic lines changed here are marked `not confirmed`, and the test holds that a line not
confirmed is still today's text. Three of its tests fail, all because of these two lines:

- "every sentence has a line for each of the seven languages": the new section lists two
  keys the test does not know, in Arabic only;
- "a line not confirmed is today's text in the app": the app now has the proposal;
- "every text of the seven languages that main has is still there": the old Arabic is gone.

When a reader has confirmed the lines, the status becomes `confirmed by <name>` and the
test needs the two keys added to its list of sentences (or the section moved to its own
file). That change is for the reviewer's branch, not this draft.
