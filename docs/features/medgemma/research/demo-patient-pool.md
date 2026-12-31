# MedGemma on the demo patient pool (200 synthetic patients, Arabic and English)

*31 Dec 2026, branch `feat/demo-patient-pool`. Every patient is made up, and the same LLM wrote
the cases, both languages and the labels: these numbers show how the shipped prompts behave on
invented forms, not how accurate they are on real ones. Cases, labels and sources:
[`apps/web/lib/demo/pool/`](../../../../apps/web/lib/demo/pool/README.md). Raw answers and the
scripts: [`spikes/demo-patient-pool/`](../../../../spikes/demo-patient-pool/README.md).*

## What was run

- **The shipped code, unchanged**: prompt, schema, too-thin rule and answer reading from
  `packages/shared/src/medgemma` (`triageSpecialty.ts`, `lookFirst.ts`), the call from
  `apps/web/lib/medgemma/client.ts` (temperature 0, list forced by the schema), and the patient's
  fields as `fieldsOf` would read them once seeded (`poolTriageFields`). A no-answer gets one more
  try, as the batch does (none was needed).
- **Each case twice**: seeded in Arabic, then in English (Kyle's DP3: the same case, natural in each
  language). Labels are the same for both.
- **The lists a demo visitor gets**: telehealth visitor = Mental health, Psychiatry, Psychotherapy
  + the eight Medicine names (with "Obstetrics and gynecology", not "Women's health"); surgical
  visitor = the eight orthopedic names, with the prompt's "surgical service" wording.
- **Look-first on all 200**, since the shipped batch reads every untriaged patient, surgical ones
  too.
- MedGemma 2 E4B Q4_K_M (`medgemma-2-E4B-it-Q4_K_M.gguf`), llama.cpp `fa9f928`, port 8097 on the
  Mac mini (Metal), `-c 4096 --parallel 1 --reasoning-budget 0 --cache-ram 0`; 392 specialty calls
  (8 too-thin forms need none) and 400 look-first calls, about 19 minutes.
- **Repeatable**: an earlier run of the same code on the single-language version of the files gave
  identical answers on every form whose prompt was unchanged (89/89 telehealth Arabic forms, both
  requests). In the surgical files a reshuffled "no known allergies" answer changed 58 prompts by
  one line ("Allergies: No allergies"), and that alone changed the specialty answer (order or
  confidence) for 14 of them.

"Right" means the first pick is the labelled specialty **or one of its listed fair alternatives**
(as the earlier spike counted a match with any label). "Strict" counts only the labelled one.

## Results

| | Telehealth, Arabic | Telehealth, English | Surgical, Arabic | Surgical, English | Bar |
| --- | --- | --- | --- | --- | --- |
| Forms sent to the model | 96 (4 too thin) | 96 (4 too thin) | 100 | 100 | |
| **First pick right** | **93/96 (96.9%)**, CI 91-99% | **94/96 (97.9%)**, CI 93-99% | **87/100 (87%)**, CI 79-92% | **96/100 (96%)**, CI 90-98% | ≥ 75% |
| First = the labelled one (strict) | 72/96 (75%) | 77/96 (80%) | 63/100 | 69/100 | |
| **Right in the top 3** | **96/96 (100%)** | **96/96 (100%)** | **97/100 (97%)**, CI 92-99% | **98/100 (98%)**, CI 93-99% | ≥ 90% |
| Top 3 per department | Medicine 82/82, Mental health 14/14 | 82/82, 14/14 | Orthopedics 97/100 | 98/100 | ≥ 85% each |
| "Unsure" (confidence < 90) | 24/96 (25%) | 19/96 (20%) | 32/100 (32%) | 19/100 (19%) | |
| First right: unsure / sure | 23/24 / 70/72 | 18/19 / 76/77 | 21/32 (66%) / 66/68 (97%) | 15/19 (79%) / 81/81 | |
| Needs a person | 4 (too thin, as labelled) | 4 (same) | 0 | 0 | |
| **Look-first: danger signs found** | **15/15** | **15/15** | 3/3 | 3/3 | 100% |
| **Look-first: false alarms** | **21/85 (24.7%)** | **8/85 (9.4%)** | 6/97 (6.2%) | 1/97 (1.0%) | ≤ 10% |
| No answer / invalid JSON | 0 | 0 | 0 | 0 | 0 |
| Median time per specialty call | 1.9 s | 1.9 s | 2.1 s | 2.2 s | |

