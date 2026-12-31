# Demo patient pool

200 made-up patients for the public demo (demo.firstline.care, web and phone): 100 telehealth
forms in the shape of a Gaza telehealth NGO's Arabic intake (`telehealth.json`) and 100 surgical-mission
screenings in the shape of the demo's Amman Orthopedic Mission (`surgical.json`). A visitor's
"Add demo patients" will take 5 at random into their own demo space, in Arabic, English or a mix;
the table, route and buttons come after Kyle's answers to DP1-DP7. The type, where each field
lands, and what the model is given are in `pool.ts`; `pool.test.ts` checks the files.

## Every case in every language

Each case is written in Arabic **and** English (Kyle's DP3): the same patient and story, natural in
each language, not a word-for-word translation. What a person types (name, town, complaint,
chronic diseases, medicines, allergies; for surgical cases also the referral's diagnosis, past
operations and the planned operation) sits under `text.ar` and `text.en`. Everything that has no
language (age, sex, country, area, phone, weight, vitals, labels) sits once, outside. Lists hold
the same rows in each language. `firstWrittenIn` says which version the author wrote first.

The files list their languages in `languages`. Adding one (say `fr`) means adding the key there
and a `text.fr` to every case, plus its name in `POOL_LANGUAGE_NAMES`: no type or schema change.
`checkPoolLanguages` (and the test, which adds a French copy to prove it) refuses a case missing a
language, an extra one, lists of different lengths, or a field filled in one language only.

One thing that differs by language: the shipped too-thin rule counts words (8 or fewer), and Arabic
says the same in fewer words (pronouns and prepositions attach to the word). Two surgical Arabic
complaints first came out at 7-8 words where the English had 9-12; they were written a little
fuller so the rule treats both versions alike, and the check holds every case to that.

## These patients are synthetic

- **Nobody here is real.** Every name, story, town pairing and number was invented by an LLM
  (Claude) on 31 Dec 2026. Names are common Arabic first names and family names drawn at random
  and paired by a seeded script, so a pairing that matches a real person would be chance.
- **Phone numbers are not dialable**: `000000` plus the case number, behind the country codes the
  telehealth form offers (+970, +972, +20) or Jordan's (+962).
- **No addresses**: a Gaza area from the form's own list, an Egyptian governorate, or a Jordanian
  town or camp.
- **Not reviewed by a clinician or by a native Arabic speaker.** A volunteer doctor of the telehealth NGO may review
  the cases and labels later. Until then, treat the labels as one careful non-clinician's reading.
- **`labels` are for tests only** and must never be shown in the app or sent to a model.

## How the cases were written

- **Telehealth (100).** Written as a patient or a family member would type into the telehealth NGO's Google
  Form on a phone: short, Gaza-dialect Arabic with some spelling slips (89 written first in
  Arabic, 11 first in English); the English versions read as an English speaker would type the same
  case. Fields follow
  the form's medical section (complaint, chronic diseases, current medicines, weight, last HbA1c,
  last blood pressure, severity, consent), read from the form's page data
  (the client research notes in `docs/features/programs/research/`). Areas come from the form's list and are spread
  over North Gaza (14), Gaza City (26), Deir al-Balah (22), Khan Younis (22), Rafah (8) and Egypt
  (8). Ages run from a 10-day-old to 85, 50 women and 50 men.
- **Case mix, telehealth.** Weighted to the chronic diseases reported most in Gaza: raised blood
  pressure, diabetes and cardiovascular disease lead the NCDs (Hypertension 64.9%, type 2 diabetes
  44.4% and cardiovascular disease 17.1% of 968 NCD patients surveyed in Gaza clinics in late
  2024)[2], and before the war UNRWA's Gaza health centres alone served over 100 000 diabetes and
  hypertension patients.[3] WHO also counts about 700 dialysis patients and around 485 000 people
  with a mental disorder before the escalation.[1] For acute complaints WHO reports acute watery
  diarrhoea as one of the most reported conditions, and scabies and impetigo on the rise.[1] Births go on
  at an average of 183 a day, so pregnancy questions are common.[4] The labelled first choices are:
  Pediatrics 16, Family medicine 14, Internal medicine 13, Endocrinology and diabetes 11,
  Dermatology 9, Obstetrics and gynecology 9, Cardiology 8, Psychiatry 7, Rheumatology 6,
  Psychotherapy 5, Mental health 2.
- **Danger signs.** 15 telehealth forms carry one sign of the list the shipped look-first prompt
  uses (`LOOK_FIRST_DANGER_SIGNS`, taken from the WHO/ICRC/MSF Interagency Integrated Triage Tool,
  WHO IMCI, WHO pregnancy danger signs and mhGAP; quoted with sources in
  `spikes/medgemma-telehealth-arabic/danger_signs.json`). Examples from the triage tool: acute
  chest or abdominal pain over 50, poisoning, a threatened limb, and any infant under 8 days
  old.[5][6] Each such case names its sign in `labels.dangerSign`. Many others sit just beside a
  sign on purpose (morning sickness without vomiting everything, a toddler with diarrhoea who
  drinks and plays, renal colic at 45, months of heavy periods) to count false alarms.
- **Too-thin forms.** 4 telehealth forms are two or three words with nothing else filled; the
  shipped rule (`isFormTooThin`) answers "needs a person" without calling the model, and the test
  holds `labels.expectNeedsPerson` to that rule.
