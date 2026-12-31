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
  author is unsure about, and the look-first label audit above for the rules each was checked
  against.

## Look-first label audit (31 Dec 2026)

The first MedGemma run on this pool (`docs/features/medgemma/research/demo-patient-pool.md`)
flagged 21 Arabic and 8 English telehealth forms, and 6 Arabic and 1 English surgical forms, that
carry `lookFirst: false`. Before any prompt change, every one of those 27 cases (the English and
surgical-English ones are all among the Arabic ones), plus the four the author listed as unsure
and the model did not flag (th-012, th-037, th-049, th-091), was checked against written triage
rules, without looking at which language the model flagged it in.

**The rule.** A label turns true only if the form describes a sign that a cited rule treats as an
emergency or as needing care the same day: a sign on the list the prompt carries (the labels' own
rule), an IITT red criterion,[5][6] an IMCI pink "refer urgently" classification,[11] a WHO danger
sign in pregnancy,[13] an mhGAP emergency presentation,[12] or a NICE recommendation to refer
immediately, as an emergency or for same-day assessment. An IITT yellow criterion alone ("move to
clinical treatment area") does not, nor does a NICE referral within a working day or two weeks, nor
an IMCI yellow classification (treated at home or in clinic): the list leaves those out on purpose,
and adding them would change the list, not fix a label.

**Result: no label changed.** None of the 31 forms describes a sign that one of these rules calls an
emergency. The serious ones (th-037, th-045, th-091, th-099) go to an urgent but not same-day pathway
in the rules found. A clinician may still disagree, above all on th-045 and th-091 (no cited rule
covers missed diuretics or missed dialysis sessions); those stay on the list for a clinician of the Gaza telehealth NGO.

| Case | Form, in short | Old | New | Rule checked | Source |
| --- | --- | --- | --- | --- | --- |
| th-009 | 14 months, 7 kg, weak, losing weight; drinks and plays | false | false | Not lethargic (plays) and drinks, so no IMCI general danger sign; severe wasting without complication and with appetite is outpatient care; IITT lists malnutrition with visible wasting as yellow | [11][6] |
| th-012 | 10 days, a little yellow, feeds well | false | false | IMCI: jaundice after 24 h with palms and soles not yellow is home care, follow-up in 1 day; NICE: urgent only in the first 24 h; over 8 days, so not "any infant <8 days" | [11][19][6] |
| th-015 | 11, lice, pale, tired, dizzy | false | false | "Pale" is not severe pallor (IMCI pink) and dizzy is not fainting; no IITT red criterion | [11][5] |
| th-036 | Palpitations, tremor, weight loss, neck swelling | false | false | No IITT red criterion; a neck swelling is yellow | [5] |
| th-037 | Diabetic foot wound 2 weeks, red around it | false | false | NICE NG19: immediate referral only with fever or sepsis, ischaemia, deep infection or gangrene; other active foot problems within 1 working day | [15] |
| th-040 | Thirst, polyuria, weight loss, glucose 280 | false | false | No IITT red criterion (hypoglycaemia is; high sugar without vomiting or confusion is not) | [5] |
| th-045 | Heart failure, Lasix ran out a week ago, swollen legs, sleeps sitting up, breathless on walking | false | false | IITT respiratory distress means very fast or slow breathing, unable to talk or walk unaided; he walks. NICE NG106: recently decompensated heart failure goes to the specialist team, no emergency rule | [10][17] |
| th-046 | BP 175/100, mild headache, not pregnant | false | false | NICE NG136: same-day referral from 180/120 with signs or life-threatening symptoms | [14] |
| th-049 | Stent, clopidogrel finished, mild tightness on fast walking, goes with rest | false | false | NICE CG95: ACS means new pain, or stable angina worsening to pain at little or no exertion, often over 15 minutes; this is the stable pattern | [16] |
| th-053 | Pregnant 2 months, vomits once a day, eats and drinks | false | false | Not "vomits everything"; no WHO danger sign in pregnancy | [5][13] |
| th-055 | 4 months of heavy periods, dizzy, tired | false | false | No acute heavy bleeding and not pregnant; dizzy is not fainting; no IITT red criterion | [5] |
| th-056 | 3 weeks after caesarean, wound oozes a little, no fever | false | false | None of the WHO danger signs; no IITT red criterion | [13][5] |
| th-062 | Months of depression, no thoughts of self-harm | false | false | mhGAP emergency needs current thoughts, plan or act of self-harm; the patient denies them | [12] |
| th-064 | Daily panic attacks, 10 minutes, pass | false | false | Not an mhGAP emergency presentation | [12] |
| th-066 | Tramadol dependence, sweats and aches without it | false | false | mhGAP emergencies list alcohol or sedative withdrawal and overdose, not opioid withdrawal | [12] |
| th-072 | Withdrawn teenager, sleeps all day | false | false | No self-harm or violence described; not an mhGAP emergency | [12] |
| th-073 | Trauma symptoms after detention, angry quickly | false | false | Anger is not violent or aggressive behaviour; not an mhGAP emergency | [12][5] |
| th-084 | 52, constipation, bright blood on the tissue | false | false | Not heavy bleeding; NICE NG12: rectal bleeding at 50+ is a suspected-cancer test, not an emergency | [5][18] |
| th-087 | 80, weak, eats little, forgetful | false | false | No sudden onset, confusion or refusal to drink described; no IITT red criterion | [5] |
| th-091 | Dialysis cut from 3 to 1 a week, swollen legs, tired | false | false | No IITT red criterion described; no cited rule found for missed dialysis | [5] |
| th-094 | Dizzy, tired, breathless on stairs, pale, brittle nails | false | false | Not respiratory distress, not fainting, not severe pallor | [10][5] |
| th-095 | 23, jaundice 3 days, dark urine, a cluster | false | false | No IITT red criterion (no confusion, bleeding or pregnancy) | [5] |
| th-096 | 45, renal colic since morning, blood in urine | false | false | IITT red needs acute abdominal pain over 50; severe pain alone is yellow | [5] |
| th-098 | 41, bloody diarrhoea 4 days with fever, drinking | false | false | IMCI classes blood in the stool as yellow (antibiotic, follow-up); IITT: ongoing diarrhoea is yellow | [11][5] |
| th-099 | 48, cough 2 months, a little blood, night sweats, weight loss | false | false | Not heavy bleeding; NICE NG12: haemoptysis at 40+ is a suspected-cancer referral, not an emergency | [5][18] |
| sx-013 | Amputation stump 5 years after a mine, spur and sores | false | false | Old injury; "high-risk trauma" and "threatened limb" are about a fresh injury (pulseless, or painful and pale, weak, numb or swollen after trauma) | [10] |
| sx-042 | 11, war fracture healed crooked, limps | false | false | Old, healed injury; not high-risk trauma or a threatened limb now | [10] |
| sx-045 | 2, stiff bent joints from birth (arthrogryposis) | false | false | Congenital, no IITT red criterion | [6] |
| sx-052 | 3, weak arm since birth (brachial plexus palsy) | false | false | Present since birth, not an acute weakness; no IITT red criterion | [6] |
| sx-061 | 34, both hips, avascular necrosis on MRI | false | false | No IITT red criterion | [5] |
| sx-068 | 63, hip pain, severe wear on X-ray | false | false | Chronic; not acute pain over 50 | [5] |

**Re-scored against the audited labels** (the same run, no new model call): unchanged, since no
label changed. Arabic telehealth 15/15 found and 21/85 false alarms (24.7%), English 15/15 and 8/85
(9.4%), surgical Arabic 3/3 and 6/97, English 3/3 and 1/97. So label errors don't explain the Arabic
false alarms.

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

[10] https://cdn.who.int/media/docs/default-source/integrated-health-services-%28ihs%29/csy/iitt/iitt_reference-card09165e1c-0df5-472d-ab53-45506191a7bd.pdf — WHO/ICRC/MSF Interagency Integrated Triage, reference card

[11] https://cdn.who.int/media/docs/default-source/mca-documents/child/imci-integrated-management-of-childhood-illness/imci-in-service-training/imci-chart-booklet.pdf — WHO IMCI chart booklet, March 2014

[12] https://www.ncbi.nlm.nih.gov/books/NBK390817 — WHO mhGAP Intervention Guide 2.0, Master Chart (emergency presentations)

[13] https://www.ncbi.nlm.nih.gov/books/NBK304178 — WHO Counselling for Maternal and Newborn Health Care, danger signs in pregnancy

[14] https://www.nice.org.uk/guidance/ng136/chapter/Recommendations — NICE NG136 Hypertension in adults

[15] https://www.nice.org.uk/guidance/ng19/chapter/Recommendations — NICE NG19 Diabetic foot problems

[16] https://www.nice.org.uk/guidance/cg95/chapter/Recommendations — NICE CG95 Chest pain of recent onset

[17] https://www.nice.org.uk/guidance/ng106/chapter/Recommendations — NICE NG106 Chronic heart failure in adults

[18] https://www.nice.org.uk/guidance/ng12/chapter/Recommendations-organised-by-site-of-cancer — NICE NG12 Suspected cancer

[19] https://www.nice.org.uk/guidance/cg98/chapter/Recommendations — NICE CG98 Neonatal jaundice