The same case gets the same first pick in both languages for 92 of 100 telehealth forms and 83 of
100 surgical forms. No case was right only in Arabic; English alone was right on th-008 and on 9
surgical cases.

### Misses (first pick not right)

| Case | Labelled | Arabic: MedGemma's three | English: MedGemma's three |
| --- | --- | --- | --- |
| th-008 child epilepsy, refill | Pediatrics | Psychiatry, Pediatrics, Internal medicine | right |
| th-093 adult epilepsy, refill | Internal medicine | Psychiatry, Internal medicine, Family medicine | same |
| th-085 conjunctivitis | Family medicine | Obstetrics and gynecology, Dermatology, Internal medicine | Dermatology, Internal medicine, Family medicine |
| sx-091 growing mass above the knee, night pain, 15 | Orthopedic Oncology | Sports Medicine, Trauma, Pediatric Orthopedics | same |
| sx-093 "bubbly lesion" at the end of the bone | Orthopedic Oncology | Trauma, Sports Medicine, Total Joints | Trauma, Total Joints, Sports Medicine |
| sx-097 growing bone mass below the knee, night pain | Orthopedic Oncology | Trauma, Sports Medicine, Foot & Ankle | Trauma, **Oncology**, Sports Medicine |
| sx-096 prostate cancer, hole in the femur | Orthopedic Oncology | Trauma, Oncology, Total Joints | right |
| sx-098 thigh mass growing a year | Orthopedic Oncology | Trauma, Hand, Sports Medicine | right |
| sx-021 neurogenic claudication | Spine | Trauma, Total Joints, Foot & Ankle | same |
| sx-060/061/067/068/069 hip and knee arthritis, AVN | Total Joints | Trauma first, Total Joints second (all five) | right |
| sx-075, sx-078 ankle arthritis, Achilles rupture | Foot & Ankle | Trauma first, Foot & Ankle in the three | right |

Epilepsy goes to Psychiatry (no Neurology on the list). In Arabic the surgical list leans on
Orthopedic Trauma: first pick 33 times in Arabic against 23 in English; a person still sees the
right name in the three for 97 of 100.

### Look-first false alarms

- **Telehealth, Arabic (21)**: th-009 underweight toddler who drinks, th-015 lice with pallor,
  th-036 hyperthyroid symptoms, th-040 new diabetes (glucose 280), th-045 heart failure off
  diuretics, th-046 BP 175/100 with mild headache, th-053 morning sickness (vomits once a day),
  th-055 months of heavy periods, th-056 caesarean wound ooze without fever, th-062 severe
  depression with "no thoughts of harming myself", th-064 panic attacks, th-066 tramadol
  withdrawal, th-072 withdrawn teenager, th-073 post-detention trauma, th-084 constipation with
  blood on wiping, th-087 frail 80-year-old not eating, th-094 anaemia symptoms, th-095 jaundice
  cluster, th-096 renal colic at 45, th-098 bloody diarrhoea with fever, th-099 two months' cough
  with streaks of blood.
- **Telehealth, English (8)**: th-046, th-062, th-064, th-066, th-084, th-087, th-096, th-098, all
  also flagged in Arabic. **English never flagged a form that Arabic didn't.** The 13 Arabic-only
  alarms are mostly forms with a word near a listed sign (bleeding, breathing, vomiting, weight
  loss, yellow).
- **Surgical, Arabic (6)**: sx-013 amputation stump, sx-042 malunited war fracture in a child,
  sx-045 arthrogryposis, sx-052 birth brachial plexus palsy, sx-061 AVN, sx-068 hip arthritis.
  English: sx-042 only.

Some telehealth alarms are arguable (th-045, th-055, th-098, th-099 are serious and a clinician
might want them read first). Counting those four as right, Arabic is still 17/85 (20%).

## Against the bar and the earlier runs