- **Surgical (100).** Written as a mission's triage would see a screening: 88 first in English (as
  staff type it), 12 first in Arabic (as the patient types it); each Arabic version reads as a
  patient or parent would type it in Levantine Arabic, with a referral's diagnosis and planned
  operation in plain medical Arabic. A referral's diagnosis on about a fifth,
  history, past operations, a planned operation on some and a priority hint. The mix follows what
  short orthopedic missions treat: congenital deformities such as clubfoot and hip dysplasia lead
  elective missions, with a smaller share of malunions and non-unions,[7] and paediatric trips add
  neuromuscular contractures and deformity after malunited fractures.[8] Because the demo's mission
  is in Amman, many cases are war-wounded from Gaza, Syria and Iraq (chronic osteomyelitis,
  nonunion, burn contractures), as at MSF's reconstructive surgery hospital there.[9] First choices:
  Orthopedic Trauma 18, Pediatric Orthopedics 16, Hand & Upper Extremity 13, Total Joints &
  Arthroplasty 13, Spine 11, Foot & Ankle 10, Orthopedic Oncology 10, Sports Medicine &
  Arthroscopy 9. Three carry a danger sign (a threatened limb, heavy bleeding after an explosion, a
  fall from height).
- **Labels were set before any model run** and committed before the run's results.

## Specialty names

The labels use the names a demo visitor is offered today, built from
`apps/web/lib/specialties/builtin.ts`:

- Telehealth visitor (the Telehealth preset: Medicine and Mental health fields): Mental health,
  Psychiatry, Psychotherapy, Family medicine, Internal medicine, Pediatrics, **Obstetrics and
  gynecology**, Dermatology, Rheumatology, Endocrinology and diabetes, Cardiology. The built-in
  name is "Obstetrics and gynecology"; "Women's health" (the spike's and ORG12's name) is not on
  the demo's list.
- Surgical visitor: the eight orthopedic names. The demo has no general surgery field, so hernia
  and goitre cases were left out.

## Fields that don't land on a column today

| Field | Why |
| --- | --- |
| `intake.hba1c`, `intake.bloodPressure` | No column; the telehealth form asks them (the client research notes list them as a gap). Where a patient typed a reading into the complaint, the model sees it there. |
| `intake.severity`, `intake.goodInternet`, `intake.consent` | Telehealth form answers with no column (severity stored as `mild`/`moderate`/`severe`, the form's three choices). |
| `region` | Derived (governorate of the area in `text.*.city`), for spread checks only. |
| `firstWrittenIn` | Authoring note. `patients.language` comes from the language a visitor picks (`POOL_LANGUAGE_NAMES`). |
| `sex` | `patients.gender` exists, but the Telegram intake form doesn't ask it: a seeder writes it directly. |
| The telehealth form's national ID, onset date, duration, happened before, eases/worsens, UNRWA medicines, affordability, pickup point | Not in the pool at all. |

Everything else lands on `patients` columns or `patient_list_items` rows, as `pool.ts` notes per
field.

## Limits

- One author wrote the cases, both languages and the labels; the Arabic is a non-native rendering
  of Gaza (telehealth) and Levantine (surgical) dialect, not checked by a native speaker.
- Textbook-clear stories: real forms are longer, vaguer and mix several complaints.
- Labels say what a careful triage person would likely pick, not what is clinically right for
  the patient; several cases have more than one fair answer (listed as acceptable).
- Danger-sign labels follow the list's wording strictly. Some unflagged cases are still serious
  (missed dialysis sessions, heart failure off diuretics, an infected diabetic foot): see the
  results write-up (`docs/features/medgemma/research/demo-patient-pool.md`) for the ones the
  author is unsure about.

## Sources

[1] https://cdn.who.int/media/docs/default-source/documents/emergencies/who-phsa-opt-100925.pdf — WHO, Public Health Situation Analysis (PHSA), occupied Palestinian territory, 10 Sep 2025

[2] https://pubmed.ncbi.nlm.nih.gov/40556013 — Aldabbour et al., War and chronic illness: a health center-based study of Palestinians with NCDs in Gaza, Confl Health 2025

[3] https://www.emro.who.int/emhj-volume-31-2025/volume-31-issue-2/unrwas-health-service-in-gaza-challenges-and-response-to-the-october-2023-crisis.html — EMHJ 31(2), 2025: UNRWA's health service in Gaza, challenges and response to the October 2023 crisis

[4] https://cdn.who.int/media/docs/default-source/documents/emergencies/2024-appeals/occupied-palestinian-territory---who-2024-health-emergency-appeal.pdf — WHO 2024 Health Emergency Appeal, occupied Palestinian territory

[5] https://cdn.who.int/media/docs/default-source/integrated-health-services-%28ihs%29/csy/iitt/iitt_adult.pdf?sfvrsn=b2a91431_1 — WHO/ICRC/MSF Interagency Integrated Triage Tool, age 12 and over

[6] https://cdn.who.int/media/docs/default-source/integrated-health-services-%28ihs%29/csy/iitt/iitt_pediatric.pdf?sfvrsn=15161bfb_1 — WHO/ICRC/MSF Interagency Integrated Triage Tool, age under 12

[7] https://pmc.ncbi.nlm.nih.gov/articles/PMC3071471 — Gosselin, Gialamas, Atkin: Cost-effectiveness of short orthopedic missions in elective and relief situations, World J Surg 2011

[8] https://pmc.ncbi.nlm.nih.gov/articles/PMC12088075 — POGO Travel Journal: pediatric orthopaedic service trip to Portoviejo, Ecuador, JPOSNA 2025

[9] https://www.msf.org/jordan — MSF, Jordan: the reconstructive surgery hospital in Amman
