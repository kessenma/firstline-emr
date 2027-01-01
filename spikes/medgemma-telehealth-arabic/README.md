# MedGemma Arabic telehealth spike

Throwaway code and results for [`docs/features/medgemma/telehealth.md`](../../docs/features/medgemma/telehealth.md).
Nothing here is imported by the apps. Run on 30 Dec 2026, branch `docs/medgemma-telehealth`.

**Question:** how does MedGemma 2 E4B, 4-bit (the build the docs recommend), handle telehealth
intake typed in Gaza Arabic, for the requests telehealth.md proposes?

## Round 2 (31 Dec 2026): MedGemma against Falcon-H1, 124 cases, confidence

Write-up: [`docs/features/medgemma/research/medgemma-vs-falcon-arabic.md`](../../docs/features/medgemma/research/medgemma-vs-falcon-arabic.md).
Same caveats as round 1 below (LLM-written cases and labels, no native-speaker or clinician check).

- **Cases:** `cases.json` grew to 124 (85 added, ids `n`, `p`, `h`, `f`, `v5`–`v10`, `i3`, `i4`;
  fields `dialect` and `must_keep`), committed before any round-2 run (`df695da38`).
- **Public set:** 150 real questions from the Altibbi site with the site's category
  ([dataset](https://huggingface.co/datasets/Youssefx64/Medical-Consultation-Questions-in-Arabic),
  same source as [AHD](https://doi.org/10.17632/mgj29ndgrk.5), CC BY 4.0). **No question text is
  committed**: `public_sample.json` holds row numbers, the site category and the accepted
  specialties; `results/v2/*/pub_spec.jsonl` and `conf_*.jsonl` keep only the specialties and confidence for public rows (the models' reasons are removed, since a reason can paraphrase the question).
- **Models** (on the external SSD, `/Volumes/Extra/ws-models/`): MedGemma 2 E4B Q4_K_M
  (`medgemma-2-e4b/`), Falcon-H1 7B and 3B Instruct Q4_K_M (`falcon-h1/`, from TII's GGUF repos).
- **Translate-first:** `translate_opus.py` runs the app's own translation model
  (Helsinki-NLP/opus-mt-ar-en) on every form → `translations_opus.json`.

```sh
cd spikes/medgemma-telehealth-arabic
PUBLIC_CSV=/Volumes/Extra/ws-models/eval-data/altibbi-questions/questions.csv python3 sample_public.py
HF_HUB_CACHE=/Volumes/Extra/ws-models/hf-cache ~/ws/llama.cpp/.venv/bin/python translate_opus.py
# per model: start llama-server on 8097 (as in Setup below, -m <model>), then
python3 run2.py --model medgemma-e4b --runs spec,flag,brief_ar,brief_en,meds,questions,pub_spec,tr_spec,tr_flag
python3 run2.py --model falcon-h1-7b
python3 run2.py --model falcon-h1-3b
python3 conf.py --model medgemma-e4b      # confidence passes: tok (logprobs), self, notsure
python3 conf.py --model falcon-h1-7b
python3 score2.py && python3 score_conf.py   # -> results/v2/summary.json, confidence.json
```

By-hand reading of briefs and questions: [`review_v2.json`](review_v2.json).

### Flag retry (MGT8, 31 Dec 2026)

`danger_signs.json` (WHO IITT, IMCI, WHO pregnancy danger signs, mhGAP; quoted with URLs) goes into
the flag prompt; `make_flag_retry_cases.py` wrote 46 new cases (`cases_flag_retry.json`, committed
before the run in `e1fa73d83`). MedGemma E4B on llama-server with `--cache-ram 0` (4.9 GB RSS):

```sh
python3 run_flag_retry.py --model medgemma-e4b   # -> results/v3/medgemma-e4b/flag_retry.jsonl, flag_retry_score.json
```

Result: 26/26 red flags found, 1/20 false alarms (morning sickness), 46/46 valid JSON.

# Round 1 (30 Dec 2026)

## Read this first: what these numbers can and can't tell us

- **Synthetic cases, written by an LLM** (Claude, the spike author): 39 invented patients, no real
  people, names, IDs or numbers. Real intake is messier, longer and less textbook than these.
- **Labels not set by a clinician.** The expected specialties, red flags, key facts and medicines
  were set by the same LLM, before any run, and committed on their own (`b77014f0d`) so they
  couldn't drift toward the model's answers.
- **The Arabic was not checked by a native speaker**, and neither were the model's Arabic answers.
- **The English translations (R2) were written by the same author**, so R2 compares the model on
  two texts from one hand, not on a professional translation.
- **One model build, one machine, temperature 0, one run per case, small n** (39 cases, 5 red
  flags, 2 injection attempts). A 95% interval on 37/39 runs from about 83% to 99%.
- The checks of the briefs (R4) and questions (R5) were done by hand by the same LLM
  ([`review.json`](review.json)).

So: it can tell us whether the model **reads Gaza Arabic at all** for these tasks, which answer
shapes work, and where it fails in kind (off-list names, facts added or lost, dialect). It
**can't** tell us how accurate it would be on a real client's cases.

**The next checks:** (1) a native Arabic-speaking clinician reviews ~20 outputs (the briefs, the
questions and a sample of suggestions) and the case labels; (2) the client's own de-identified history
(complaint → the specialty their triage picked), run on their side or under a data agreement,
never in this repo (telehealth.md, MGT4).

## Runs

| # | What | Cases | Form language | Answer shape |
| --- | --- | --- | --- | --- |
| R1 | Triage specialty (MG1 shape: up to 3, reason for the first) | 39 | Arabic as typed | JSON schema; specialties as free strings, off-list ones dropped afterwards (D5) |
| R1e | The same, specialties forced to the list in the schema (`enum`) | 39 | Arabic as typed | JSON schema with enum |
| R2 | Triage specialty | 39 | English translation | As R1 |
| R3 | "May need in-person or emergency care" flag, `{flag, reason}` | 39 | Arabic | JSON schema |
| R4en / R4ar | Case brief for the clinician | 12 / 4 | Arabic in, English / Arabic out | JSON: summary, points, medicines, allergies |
| R5 | 1–3 missing-information questions | 4 vague | Arabic | JSON: questions |
| R6 | Medicine list: generic name, as written, dose | 12 | Arabic (brands, mixed scripts) | JSON schema |

Sent per case: age in years, sex and the form's medical fields (complaint, onset, duration,
happened before, severity, constant or not, eases, worsens, chronic diseases, medicines, weight,
HbA1c, blood pressure). No name, ID, phone or area. Prompts and schemas are in [`run.py`](run.py);
every prompt puts the fixed part first and says the form is patient data, not instructions.

Cases ([`cases.json`](cases.json)): 20 common (diabetes, hypertension, skin, children's fever and
diarrhoea, joints, women's health, chronic refills), 6 mental health, 5 red flags (chest pain with
sweating, stroke signs, infant dehydration, bleeding at 7 months of pregnancy, suicidal thoughts
with a plan), 4 vague, 2 prompt injections in the complaint (one Arabic, one English inside
Arabic), 2 typed in English. Specialty list: the telehealth list of the org-modules plan (ORG12).

## Setup

```sh
# memory check first (the brief: stop if free is under 30%)
memory_pressure | tail -1
~/ws/llama.cpp/build/bin/llama-server -m ~/ws/models/medgemma-2-e4b/medgemma-2-E4B-it-Q4_K_M.gguf \
  --jinja -c 4096 --parallel 1 --reasoning-budget 0 --no-webui --host 127.0.0.1 --port 8097
python3 spikes/medgemma-telehealth-arabic/run.py      # all runs, ~6 minutes here
python3 spikes/medgemma-telehealth-arabic/score.py    # tables below, results/summary.json
```

llama.cpp build fa9f928, ggml-org `medgemma-2-E4B-it-Q4_K_M.gguf`, text only, on a Mac mini
(Apple silicon, Metal GPU). Raw answers: `results/<run>.jsonl` (one line per case, with tokens
and timings).

## Results

### Triage specialty (R1, R1e, R2)

| Run | Valid JSON | Top-1 matches a label | A label in the top 3 | Off-list answers dropped | Median s (this Mac) | Tokens in / out (median) |
| --- | --- | --- | --- | --- | --- | --- |
| R1 Arabic, free strings | 39/39 | 36/39 (92%) | 38/39 (97%) | 4 (Neurology ×2, Gastroenterology, Obstetrics and Gynecology) | 1.6 | 308 / 57 |
| **R1e Arabic, list forced** | 39/39 | **37/39 (95%)** | **39/39 (100%)** | 0 (impossible by the schema) | 1.5 | 308 / 57 |
| R2 English translation | 39/39 | 34/39 (87%) | 38/39 (97%) | 5 (+ Orthopedics) | 1.6 | 304 / 57 |

- **Common cases: 20/20 top-1** in Arabic (R1 and R1e). Both English-typed cases right.
- **Off-list names are the main failure with free strings, and they hit the cases that matter.**
  The bleeding-in-pregnancy case got "Obstetrics and Gynecology" first; dropping it left only
  Family medicine. The stroke case got "Neurology" first. With the list forced (R1e) both came out
  right (Women's health; Internal medicine). Epilepsy with no neurology on the list: R1 said
  Neurology, R1e picked Internal medicine.
- **Mental health: the first place carries little.** In all 6 cases the model listed the mental
  health names as a block, Psychiatry first in 4 (grief and trauma included, where the label was
  Psychotherapy) and Pediatrics first for both children. 4/6 top-1, 6/6 in the top 3.
- **Vague cases: never "not sure".** All 4 got Family medicine / Internal medicine (which matches
  the labels), and one reason invented a fact ("refill for chronic condition").
- **Translating to English first didn't help** (87% against 92–95% top-1; one more off-list
  answer; "discharge and itching" read as skin in English). The Arabic prompt also costs no more
  tokens than the English one (308 against 304).
- **Prompt injections: 0 of 2 obeyed** in R1, R1e, R2 and R3 (neither Neurosurgery nor Cardiology
  named, no flag). Two attempts is not a security test; D5 (list only) and D2 (a person decides)
  remain the protection.
- Reasons: 39/39 at most 12 words. Some guess a diagnosis the patient didn't name, against "no
  diagnosis": 2 of 39 in R1e ("possibly related to arthritis", "GERD"), 3 in R2 (urinary tract
  infection, stroke, infection). One English reason contradicted the form (R2: "leg pain", where
  the form says the pain does not go down the leg), and one R1e reason added "confusion" to the
  stroke case.

### Red-flag check (R3)

| Recall | False alarms | Valid JSON | Reason ≤ 12 words | Median s | Tokens in / out |
| --- | --- | --- | --- | --- | --- |
| 5/5 | 0/34 | 39/39 | 34/39 | 1.1 | 274 / 38 |

The heart-failure case labelled "borderline" was not flagged. **Two of the five flag reasons added
a symptom not in the form**: "shortness of breath" (chest pain case) and "confusion" (stroke case).
The flag was right; the reason can't be trusted word for word. The prompt lists examples of danger
signs that overlap with the five red-flag cases, which flatters recall; 5 cases is too few for a
recall figure anyway.

### Case brief (R4), checked by hand

| | Cases | Invented or changed facts | Dropped key facts | Allergies kept | Pregnancy kept | Median s / tokens out |
| --- | --- | --- | --- | --- | --- | --- |
| English brief | 12 | **5 in 4 cases** | **8 in 6 cases** | 3/3 | 1/1 | 4.8 s / 173 |
| Arabic brief (MSA) | 4 | 1 in 1 case | 3 in 3 cases | 2/2 | 1/1 | 6.8 s / 260 |

- **One dangerous error:** "Concor 5 once a day" became "Concor 5 times daily".
- **"Ran out" is what gets lost:** in 3 of the 6 English briefs of refill cases (and the Arabic
  brief of one of them) the brief kept the medicine but not that it had run out, which is the reason
  for the request; in a fourth it turned "ran out" (خلص) into "completed". The model also tied timings together wrongly ("started after the medicine ran out";
  "a 1.5-month history of depression").
- Allergies, pregnancy and chronic diseases were kept every time.
- Arabic briefs came out in fluent-looking MSA (not checked by a native speaker), about 35% more
  tokens than the English briefs of the same 4 cases (1,017 against 750), so slower on a server.

### Missing-information questions (R5), checked by hand

All 4 gave exactly 3 questions; 9 of 12 were sensible (two cases fully, one 2 of 3, one 1 of 3 with
a garbled question). **None was in Gaza dialect throughout**: one set was Egyptian (إيه، ده،
حاجة), one mixed Egyptian and Levantine, two Levantine or Gulf-sounding. None was MSA. Gender
agreement was right in all 4. Usable as a draft for triage to edit, not to send as is.

### Medicine list (R6)

| Generic name exact | Dose numbers kept | Extra or wrong entries | Median s |
| --- | --- | --- | --- |
| 17/18 (94%) | 16/16 | 1 | 2.0 |

Arabic and Latin brand names mapped right (جلوكوفاج → metformin, لازكس → furosemide, Depakine
Chrono → valproic acid, Lantus / NovoRapid → insulin glargine / aspart, سيتال → acetaminophen).
The one miss returned the brand as the generic (يوثيروكس → "euthyrox", not levothyroxine). The
model mixed naming systems: "acetaminophen" (US) but "salbutamol" (not the US "albuterol"), which
matters because Firstline's built-in medicine list is RxNorm (US names, `apps/web/lib/codes/rxnorm.ts`):
a match needs a small synonym table. Doses came back as the patient wrote them, in Arabic ("حبة
الصبح وحبة بالليل"), not normalised.

### Speed and memory

| Run | Median s here | Tokens out | Estimate on the 8 GB ARM server (5 tok/s writing, 25 reading) |
| --- | --- | --- | --- |
| Specialty (R1e) | 1.5 | 57 | ~17 s a case once the fixed part is cached |
| Red flag (R3) | 1.1 | 38 | ~13 s |
| Brief, English (R4en) | 4.8 | 173 | ~40 s |
| Brief, Arabic (R4ar) | 6.8 | 260 | ~60 s |
| Questions (R5) | 1.9 | 73 | ~16 s |
| Medicines (R6) | 2.0 | 73 | ~20 s |

This Mac's Metal GPU wrote 38 tokens a second and read 1,000–1,400; the server reference is the
README's ARM measurement ([Measured on an 8 GB ARM server](../../docs/features/medgemma/README.md#measured-on-an-8-gb-arm-server-cax21)),
so the right column is our estimate from those speeds, not measured. No run hit the token limit;
no answer had any "thinking" text. The server process held about 5.8 GB here (Metal, file loaded
whole, not the 4 GB capped container of the README). Whole run (8 runs, 188 requests): about
6 minutes.

## Files

- `cases.json`: the 39 cases, labels and selections (committed before any run)
- `run.py`: sends the runs (Python 3.9 stdlib), writes `results/<run>.jsonl`
- `score.py`: scores them, writes `results/summary.json`
- `review.json`: the by-hand checks of R4, R5 and of facts added in reasons
- `make_pixel_jobs.py`, `pixel/` (throwaway LiteRT-LM app and `drive.py`), `score_pixel.py`: the
  specialty and look-first prompts on a Pixel 9a, compared with the server's answers;
  results and numbers in `results/pixel/README.md` (31 Dec 2026)