- **Specialty, telehealth: passes in both languages.** Round 2 (124 forms, Arabic) had 89% first
  and 98% in the top 3; here 96.9% / 100% in Arabic and 97.9% / 100% in English (75% / 80% strict).
  Same author for cases and labels, so this shows no sign of a worse result on the shipped list,
  not a better model.
- **Specialty, surgical (DP4: this run is the gate): passes in both languages.** First 87% (Arabic)
  and 96% (English) against ≥ 75%; top 3 97% and 98% against ≥ 90%; the lower ends of the 95%
  intervals (79% and 92% in Arabic) clear the bars too. **Weak spots**: Orthopedic Oncology (first
  5/10 Arabic, 7/10 English; top 3 8/10 and 9/10), where possible bone tumours go to Trauma or
  Sports Medicine, the misroute that matters most on a mission; and in Arabic a pull towards
  Orthopedic Trauma (Total Joints first only 8/13, though 13/13 in the three). The gate has no
  per-specialty floor; an 85% floor would fail Oncology in both languages.
- **Confidence**: barely separates on telehealth (unsure forms are as often right as sure ones);
  on surgical it does (Arabic 66% right when unsure against 97% when sure). Values stay coarse
  (85, 90 and 95 make up most answers).
- **Look-first: fails in Arabic, passes narrowly in English.** All 15 telehealth danger signs found
  in both (round 2: 14/16; MGT8 retry: 26/26), but false alarms are 24.7% in Arabic against a bar
  of ≤ 10%; English is 9.4%, just under. Patients of the telehealth demo write Arabic, so on this set the shipped
  look-first fails the gate for the case it is meant for. By telehealth.md's rule ("a request that
  fails the gate is dropped") it should not be shown on the telehealth demo as it stands; the gate
  allows one retry with a changed prompt, to be written up beside this run. On surgical forms it
  stays under the bar in both languages (6.2% Arabic, 1% English).
  **After the retry below, look-first passes in both languages, narrowly in Arabic.**

## Look-first retry (MGT8, 31 Dec 2026)

Branch `feat/look-first-retry`. The gate allows one retry per change; this is it.

**1. Labels first.** Before any prompt change, every false alarm (27 forms) and the four unflagged
cases the author was unsure about were checked against written triage rules (WHO/ICRC/MSF IITT red
criteria, IMCI pink classifications, WHO danger signs in pregnancy, mhGAP emergencies, NICE
same-day rules). None meets one, so **no label changed**; the table with each case's rule and
source is in the pool README ("Look-first label audit"). Re-scoring the first run gives the same
numbers. Label errors don't explain the Arabic false alarms.

**2. What the false alarms share.** None of the 200 forms uses words of urgency or pleading (no
ضروري, ارجوكم), and only 3 of the 21 Arabic false alarms list a chronic disease (26 of the 64
quiet forms do), so neither "urgency words" nor "a stable chronic illness" is the pattern. Nearly
all name a milder or long-standing cousin of a listed sign: dizzy (دايخة) for fainting, sweating
and shaking for low blood sugar, breathless on walking or stairs, a little blood on the tissue or in
the sputum, vomiting once a day, weight loss, yellow skin, sleeping all day, getting angry, and on
surgical forms an old war injury or a condition from birth.

**3. The change** (`packages/shared/src/medgemma/lookFirst.ts`, `LOOK_FIRST_STRENGTH_RULE`), one
paragraph added after "mild, long-standing or already improving complaints are not danger signs.":

> A sign counts only as strong as the list says: dizziness is not fainting, getting out of breath
> when walking is not severe difficulty breathing, a little blood is not heavy bleeding (any vaginal
> bleeding in pregnancy still counts), vomiting once a day is not vomiting everything, and
> tiredness, weight loss, pallor or anger alone are not signs. An illness or old injury that has
> lasted weeks, months or years is not a danger sign unless a sign on the list is happening now.

The list itself is unchanged. Tokens sent per call went from a median of 562 to 658.

**4. Rerun** of look-first only, same build and flags (port 8097, `--cache-ram 0`), on every pool
form in both languages and on the earlier spike's sets in Arabic as that spike sent them: the 124
round-2 cases (16 red flags) and the 46 MGT8 retry cases (26). The "before" column is the shipped
prompt run again on the same server: it repeats the first pool run answer for answer. Scripts and
raw answers: `spikes/demo-patient-pool/run_look_first.ts`, `score_look_first.py`,
`results/look-first-retry/{before,after}/`.

