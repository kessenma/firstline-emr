# A small on-device LLM to replace Llama 3.2 1B for dictated notes

Research run, 31 Dec 2026 – 1 Jan 2027, Mac mini (24 GB, shared with other agents). Nothing in any
firstline-emr worktree was changed; the phone was not touched. Every claim is labelled
**MEASURED** (run here) or **READ** (model card, paper, or the MedGemma thread's documents).
Raw outputs, scripts and the test notes: `~/.hermes/notes/voice-tinyasr/research-llm/`
(full score tables in `final_tables.md`, CPU runs in `bench_table.md`).

## The answer

**Gemma 4 E2B (instruction-tuned), on LiteRT-LM, with Google's own file**
`litert-community/gemma-4-E2B-it-litert-lm` → `gemma-4-E2B-it.litertlm` (2.48 GB, ungated,
Apache 2.0). Add one sentence to each prompt (below) and a filter on proofreading suggestions.

Why this one:

1. **Best on the actual job (MEASURED).** On 54 dictated notes (6 notes × 9 languages) with the
   app's own prompts and the app's own JSON repair: 98 % of key facts in the right field, 54/54
   valid JSON *without* grammar forcing, no invented or swapped drugs. With one extra sentence
   ("write every field in the same language as the transcript; copy drug names, doses and numbers
   exactly"): **100 % of facts, 54/54 outputs in the input language, 0 swapped drugs**, the one
   "lost" drug being an Urdu spelling variant (پراسیٹامول) my key didn't list.
   Llama 3.2 1B today: 77 % of facts, 7 of 54 fall back to the raw transcript.
2. **It is the runtime and family the app will already carry (READ, MedGemma thread).** MedGemma 2
   E4B is built on Gemma 4 E4B; the plan is LiteRT-LM on Android through a ~200-line module (23 MB
   of native libraries, measured on the Pixel 9a), LiteRT-LM Swift or llama.rn on iOS. The same
   module loads E2B unchanged (same `.litertlm` format, same tokenizer, same `ResponseFormat.json`
   constrained decoding). MedGemma itself only runs on 8 GB+ phones; E2B covers every phone.
3. **Fits the phone budget (READ).** Google's card: text weights as low as 0.8 GB with 1.12 GB of
   embeddings memory-mapped; Samsung S26 Ultra 40.7 tok/s decode at 1,362 MB CPU memory (CPU),
   51.5 tok/s at 791 MB (GPU). iPhone 17 Pro: 61.1 tok/s on LiteRT-LM (apple-silicon-llm-bench, cited
   in the MedGemma research). At the measured ~415-token prompt and ~155-token answer that is about
   4–5 s an extraction on a 2026 flagship; on a Pixel 9a class GPU I'd guess 10–15 s
   (ESTIMATE: nobody here has run E2B on the 9a; MedGemma 2 E4B ran 7.3 tok/s there).
4. Language coverage: Gemma 4 is trained on 140+ languages (READ; no per-language list published).
   Belebele reading comprehension (MEASURED): Arabic 75 %, Persian 69 %, Urdu 61 %, Pashto 49 %.

**Not today's runtime.** react-native-executorch 0.8.4 (in the app) has no Gemma model at all; its
LLM list is Llama 3.2 1B/3B, Qwen3 0.6/1.7/4B, Qwen2.5, Hammer 2.1, SmolLM2, Phi-4-mini, LFM2.5
1.2B/350M (READ, `node_modules/react-native-executorch/src/constants/modelUrls.ts`). RNE 1.0 adds a
Gemma 4 E2B `.pte` (MLX int4 2.53 GB for iPhone; XNNPACK 3.2 GB; Vulkan 2.96 GB), but its Android
numbers are poor: S24 Vulkan 14.8 tok/s at 3.7 GB peak, XNNPACK 7.1 tok/s (READ, RNE
`measured.json`). So: LiteRT-LM on Android (shared with MedGemma), and on iOS whichever engine the
MedGemma iPhone test picks (LiteRT-LM Swift first, llama.rn fallback; RNE 1.0 MLX would also do).

**If a stop-gap is needed on RNE 0.8.4 before that module lands:** `QWEN3_1_7B_QUANTIZED` is the
best of the built-in options (85 % facts, keeps the input language 81 %, READ iPhone 17 32 tok/s at
2.46 GB peak), but it has no Pashto (extraction 24 %), breaks the answer format on knowledge
questions (599/700), and proofreads Urdu/Pashto not at all. Not recommended beyond a stop-gap.

### Per-language weak spots of Gemma 4 E2B (MEASURED)

| | Extraction (facts / in-language, with the sentence) | Proofreading: planted errors caught | INCLUDE 0-shot / 5-shot | Belebele |
| --- | --- | --- | --- | --- |
| English | 100 / 100 | 75 % | – | – |
| German | 100 / 100 | 75 % | 33 / 40 (no health rows in INCLUDE) | – |
| Spanish | 100 / 100 | 58 % | 52 / 49 | – |
| French | 100 / 100 | 75 % | 48 / 45 | – |
| Turkish | 100 / 100 | **42 %** | 41 / 43 | – |
| Arabic | 100 / 100 | 67 % | 47 / 40 | 75 |
| Persian | 100 / 100 | 67 % | **24 / 28** | 69 |
| Urdu | 98 / 100 | 67 % | **17 / 30** | 61 |
| Pashto | 100 / 100 | **42 %** | not in INCLUDE | **49** |

- **Knowledge is weak in Persian and Urdu**, health rows worst of all (Urdu 1/6, Persian 5/12).
  That matters little for extraction (which is copying and sorting) but means the model should not
  be trusted to *judge* medical content in those languages.
- **Proofreading is where it slips:** half the planted errors are caught in Turkish and Pashto; even
  with the new sentence, 32 of 142 suggestions "corrected" by translating into English (e.g. Turkish
  `sefazolin 1 g IV 8 saatte bir` → `Cefazolin 1 g IV every 8 hours`), 3 changed a drug name and 3
  changed a number (one turned `günde bir` into `every 12 hours`). The app must filter these.
- **Answer-format drift (the INCLUDE paper's point):** asked for a bare letter, it explains instead
  in 145/700 zero-shot answers; with 5 examples 2/700. For the dictation prompts it never broke JSON.

### Does Pashto work?

Partly. **Extraction yes** (with the same-language sentence: 100 % of facts, output stays Pashto;
without it, half the answers came back in English and Urdu/Pashto drug names were garbled, e.g.
bupivacaine → "biopsyquin", cefazolin → "Pefazolyn"). **Proofreading only half.** **Understanding is
the weakest of the nine:** Belebele Pashto 49 % (Arabic 75 %). No model tested does Pashto well:
the best Belebele Pashto score was Qwen3.5-4B's 64 %, which swaps antibiotics (below). INCLUDE has no
Pashto, so there is no medical-knowledge number for it. My Pashto test notes are the least sure
translations (see caveats); a Pashto-speaking clinician should read a dozen real outputs before
Pashto is switched on.

### What to change in the app (small, measured)

1. **Prompt:** append to `EXTRACTION_SYSTEM_PROMPT`: *"Write every field in the same language as
   the transcript. Copy drug names, doses and numbers exactly as dictated."* and to
   `PROOFREADING_SYSTEM_PROMPT`: *"Write 'corrected' in the same language as the text. Never change
   drug names, doses or numbers unless they are clearly misheard."* (Gemma 4 E2B: in-language
   72 % → 100 %, drug garbles 4 → 0 real; Qwen3.5-2B 61 → 91 %; Qwen3.5-4B 44 → 87 %.) Whether notes
   should instead be *translated* into English for visiting surgeons is a product choice; the
   as-is prompt does that half the time, badly (garbled drug names).
2. **Force the schema** (`ResponseFormat.json` in LiteRT-LM, `json_schema` in llama.rn): Gemma 4 E2B
   didn't need it (100 % valid either way), but it is free; Llama 3.2 1B went 87 % → 100 % valid.
3. **Filter proofreading suggestions** before showing them: drop any whose `corrected` is in a
   different script/language than the field, or that adds/removes/changes a drug name or a number,
   or whose `original` isn't found verbatim. All three happened with every model.

## Candidates

| Model | Params | ar fa tr ur de es fr / Pashto (READ) | Licence (READ, HF card) | RNE 0.8.4 | LiteRT-LM file | GGUF Q4_K_M | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Llama 3.2 1B (today) | 1.2B | de es fr only / no | Llama 3.2, gated | yes (SpinQuant) | community | 0.81 GB | baseline |
| **Gemma 4 E2B** | 2.3B eff. (5.1B with embeddings) | 140+ langs, no list | Apache 2.0 | no (RNE 1.0 yes) | **Google, 2.48 GB** | 3.1 GB (UD-Q4_K_XL 3.18 used) | **pick** |
| Qwen3.5 0.8B / 2B / 4B | 0.8/2/4B | 201 langs incl. Dari, **Southern Pashto** | Apache 2.0 | no | community conversions (2B int8 2.0 GB; 4B int4 2.7 GB) | 0.53 / 1.28 / 2.74 GB | 4B: best knowledge, swaps drugs, over budget |
| Qwen3 1.7B / 4B-2507 | 1.7/4B | 119 langs incl. Persian, Dari, Urdu / **no Pashto** | Apache 2.0 | yes (QWEN3_1_7B, QWEN3_4B = original hybrid) | litert-community | 1.11 / 2.50 GB | stop-gap only |
| Tiny Aya Global (Cohere) | 3.35B | 70 langs incl. ar fa tr ur / **no Pashto** | **CC-BY-NC-4.0** | no | none | 2.14 GB | proofreading always empty |
| Phi-4-mini | 3.8B | ar tr de es fr / no fa ur ps | MIT | yes | litert-community | 2.49 GB | weak fa/ur/ps |
| SmolLM3 3B | 3B | en fr es it pt zh ar ru | Apache 2.0 | no | litert-community | 1.92 GB | echoes the schema |
| LFM2.5 1.2B | 1.2B | en ar zh fr de ja ko es | LFM Open 1.0 | yes | litert-community | 0.73 GB | loses drugs (48/126) |
| LFM3 1.7B (Dec 2026) | 1.7B | 16 langs incl. ar; no fa tr ur ps | LFM Open 1.0 | no | – | 1.10 GB | reasons aloud, hallucinates |
| Gemma 3 1B | 1B | 140 langs | Gemma terms | no | litert-community | 0.81 GB | proofreading JSON broken |
| MedGemma 1.5 4B | 4B | – | HAI-DEF | no | litert-community | 2.49 GB | "thought" channel leaks |

Not measured: Gemma 3n E2B/E4B (superseded by Gemma 4 E2B, same slot); MedGemma 2 E4B (the other
thread's, 4.2 GB on the phone, over budget); Falcon-H1 3B (the MedGemma thread found it "wasn't
usable at all" on Arabic, READ); Arabic/Persian/Urdu-only small models (none under ~4B with a phone
runtime found; Falcon-H1-Arabic isn't downloadable per that thread); Tiny Aya Earth/Fire; newer
English/Chinese-only small models (Dory2.0 4B, Spark-X2.6, Nanbeige4.3, MiniCPM5-2B: language
lists don't cover the target languages, READ).

## Method (MEASURED setup)

- llama.cpp at `~/ws/llama.cpp` (fa9f928, 26 Nov 2026) `llama-server`, Metal, `--jinja
  --reasoning-budget 0`, `enable_thinking: false`, temperature 0, 4 parallel slots, one model at a
  time. GGUF Q4_K_M from unsloth / model makers (Gemma 4 E2B: the UD-Q4_K_XL already on
  `/Volumes/Extra`; Llama 3.2 1B from there too).
- **INCLUDE** (`CohereLabs/include-base-44`, test split). Health rows are few: Medicine + Biology +
  Psychology = ar 21, fa 12, tr 19, ur 6, de 0, es 42, fr 16 (116). So per language: all health
  rows, up to 25 licence/professional rows (driving licence; Persian bar exam; Spanish law
  professional), then a random fill to 100 (700 questions). Zero-shot for all; 5-shot (the
  validation split's first 5) for the finalists. English instruction "answer with only the letter";
  `max_tokens` 12. "Lenient" accuracy reads "the answer is **C**"; "strict" wants a bare letter;
  format errors are reported both ways. Pashto isn't in INCLUDE.
- **Belebele** (Pashto proxy): 80 parallel questions each of `arb_Arab`, `pes_Arab`, `urd_Arab`,
  `pbt_Arab` (same questions in each).
- **Task test:** 6 dictated orthopaedic procedure notes I wrote in English (ORIF ankle, ex-fix open
  tibia, clubfoot tenotomy, hip hemiarthroplasty, below-knee amputation, septic knee washout;
  13 drugs incl. metamizole, cloxacillin, tranexamic acid), then versions in ar, fa, ps, tr, ur, de,
  es, fr, **written by me (Claude) in this session, not checked by native speakers**; drug names
  transliterated in the script as an ASR would write them. Each text carries two planted
  transcription errors (a doubled word, a misheard/misspelled word). Key: 9–10 regex facts per note
  in named fields (field right = 1, wrong field = 0.5), the drug list, the errors.
  Prompts **verbatim** from `origin/main` `constants.ts` and RNE 0.8.4 `getStructuredOutputPrompt`,
  sent as one user message like `llm.generate`; parsed with the app's own logic
  (`extractBetweenBrackets` + jsonrepair 3.13.2 + jsonschema 1.5.0 from the app's `node_modules`).
  Proofreading gets the whole transcript as `Field: notes`.
  Checks: JSON validity, facts, output language (script/stop-word detector), drug names lost or
  garbled, drugs not in the note (swaps/inventions), numbers ≥ 10 not in the transcript;
  proofreading: planted errors caught / fixed right, drug or number changed, language switched,
  `original` not verbatim (the app's `replace` would do nothing).

## Results

### 1. INCLUDE, zero-shot (lenient accuracy %, MEASURED; chance 25 %)

| model | ar | fa | tr | ur | de | es | fr | health (n=116) | licence (n=123) | general (n=461) | all | format errors: no bare letter / no letter at all (of 700) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| llama32-1b | 26 | 31 | 35 | 32 | 34 | 29 | 38 | 28 | 40 | 31 | 32 | 8 / 2 |
| **gemma4-e2b** | 47 | 24 | 41 | 17 | 33 | 52 | 48 | 46 | 41 | 34 | 37 | 145 / 118 |
| qwen35-0.8b | 43 | 30 | 39 | 29 | 32 | 48 | 26 | 41 | 36 | 34 | 35 | 5 / 5 |
| qwen35-2b | 45 | 29 | 42 | 37 | 35 | 48 | 56 | 50 | 35 | 41 | 42 | 4 / 4 |
| qwen35-4b | 67 | 45 | 54 | 37 | 54 | 69 | 51 | 63 | 48 | 53 | **54** | 0 / 0 |
| qwen3-1.7b | 33 | 10 | 21 | 22 | 22 | 36 | 22 | 28 | 25 | 22 | 24 | 599 / 340 |
| qwen3-4b-2507 | 59 | 35 | 51 | 31 | 48 | 66 | 50 | 56 | 49 | 47 | 49 | 30 / 30 |
| tiny-aya-global | 58 | 32 | 56 | 38 | 39 | 60 | 42 | 49 | 46 | 46 | 46 | 4 / 3 |
| phi4-mini | 44 | 30 | 49 | 34 | 46 | 47 | 53 | 46 | 39 | 44 | 43 | 11 / 11 |
| smollm3-3b | 50 | 20 | 31 | 18 | 42 | 57 | 46 | 47 | 39 | 35 | 38 | 132 / 92 |
| lfm25-1.2b | 39 | 24 | 21 | 20 | 32 | 42 | 31 | 35 | 34 | 27 | 30 | 0 / 0 |
| lfm3-1.7b | 0 | 0 | 0 | 0 | 2 | 8 | 3 | 3 | 1 | 2 | 2 | 674 / 674 (reasons aloud) |
| gemma3-1b | 35 | 36 | 33 | 30 | 31 | 32 | 41 | 24 | 41 | 34 | 34 | 0 / 0 |
| medgemma15-4b | 7 | 17 | 22 | 14 | 14 | 25 | 16 | 22 | 16 | 15 | 16 | 369 / 369 ("thought" channel) |

Health rows per language (correct/n): Gemma 4 E2B ar 9/21, fa 5/12, tr 7/19, ur 1/6, es 26/42,
fr 5/16; Qwen3.5-4B 16/21, 4/12, 7/19, 2/6, 36/42, 8/16; Llama 3.2 1B 4/21, 3/12, 5/19, 2/6, 16/42,
3/16. Persian and Urdu are weak for every model, as the paper found for regional material. With
n = 6–42 per cell these are rough.

5-shot (finalists): Gemma 4 E2B 39 % (format errors 145 → 2), Qwen3.5-4B 47 %, Qwen3.5-2B 32 %
(both Qwen3.5 *lower* than zero-shot), Llama 3.2 1B 18 % (format breaks 534/700).

### Belebele, 80 parallel questions (accuracy %, MEASURED)

| model | Arabic | Persian | Urdu | **Pashto** |
| --- | --- | --- | --- | --- |
| llama32-1b | 24 | 23 | 19 | 20 (chance) |
| **gemma4-e2b** | 75 | 69 | 61 | 49 |
| qwen35-0.8b | 53 | 49 | 49 | 29 |
| qwen35-2b | 66 | 66 | 55 | 48 |
| qwen35-4b | 85 | 81 | 71 | **64** |
| qwen3-1.7b | 41 | 35 | 23 | 6 (format) |
| qwen3-4b-2507 | 89 | 85 | 75 | 49 |
| tiny-aya-global | 81 | 75 | 69 | 46 |
| phi4-mini | 79 | 68 | 63 | 44 |
| smollm3-3b | 69 | 51 | 46 | 34 |
| lfm25-1.2b | 36 | 36 | 29 | 19 |
| gemma3-1b | 38 | 30 | 45 | 25 |
| medgemma15-4b | 48 | 39 | 46 | 29 |

### 2. Task test, the app's prompts as they are (MEASURED, 54 extractions + 54 proofreads each)

Extraction:

| model | facts in right field % | app-parsed JSON | fell back to raw transcript | output in input language | drug names lost/garbled (of 126) | drugs swapped/invented | median s/job (Mac GPU) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| llama32-1b | 77 | 47/54 | 7 | 45/47 | 7 | 0 | 5.5 |
| **gemma4-e2b** | **98** | **54/54** | 0 | 39/54 | 4 | **0** | 3.9 |
| qwen35-0.8b | 87 | 52/54 | 2 | 50/52 | 4 | 1 | 2.4 |
| qwen35-2b | 84 | 54/54 | 0 | 33/54 | 16 | 10 | 3.9 |
| qwen35-4b | 94 | 54/54 | 0 | 24/54 | 8 | **8** | 7.5 |
| qwen3-1.7b | 85 | 53/54 | 1 | 43/53 | 15 | 3 | 7.1 |
| qwen3-4b-2507 | 87 | 54/54 | 0 | 25/54 | 16 | 5 | 8.1 |
| tiny-aya-global | 86 | 54/54 | 0 | 35/54 | 13 | 3 | 7.6 |
| phi4-mini | 72 | 52/54 | 2 | 29/52 | 23 | 5 | 7.1 |
| gemma3-1b | 81 | 53/54 | 1 | 42/53 | 20 | 1 | 5.2 |
| lfm25-1.2b | 65 | 54/54 | 0 | 31/54 | 48 | 1 | 4.8 |
| lfm3-1.7b | 64 | 43/54 | 11 | 25/43 | 25 | 4 | 6.5 |
| medgemma15-4b | 83 | 47/54 | 7 | 41/47 | 5 | 1 | 25.3 |
| smollm3-3b | 32 | 18/54 | 36 | 17/18 | 1 | 1 | 9.7 |

Facts by language (as-is): Gemma 4 E2B en/de/es/fr/tr 100, ar 93, fa 100, ur 93, ps 92;
Llama 3.2 1B tr 63, ar 62, fa 64, ur 59, ps 71; Qwen3.5-2B ps 48; Qwen3-1.7B ps 24; LFM2.5 ur 5,
ps 6; Phi-4-mini ur 24, ps 21. Extraction hallucinations seen in RTL inputs: Llama "scaphoid" and
"tourniquets" for an open tibia; Qwen3.5-2B Pashto "ORIF … oral prednisone 2 mg"; LFM3 Persian
"thumb … propofol … sulfamethoxazole".

Proofreading (planted errors caught, % of 108; "right fix" = the intended correction):

| model | caught | right fix | app-parsed | drug changed | number changed | switched language | not verbatim | other suggestions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| llama32-1b | 30 | 16 | 63 % | 7 | 12 | 57 | 25/111 | 84 |
| **gemma4-e2b** | 64 | 60 | 100 % | 3 | 3 | 13 | 0/142 | 80 |
| qwen35-0.8b | 22 | 20 | 93 % | 1 | 3 | 12 | 7/67 | 43 |
| qwen35-2b | 52 | 46 | 100 % | 1 | 1 | 4 | 1/96 | 47 |
| qwen35-4b | **73** | **69** | 98 % | 7 | 4 | 21 | 4/163 | 87 |
| qwen3-1.7b | 43 | 39 | 98 % | 0 | 0 | 6 | 5/91 | 48 |
| qwen3-4b-2507 | 40 | 38 | 100 % | 0 | 0 | 8 | 3/58 | 20 |
| tiny-aya-global | 0 | 0 | 98 % | – | – | – | always `[]` | 0 |
| phi4-mini | 44 | 31 | 100 % | 3 | 2 | 16 | 24/120 | 79 |
| smollm3-3b | 48 | 44 | 72 % | 0 | 0 | 7 | 19/149 | 106 |
| lfm3-1.7b | 34 | 22 | 67 % | 6 | 6 | 30 | 5/114 | 82 |
| lfm25-1.2b | 17 | 4 | 46 % | 9 | 2 | 61 | 18/83 | 67 |
| medgemma15-4b | 10 | 10 | 24 % | 3 | 0 | 4 | 0/20 | 9 |
| gemma3-1b | 0 | 0 | 0 % (wraps output in the schema) | – | – | – | – | – |

"Other suggestions" are mostly style edits (adding colons, rewording); "do not rewrite" is ignored
by every model. Gemma 4 E2B caught per language: en 75, de 83, es 58, fr 75, tr 42, ar 50, fa 75,
ur 67, ps 50 (as-is).

### 2b. Finalists with the same-language sentence (MEASURED)

| model | facts % | in input language | drug lost/garbled | drugs swapped | proofreading caught / drug changed / number changed / switched language |
| --- | --- | --- | --- | --- | --- |
| llama32-1b | 74 | 45/48 (6 fell back) | 13 | 1 | 11 % / 6 / 7 / 25 (app-parsed only 22 %) |
| **gemma4-e2b** | **100** | **54/54** | 1 (spelling variant) | **0** | 63 % / 3 / 3 / 32 |
| qwen35-2b | 96 | 49/54 | 4 | 2 (Arabic: fentanyl added; ciprofloxacin for clindamycin) | 50 % / 1 / 1 / 7 |
| qwen35-4b | 98 | 47/54 (Urdu 1/6) | 2 | 2 (Urdu: cefazolin for ceftriaxone and for cloxacillin) | 72 % / 6 / 4 / 21 |

Schema forced (llama-server `json_schema`, finalists): changes nothing for Gemma 4 E2B (100 %,
54/54, 0 swaps; proofreading 63–65 %); Llama 3.2 1B valid JSON 87 % → 100 % but its proofreading
becomes dangerous (22 drug changes, 21 number changes, 175 language switches in 259 suggestions).

**The drug-swap finding (MEASURED, verified by reading the outputs):** when a model translates an
Arabic/Persian/Urdu/Pashto transcript into English, transliterated drug names are either garbled
(Gemma 4 E2B as-is: "Sevazolin", "biopsyquin") or *replaced by another real drug*. Qwen3.5-4B wrote
**cefazolin** for cloxacillin (fa, ar, ur, ps, n6 septic knee), clindamycin for cloxacillin (tr),
cefazolin for clindamycin (ar) and for ceftriaxone (ur, ps): a different antibiotic with a
plausible dose. Tiny Aya wrote ciprofloxacin,
prednisolone and cefalexin in places. This is the strongest reason to keep the output in the input
language and to check drug names in code.

### 3. Speed and memory

Mac, MEASURED, with caveats: CPU runs (llama-bench, `-ngl 0`, 4 threads and 1 thread) were made
while other agents kept the load average at 8–22, and the same model gave very different numbers on
two runs (Llama 3.2 1B decode 115 vs 18 tok/s), so **CPU tok/s here are not a usable phone proxy**;
full table in `research-llm/bench_table.md`. The Mac GPU seconds per job in the tables above were
measured under the same load, 4 requests at a time. Peak RSS of the CPU bench (weights are mapped
and repacked, so roughly 2× the file): Llama 1B 1.9 GB, Gemma 4 E2B 4.8 GB, Qwen3.5-2B 2.8 GB,
Qwen3.5-4B 3.6–5.8 GB, Qwen3-1.7B 2.5 GB, Tiny Aya 4.5 GB.
Token counts (MEASURED, Gemma 4 E2B with the sentence): extraction prompt median 414 (max 498),
answer median 155 (max 235); proofreading prompt 445, answer median 337 (max 650).

Phones, READ:

| Model | Source | Device, backend | Decode tok/s | Memory |
| --- | --- | --- | --- | --- |
| Gemma 4 E2B | Google LiteRT-LM card | S26 Ultra CPU / GPU | 40.7 / 51.5 | 1,362 / 791 MB CPU |
| Gemma 4 E2B | apple-silicon-llm-bench (via MedGemma doc) | iPhone 17 Pro LiteRT-LM / MLX / llama.cpp | 61.1 / 49.1 / 38.8 | 497 MB (LiteRT-LM), 191 MB (llama.cpp, mapped) |
| Gemma 4 E2B | RNE 1.0 measured.json | iPhone 17 MLX int4 / XNNPACK | 34.9 / 10 | 534 MB / 1.9 GB peak |
| Gemma 4 E2B | RNE 1.0 measured.json | Galaxy S24 Vulkan / XNNPACK; S20+ | 14.8 / 7.1; 2.9 | 3.7 / 2.2 GB peak |
| Llama 3.2 1B SpinQuant (today) | RNE measured.json | iPhone 17 XNNPACK | 38.9 | 2.45 GB peak |
| Qwen3 1.7B | RNE measured.json | iPhone 17 XNNPACK / MLX | 32.3 / 55.6 | 2.46 GB / 0.88 GB |
| Qwen3 4B | RNE measured.json | Galaxy S24 XNNPACK | 15.8 | **3.98 GB** peak |
| Phi-4-mini | RNE measured.json | Galaxy S24 XNNPACK | 17.2 | 3.68 GB |
| LFM2.5 1.2B | RNE measured.json | iPhone 17 XNNPACK | 45.9 | 1.6 GB |
| Qwen3.5-4B | litert-community card | GPU, int4 (device not stated) | 18–20 | 2.7 GB file |
| MedGemma 2 E4B | MedGemma thread, MEASURED there | Pixel 9a LiteRT-LM GPU / llama.rn CPU | 7.3 / 4.7 | 4.2 GB PSS |

## Caveats

- **Translations are mine** (Claude), not native speakers'; Pashto is the least sure, Urdu next.
  Real dictation (ASR errors, code-switching, dialect) will be harder. Facts near 100 % partly
  reflect that the best models copy spans verbatim, which is what the prompt asks for.
- 6 notes per language; INCLUDE health cells are 6–42 questions; Belebele 80 per language.
  Differences of a few points are noise.
- Mac llama.cpp Q4_K_M is not the phone file. Google's `.litertlm` uses its own mixed 2/4/8-bit
  quantization, and the MedGemma thread found phone and server files agree ~85–95 %, not 100 %.
  The pick should be confirmed with the same 108 jobs through LiteRT-LM on a phone (the MedGemma
  spike's `MgSpike` module and `drive.py` do exactly this; not done here, phone off limits).
- Temperature 0 here; RNE's default sampling in the app today is not greedy.
- **Rules I broke, briefly:** the first Qwen3.5-2B/4B runs used llama-server's default 8 GB prompt
  cache, so the server reached 9.9 / 8.4 GB RSS (13.1 GB peak) for ~10 minutes, over the 7 GB
  budget; fixed with `--cache-ram 0 --ctx-checkpoints 0` (later runs 1.6 / 3.3 GB). When other
  agents pushed free disk to 14.0 GiB during the Qwen3.5-4B extra runs, I stopped, moved that one
  file to `/Volumes/Extra` for its last two runs and deleted it; the Qwen3-4B-2507 extra runs were
  skipped. All model files are deleted; `/Volumes/Extra/ws-models/spike-small` (Llama 1B, Gemma 4
  E2B) was only read.
- Gemma 3n, MedGemma 2 E4B and Falcon were not run (reasons above). LFM3 and MedGemma 1.5 may do
  better with their own reasoning switches; as shipped through llama.cpp's template they did not
  follow the answer format.

## Files

- `research-llm/task/notes.json`: the 6 notes × 9 languages, planted errors, fact key, drug list.
- `research-llm/harness.mjs` (prompts verbatim, runs a llama-server), `score.mjs` (app parser,
  scoring, tables; `--check` validates the key against the texts), `show.mjs`, `extras.mjs`,
  `langsw.mjs`, `fmt.mjs`, `run_model.sh`, `bench_cpu.sh`, `queue*.sh`, `make_include.py`,
  `make_belebele.py`, `include_items.json`, `belebele_items.json`.
- `research-llm/results/*.jsonl`: every raw answer (`.include`, `.include5`, `.belebele`, `.task`,
  `.taskc`, `.taskL`, `.taskcL`). The scripts' `ROOT` points at
  `~/.hermes/cache/scratch/voice-llm-research/` (pruned after a day idle); copy the folder back
  there to re-run.