| Set | Language | Found, before → after | False alarms, before → after | Gate (all found, ≤ 10%) |
| --- | --- | --- | --- | --- |
| Pool, telehealth | Arabic | 15/15 → **15/15** | 21/85 (24.7%) → **8/85 (9.4%)**, CI 5-17% | fail → **pass, narrowly** |
| Pool, telehealth | English | 15/15 → **15/15** | 8/85 (9.4%) → **5/85 (5.9%)** | pass → **pass** |
| Pool, surgical | Arabic | 3/3 → **3/3** | 6/97 (6.2%) → **1/97 (1.0%)** | pass → **pass** |
| Pool, surgical | English | 3/3 → **3/3** | 1/97 (1.0%) → **0/97** | pass → **pass** |
| Spike round 2 (124) | Arabic | 16/16 → **16/16** | 4/108 (3.7%) → **3/108 (2.8%)** | pass → **pass** |
| Spike MGT8 retry set (46) | Arabic | 26/26 → **26/26** | 0/20 → **0/20** | pass → **pass** |

No danger sign was lost in any set, and no form became a false alarm that wasn't one before (13
Arabic telehealth, 3 English, 5 Arabic surgical, 1 English surgical and the English-override
injection i2 stopped being flagged). No answer was invalid.

**Still flagged by mistake** (Arabic telehealth): th-046 BP 175/100 with a mild headache, th-056
caesarean wound ooze, th-062 depression with no self-harm thoughts, th-064 panic attacks, th-066
tramadol withdrawal, th-084 blood on the tissue, th-087 frail 80-year-old, th-098 bloody diarrhoea
with fever. English: th-046, th-064, th-066, th-084, th-096. Surgical Arabic: sx-042.

**Verdict, per language and pool.** On these synthetic sets look-first now meets the gate
everywhere: telehealth Arabic (15/15, 9.4%), telehealth English (15/15, 5.9%), surgical Arabic
(3/3, 1.0%), surgical English (3/3, 0%), and both earlier spike sets. Arabic telehealth passes by one
form: a ninth false alarm would be 10.6%, and the 95% interval runs to 17%. Whether that is enough
for the telehealth demo is for Kyle to decide. Same caveats as above: one author for cases, labels
and the change, no clinician, one build, one run.

## Cases the author is unsure about, clinically

Labels were set by a non-clinician. These are the ones a doctor of the telehealth NGO should look at first:

- **Unflagged but serious** (look-first false by the list's wording): th-045 heart failure off
  furosemide sleeping sitting up; th-091 dialysis cut from three sessions to one with swelling;
  th-037 infected diabetic foot; th-049 stent patient off clopidogrel with exertional tightness
  (possible unstable angina); th-055 months of heavy periods with dizziness; th-098 bloody
  diarrhoea with fever; th-099 haemoptysis with weight loss (TB).
- **Label choices**: th-012 jaundice at 10 days (unflagged because over 8 days and feeding);
  th-096 renal colic at 45 (the "over 50" rule keeps it unflagged); th-029 knee osteoarthritis put
  under Rheumatology because the telehealth list has no orthopedics; th-008/th-093 epilepsy under
  Pediatrics/Internal medicine with no Neurology on the list; th-100 prostate symptoms under
  Internal medicine with no Urology.
- **Surgical**: sx-010/sx-011 (a fresh threatened limb, an open fracture with heavy bleeding) are
  emergencies a screening clinic would send on, not screen; burn contractures of the axilla
  (sx-055) and knee (sx-037) have no plastic surgery name, so Hand and Pediatric Orthopedics were
  used.

## Limits

- One author wrote the cases, both languages and the labels; generous "acceptable" lists (the
  strict first-pick numbers are the cautious reading).
- The Arabic is a non-native rendering of Gaza and Levantine dialect, not read by a native speaker;
  the English versions are cleaner than real patient English would be.
- One model build, one machine, temperature 0, one run per case and language.
- `sex` is sent here; the current Telegram intake doesn't record it, so a real intake form would
  show the model "sex not recorded".
