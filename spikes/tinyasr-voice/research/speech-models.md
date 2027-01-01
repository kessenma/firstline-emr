# On-device ASR research for Firstline: code-switching, Pashto/Dari/Urdu, own bilingual TinyASR

Date: 2027-01-01 (task dated 2026-12-31). Machine: Mac mini M-series, 24 GB, shared with other agents
(load average 4-57 during the runs, so every speed number below is a noisy lower bound).
Scratch: `~/.hermes/cache/scratch/voice-asr-research/` (pruned after 24 h idle). Everything needed to
re-run is copied to `~/.hermes/notes/voice-tinyasr/research-asr-data/` (scripts, tasr `main.rs` with
the new `seg`/`vadrange`/`info` modes, per-clip hypotheses `rows.jsonl.gz`, `summary.json`, `tables.md`,
hotword lists, references of the mixed and code-switch clips).

Labels: **MEASURED** = run here, command given. **READ** = taken from the URL or file given, not checked.

## 1. Bottom line

| Need | Best on-device option found | Numbers |
|---|---|---|
| English | TinyASR `en-fa` pack, lang=en (or `en-es-it-pt`) | MEASURED FLEURS WER 7.1 / 9.3 |
| Arabic | TinyASR `ar` | MEASURED 5.8 (Whisper turbo, 1.6 GB: 8.5) |
| Farsi | TinyASR `en-fa` lang=fa (or `fa`) | MEASURED 7.3 / 7.9 (Omnilingual 300M: 18-19; Whisper turbo: 25.6) |
| Urdu | TinyASR `hi-mr-ur` lang=ur | MEASURED 15.7 / CER 6.4. Runner-up: Whisper-small Urdu fine-tune (abdullah090809/whisper-small-urdu-fyp-v3d, CT2 int8 238 MB) 18.7 / CER 7.9 |
| Pashto | **Meta Omnilingual ASR CTC 300M v2, int8 ONNX (328 MB), sherpa-onnx** | MEASURED WER 44.4 / CER 17.4. Only usable-ish option; draft quality (about every second word wrong, 1 char in 6). TinyASR: 95-100. Whisper-small Pashto fine-tune: 56.7 / 35.8. Dolphin-small: 62.2 / 32.2 |
| Dari | nothing measurable: **no open Dari test set exists** (see 4.6) | record an in-house set; TinyASR `fa` and Omnilingual are the candidates |
| Turkish | TinyASR `tr-az` (spike: 6.9) | MEASURED on the mixed clips only: Turkish part 8.4 |
| Code-switch **between sentences** (staff says an English sentence, then a Farsi one) | TinyASR + app-level segmentation: Silero VAD split, tinylid per piece, one TinyASR session per piece (prototype `tasr seg`) | MEASURED with a 0.6 s pause: each part 7.6-13.8 % WER (near single-language). With no pause, a 1.5 s sliding-window tinylid split is needed: 9.5-19.4 % except Urdu (35-39 %, tinylid mislabels short Urdu stretches as English) |
| Code-switch **inside a sentence** (English terms inside Farsi/Arabic) | **No on-device model measured handles it.** TinyASR writes the English words phonetically in Persian/Arabic script (Farsi words themselves are fine: 11-14 % WER). A small English hotword list (at most ~64 phrases, score ~1.5) makes TinyASR `ar` write them in Latin (English-word recall 0 → 67 %, WER 41 → 17) but hallucinates at higher scores and barely works for `en-fa` | MEASURED on 20 real Persian-English and 20 Egyptian-Arabic-English clips |

Recommendation:
1. Keep TinyASR for en/ar/fa/tr/ur. Nothing that fits on a phone beats it in those languages.
2. Pashto: add Omnilingual CTC 300M v2 as a separate, downloaded engine (sherpa-onnx; CoreML/LiteRT
   ports also exist), labelled "draft, check every word". Mask its output vocabulary to Arabic script.
   Give Pashto a proper test with real clinic audio before promising anything.
3. Code-switching: build the app-level segment switcher (VAD + tinylid + per-segment sessions) for
   sentence-level switches; for English terms inside Farsi/Arabic sentences accept transliteration or
   use short per-note hotword lists (Arabic only), and treat a fine-tuned code-switch pack (section 5)
   as the real fix.
4. Whisper is not worth adding for these languages: tiny/base/small are far worse than TinyASR in
   ar/fa/ur, and no size writes Pashto. The vendored CTranslate2 makes it cheap (section 4.3), but the
   only Whisper that helps is an Urdu fine-tune, and it still loses to TinyASR.

## 2. What was run (method)

- Data (MEASURED, `python3 fetch_fleurs.py 20 en_us,ar_eg,fa_ir,ur_pk,ps_af,tr_tr`, the committed spike
  script): first 20 FLEURS **test** clips per language, 16 kHz.
- Synthetic code-switch clips (MEASURED, `.venv/bin/python make_mixed.py`): 10 pairs per language
  (fa, ar, ur, tr) = FLEURS English sentence + other-language sentence, order alternating, edges cut to
  Silero VAD's first/last voiced chunk (`tasr vadrange`), joined with **no pause** (gap0) or a **0.6 s
  pause** (gap600). 80 clips. Scored per part by aligning the hypothesis to the joined reference.
- Real intra-sentence code-switch (MEASURED, `.venv/bin/python fetch_cs.py 20`): first 20 clips (sorted
  by file name, >= 4 words) of the `persian_english` and `egyptian_arabic_english` splits of
  Perle-ai/ASR_Code_Switch (MIT, READ https://huggingface.co/datasets/Perle-ai/ASR_Code_Switch). Scored
  as WER over all words, WER over the non-English (non-Latin) reference words, and English-word recall
  (Latin reference words output exactly).
- Normalisation (`asrlib.norm`): NFKC, lowercase, Arabic/Persian digits → ASCII, diacritics and tatweel
  removed, ي/ك/ى/ة/ۀ/ہ folded to Persian forms, alef variants folded, ZWNJ removed (so میشود = می‌شود),
  punctuation removed. Slightly more lenient than the spike's, so Farsi WERs differ by ±0.6.
- Engines, all one CPU thread unless marked:
  - TinyASR (fork `kessenma/tinyasr` @ 8cdeb47, copied from `.tinyasr-build`), beam 4:
    `python3 eval_tasr.py` and `python3 eval_tasr_hot.py` (spike `tasr` CLI plus new modes, see 3.2).
  - Whisper tiny/base/small (Systran faster-whisper CT2, int8 at load, beam 5, no VAD, no previous-text):
    `.venv/bin/python eval_fw.py whisper-small models/fw-small fleurs forced` (forced = true language;
    auto = Whisper's own LID; en = forced English).
  - Whisper large-v3-turbo (deepdml/faster-whisper-large-v3-turbo-ct2, int8), **4 threads**, reference.
  - Pashto fine-tune ihanif/exp_009_small_cv24_vanilla and Urdu fine-tune
    abdullah090809/whisper-small-urdu-fyp-v3d, converted with `sh convert_ft.sh <repo> <name>`
    (ct2-transformers-converter, int8). The Pashto one outputs nothing on half the clips unless
    `without_timestamps=True` (`FW_NOTS=1`); the "-nots" rows are the fair ones.
  - sherpa-onnx 1.13 (`eval_sherpa.py`): Omnilingual CTC 300M v2 int8
    (clairemcw/omnilingual-asr-300M-ctc-v2-int8, re-quantized sherpa export), Dolphin base/small CTC int8
    (csukuangfj/sherpa-onnx-dolphin-*-ctc-multi-lang-int8-2025-04-02), Qwen3-ASR 0.6B int8
    (csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25, 2 threads).
  - Omnilingual with an Arabic-script vocabulary mask (onnxruntime, greedy CTC): `eval_omni_mask.py`.
- Scoring: `python3 score.py && python3 make_tables.py`.

Not measured: MMS-1b-all (3.9 GB download; free disk fell from 24 to 12-13 GB because of other jobs,
so per the rules all downloads were stopped and model files deleted), Whisper turbo on the real
code-switch clips and on Turkish/most Urdu mixed clips (same stop), Whisper turbo one-thread speed,
Moonshine (Arabic only; TinyASR already 5.8), NVIDIA Nemotron (over the size budget).

## 3. Code-switching with TinyASR

### 3.1 What the library does (READ, `src/session.rs`, `src/file.rs`, `src/model.rs`, `src/lid/mod.rs`, `src/context.rs` at 8cdeb47)

- One language per session, no switching: session.rs header "The language is fixed for the session: to
  change it, start another one"; `Session::new` and `Transcription::new` reject "", lists
  (`,;| +`) and unknown codes ("tinyasr recognizes in exactly one", lib.rs `one_lang`).
- How the language is used: a per-language vector is added to the encoder input (`lang_vec`,
  `encode_full`) and to the decoder output (`lang_dec`, "so the language code reaches the joiner at
  every step"), and the joiner's output rows are restricted per language to "shared block + English +
  the language's own block" (model.rs ~1711-1725; `first_block_all`=0 only in fr-de). So in the en-* packs
  (en-fa, en-es-it-pt, en-ru-uk, en-km) the non-English language is *allowed* to emit English pieces.
  `ensure_lang` can switch the decoder's language inside a search, but nothing public exposes it.
- tinylid (src/lid) is utterance-level: `detect()` hears only VAD speech and "only its first 30 s" and
  returns one language. No per-segment or per-word LID.
- Hotwords (`set_context_phrases`, context.rs): "Maximum number of extracted phrases kept:
  `MAX_PHRASES = 32`", compiled from at most 64 candidates; single-BPE-token words are dropped.
- Packs and their codes (MEASURED, `tasr info m/<pack>.tzf`): ar.tzf has ar, ar-EG, ar-Levantine,
  ar-Gulf, ar-IQ, ar-MA, ar-DZ, ar-TN, ar-LY, ar-SD, ar-YE, ar-MR; en-fa: en, fa; fa: fa; hi-mr-ur: hi,
  hi-Deva, mr, mr-Deva, ur; tr-az: tr, az; en-es-it-pt: en, es, it, pt. (ar-EG scored the same as ar
  on FLEURS ar_eg, and 1 point better on Egyptian code-switch speech.)

### 3.2 New prototype: app-level segment switching (MEASURED)

Added to the scratch copy of the spike CLI (`research-asr-data/tasr-src/main.rs`):
`tasr seg <tinylid.bin> "en=m/en-fa.tzf:en,fa=m/en-fa.tzf:fa" clip.wav --split vad|lid`
1. Silero VAD (the library's) over 32 ms chunks; a new piece at every pause >= 0.25 s.
2. `--split lid`: pieces longer than 2 s are cut where a 1.5 s / 0.5 s-hop tinylid window (majority of 3)
   changes its answer.
3. Each piece: `tinylid.detect` among the candidates, then a fresh `Transcription` in that language.
Cost: 26-50x real time on one thread here, against 30-60x for a plain session.

### 3.3 Results on the synthetic clips (MEASURED, `python3 eval_tasr.py mixed`)

WER of the English part / the other part, 10 clips each:

| TinyASR config | fa gap0 | fa gap600 | ar gap0 | ar gap600 | ur gap0 | ur gap600 | tr gap0 | tr gap600 |
|---|---|---|---|---|---|---|---|---|
| single session, other language (en-fa:fa, ar, hi-mr-ur:ur, tr-az:tr) | 100 / 6.2 | 100 / 6.7 | 100 / 9.3 | 100 / 9.3 | 100 / 22.0 | 100 / 21.6 | 91.0 / 8.4 | 91.0 / 8.4 |
| single session, English (en-fa:en for fa; en-es-it-pt:en for the rest) | 20.4 / 100 | 20.4 / 100 | 42.7 / 100 | 6.6 / 100 | 41.7 / 100 | 5.7 / 100 | 23.2 / 100 | 7.6 / 100 |
| fa single pack (fa:fa) | 78.7 / 8.5 | 73.9 / 6.2 | | | | | | |
| **seg, VAD split** | 56.9 / 12.9 | **10.4 / 7.6** | 55.9 / 10.2 | **8.5 / 9.3** | 64.0 / 15.1 | **7.6 / 13.8** | 53.6 / 10.1 | **12.8 / 10.7** |
| **seg, VAD + window-LID split** | **19.4 / 10.7** | 10.4 / 11.2 | **13.7 / 14.4** | 8.5 / 11.6 | 9.5 / 35.1 | 7.6 / 39.3 | **10.9 / 11.2** | 13.3 / 12.4 |

What comes out of a single session: the other language is **dropped** (en-fa with lang=fa simply
omits the English sentence) or turned into nonsense in the session's script (lang=en:
"The money that Bohethoi Amalioti Sosmaniest, Haloiatva Nobug metall of that." for a Farsi sentence).
The `fa` single pack sometimes keeps a few English words ("Recorded by Lord Byron."). Segment switching
fixes sentence-level switches; window LID is needed when there is no pause, and on Urdu it mislabels
1-2 s stretches as English (`seglabels.py seg-lid mixed/ur_`).

### 3.4 Results on real intra-sentence code-switching (MEASURED, `python3 eval_tasr.py cs`, `python3 eval_tasr_hot.py`)

WER all / WER non-English words / English-word recall (%), 20 clips each:

| TinyASR config | Persian-English | Egyptian Arabic-English |
|---|---|---|
| en-fa, lang=fa | 37.2 / 13.6 / 4.5 | |
| fa, lang=fa | 34.3 / 10.9 / 7.9 | |
| en-fa, lang=en | 83.2 / 100.9 / 64.0 | |
| ar / ar-EG | | 41.3 / 20.8 / 0.0 · 40.3 / 19.5 / 0.0 |
| en-es-it-pt, lang=en | | 92.6 / 100.9 / 31.2 |
| seg VAD / seg VAD+LID | 36.2 / 21.8 / 28.1 · 43.0 / 32.7 / 31.5 | 52.3 / 36.2 / 1.3 · 61.4 / 50.7 / 7.8 |
| + hotwords = the split's own English terms (42 fa / 56 ar), score 1.5 | 37.2 / 13.6 / 4.5 | **16.8 / 10.9 / 67.5** |
| same list, score 3 | 36.6 / 13.6 / 6.7 | 90.9 / 98.6 / 67.5 (hallucinated insertions) |
| same list, score 5 | 30.7 / 14.1 / 28.1 | 185.9 / 156.6 / 64.9 |
| 282-phrase list (both splits + 192 clinical terms), score 1-1.5 | 37.2 / 13.6 / 4.5 | 38.6 / 19.5 / 6.5 (list truncated to 64, 3.1) |

Typical output (en-fa lang=fa): ref "نتیجه نهایی واقعا high quality شده، این نشون‌دهنده collaboration خوب…"
→ "نتیجه نهایی واقعا های کوالیتی شده، این نشون‌دهنده کلابریشن خوب…": the English is heard correctly
but written in Persian script. ar + hotwords 1.5: "الموبايل بتاعي محتاج سوفت وير update عشان فيه bac…".
The hotword lists here are optimistic (they contain exactly the test words). For context, the best
commercial cloud system on this benchmark scores 13.2 % WER overall (READ,
https://arxiv.org/abs/2605.19069, ElevenLabs Scribe v2); none of them is offline.

## 4. Alternatives that could run on a phone

### 4.1 Results (MEASURED; commands in section 2)

FLEURS test, 20 clips per language, WER / CER (%); RTFx = audio seconds per decode second on one
thread of a loaded Mac (turbo: 4 threads, Qwen3: 2):

| engine | size on disk | en_us | ar_eg | fa_ir | ur_pk | ps_af | RTFx |
|---|---|---|---|---|---|---|---|
| TinyASR en-fa:en / en-es-it-pt:en | 35 / 37 MB | 7.1 / 4.2 · 9.3 / 5.5 | | | | | 59 / 117 |
| TinyASR ar | 48 MB | | 5.8 / 2.2 | | | | 52 |
| TinyASR en-fa:fa / fa:fa | 35 / 40 MB | | | 7.3 / 1.1 · 7.9 / 1.9 | | 99.8 / 122 (fa) | 52 / 32 |
| TinyASR hi-mr-ur:ur | 43 MB | | | | 15.7 / 6.4 | 95.2 / 76.3 | 54 |
| Whisper tiny, forced | 75 MB fp16 (~40 int8) | 12.8 / 5.6 | 56.7 / 19.5 | 86.5 / 37.8 | 62.6 / 28.1 | 105 / 109 | 13 |
| Whisper base, forced | 141 MB fp16 (~75 int8) | 10.9 / 5.3 | 41.8 / 13.4 | 86.8 / 29.6 | 49.0 / 22.0 | 99.1 / 95.0 | 8 |
| Whisper small, forced | 464 MB fp16 (~240 int8) | 6.6 / 3.3 | 22.4 / 6.8 | 51.1 / 14.3 | 35.5 / 15.6 | 92.1 / 38.2 | 2.1 |
| Whisper small Urdu FT (v3d), int8, no timestamps | 238 MB | | | | 18.7 / 7.9 | | 1.0-2.3 |
| Whisper small Pashto FT (ihanif exp_009), int8, no timestamps | 241 MB | | | | | 56.7 / 35.8 | 1.5 |
| Whisper large-v3-turbo, forced (reference) | 1.6 GB | 5.0 / 2.8 | 8.5 / 2.2 | 25.6 / 4.8 | 23.4 / 9.4 | 94.7 / 46.0 | 1.1 (4 thr) |
| Omnilingual CTC 300M v2 int8 | 328 MB | 18.9 / 7.4 | 18.2 / 5.2 | 19.0 / 4.4 | 113 / 67.1 (Devanagari) | **44.4 / 17.6** | 5.7 |
| same + Arabic-script mask | 328 MB | | 18.0 / 5.1 | 18.2 / 4.4 | 57.9 / 40.4 | **44.4 / 17.4** | 5.8 |
| Dolphin base CTC int8 | 104 MB | 99.8 (no English) | 36.7 / 12.5 | 38.0 / 10.9 | 77.2 / 51.7 | 68.0 / 30.1 | 50 |
| Dolphin small CTC int8 | 250 MB | 100 (no English) | 21.2 / 8.1 | 35.0 / 14.0 | 83.8 / 70.8 | 62.2 / 32.2 | 21 |
| Qwen3-ASR 0.6B int8 (reference, over budget) | 980 MB | **4.3 / 2.1** | 22.9 / 7.5 | 62.4 / 51.2 | 164 (Devanagari) | 162 | 5.2 (2 thr) |

Mixed clips (English part / other part WER, 10 clips; n<10 where the run was stopped):

| engine | fa gap0 | fa gap600 | ar gap0 | ar gap600 | ur gap0 | ur gap600 | tr gap0 | tr gap600 |
|---|---|---|---|---|---|---|---|---|
| Whisper tiny auto | 95.3 / 92.4 | 107.6 / 91.1 | 83.9 / 54.2 | 86.3 / 55.1 | 54.5 / 88.2 | 53.6 / 91.8 | 85.3 / 47.2 | 85.3 / 49.4 |
| Whisper base auto | 70.6 / 88.8 | 64.5 / 92.9 | 85.8 / 50.0 | 91.0 / 48.1 | 53.6 / 67.2 | 49.8 / 87.9 | 92.4 / 35.4 | 100 / 33.7 |
| Whisper small auto | 81.0 / 62.5 | 73.9 / 68.8 | 90.0 / 45.8 | 85.8 / 49.1 | 82.9 / 90.5 | 94.8 / 81.6 | 100 / 28.1 | 90.5 / 36.5 |
| Whisper turbo auto (4 thr) | 71.6 / 39.7 | 71.6 / 40.2 | 80.6 / 27.8 | 80.6 / 28.2 | 42.0 / 63.8 (n=4) | 42.0 / 64.6 (n=4) | | |
| Whisper small Urdu FT | | | | | 100 / 24.9 | 100 / 28.2 | | |
| Omnilingual 300M | 90.5 / 29.5 | 89.1 / 27.2 | 89.6 / 23.6 | 89.6 / 24.1 | 91.9 / 32.1 | 89.6 / 33.1 | 74.9 / 33.1 | 73.9 / 33.1 |
| Dolphin small | 100 / 43.3 | 100 / 50.4 | 100 / 27.8 | 100 / 19.4 | 100 / 90.2 | 100 / 80.0 | 100 / 99.4 | 100 / 99.4 |
| Qwen3-ASR 0.6B | 55.0 / 84.4 | 34.6 / 86.6 | 105.7 / 37.5 | 70.6 / 34.7 | 65.9 / 119 | 88.6 / 115 | 41.7 / 51.1 | 44.1 / 31.5 |
| TinyASR seg VAD+LID (3.3) | 19.4 / 10.7 | 10.4 / 11.2 | 13.7 / 14.4 | 8.5 / 11.6 | 9.5 / 35.1 | 7.6 / 39.3 | 10.9 / 11.2 | 13.3 / 12.4 |

Real code-switch clips (WER all / non-English words / English recall): Whisper small auto
71.8 / 71.4 / 29.2 (fa-en) and 75.8 / 66.1 / 3.9 (ar-en); Whisper base auto 99.0 / 102.7 / 24.7 and
89.6 / 85.5 / 7.8; Omnilingual 66.0 / 53.2 / 2.2 and 67.1 / 55.7 / 0.0; Dolphin small 64.7 / 50.5 / 0 and
87.6 / 83.3 / 0; Qwen3 83.8 / 87.7 / 28.1 and 71.5 / 63.8 / 6.5. All worse than TinyASR (3.4).
Whisper (all sizes) in auto mode picks one language per 30 s window and translates or transliterates
the rest; it is not a code-switching model either.

### 4.2 Candidate catalogue

| model | languages of ours | code-switching | size (int8) | licence | phone runtime | verdict |
|---|---|---|---|---|---|---|
| TinyASR (Telegram) | en, ar (+11 dialect codes), fa, tr, ur, hi, tg, ku; no ps, no Dari code | no (3) | 30-48 MB per pack | Apache-2.0 (READ repo README) | Rust + C API, in the branch already | keep |
| Whisper tiny/base/small | all nominally; Pashto never written as Pashto (READ arXiv 2604.04598: "No Whisper model produces Pashto-script output in more than 0.8 % of utterances") | weak (4.1) | 40 / 75 / 240 MB | MIT | CTranslate2 (iOS lib already vendored, 4.3), whisper.cpp (MIT) | not worth it except as Urdu backup |
| Whisper large-v3-turbo | as above | weak | ~800 MB int8 | MIT | too big/slow for phones in a clinic | reference only |
| Whisper-small Urdu FT (abdullah090809 v3d) | ur | no (English part dropped) | 238 MB | Apache-2.0 (READ HF licence tag via `lic.py`) | CT2 / whisper.cpp | Urdu backup only |
| Whisper-small Pashto FT (ihanif exp_009) | ps | no | 241 MB | Apache-2.0 (READ HF licence tag) | CT2 / whisper.cpp | worse than Omnilingual |
| Omnilingual ASR CTC 300M v2 (Meta) | 1600+ incl. ps (pbt/pbu/pst), fa, ar, ur, en, tr | no; CTC without language conditioning, so it writes Urdu in Devanagari half the time unless masked | 328 MB | Apache-2.0 (READ clairemcw model card; facebookresearch/omnilingual-asr) | sherpa-onnx (iOS/Android), CoreML INT8 (aufklarer/Omnilingual-ASR-CTC-300M-CoreML-INT8) and LiteRT INT8 (soniqo/Omnilingual-ASR-CTC-300M-LiteRT-INT8) ports on HF (READ, HF search, not tried) | **Pashto engine** |
| Omnilingual CTC 1B / LLM 300M-7B | same | LLM versions take a language | 1 GB+ | Apache-2.0 | too big | not measured |
| MMS-1b-all (Meta), pus adapter | ps, fa, ur, ar, en (adapters) | no | 3.9 GB fp32 | CC-BY-NC 4.0 (READ HF licence tag: non-commercial) | too big | not measured (disk) |
| Dolphin base/small (DataoceanAI) | ar, fa, ur, ps, hi…; **no English** (READ languages.md) | no | 104 / 250 MB | Apache-2.0 | sherpa-onnx | no: worse than Omnilingual on ps, no English |
| Qwen3-ASR 0.6B | en, ar, fa, tr, hi; no ur, ps | some (English part 35-55 % on fa-en) | 980 MB int8 | Apache-2.0 (READ) | sherpa-onnx | too big, and int8 Farsi is 62 % WER |
| Moonshine tiny/small streaming | en, ar (tiny 34M, 15.5 % READ), es, de…; no fa/ur/ps/tr | no | 30-120 MB | MIT for the streaming models (READ moonshine-voice docs) | own ORT runtime, sherpa-onnx | no gain over TinyASR ar |
| NVIDIA Nemotron 3.5 ASR streaming 0.6B | 28 langs incl. en, ar, tr, hi; no fa/ur/ps | unknown | 684 MB | OpenMDW-1.1 | sherpa-onnx | over budget, not measured (READ https://wmkeyboard.app/tools/sherpa/) |
| "Nemotron Farsi streaming" (mehdi-hf) | fa | unknown | 668 MB | OpenMDW-1.1 | sherpa-onnx | over budget; TinyASR fa already 7 % |
| Pashto w2v-BERT2 / XLS-R fine-tunes (ihanif/pashto-asr-v3, w2v-bert2-pashto-augmented) | ps | no | 600M params (2.4 GB fp32) / 300M | see cards | CT2 has wav2vec2bert support | READ FLEURS 35 % WER (arXiv 2604.04598) = best published, not measured (disk) |
| BuzzASR/pashto (whisper-large-v3 FT) | ps | no | 2B params | see card | too big | READ FLEURS 47.9 WER / 19.1 CER |

### 4.3 Runtime notes (READ, firstline-emr worktree feat/tinyasr-voice)

- iOS vendors CTranslate2 4.5.0 as an xcframework (`apps/mobile/ios/CTranslate2/`, 13 MB framework,
  `scripts/build-ct2-ios.sh`, used by `ios/FajrEMR/CTranslate2Bridge.mm` for translation). Its headers
  include `models/whisper.h`, `models/wav2vec2.h`, `models/wav2vec2bert.h`, so Whisper (and wav2vec2-style
  CTC models) can run through the same library; the app would still need a log-mel front end (CT2 takes
  features, not audio). Android has no CTranslate2 in this branch (only the TinyASR JNI module).
- sherpa-onnx (Apache-2.0) runs Omnilingual, Dolphin, Qwen3-ASR, Moonshine, Whisper, Zipformer on
  iOS/Android with ONNX Runtime (~33 MB per READ wmkeyboard page). It would be a second native runtime.

### 4.4 Speed (MEASURED, one thread, loaded Mac; lower bounds)

TinyASR 30-117x real time; Dolphin base ~50x, small ~21x; Whisper tiny 8-25x, base 5-10x, small
1.5-3x; Omnilingual 300M 3.5-7.5x; Qwen3 0.6B (2 threads) 2.4-8x; Whisper turbo (4 threads) ~1x.
The spike measured TinyASR at 40-140x on this Mac and 50-55x on a Pixel 9a (both one thread, files),
so expect a phone near the low end of the Mac numbers: Omnilingual 300M at roughly 3-5x real time on
one core, fine for short notes; use 2-4 threads for long ones. Not measured on a phone.

### 4.5 Pashto specifics

- MEASURED: Omnilingual 300M 44.4 WER / 17.4 CER; Whisper-small Pashto FT 56.7 / 35.8; Dolphin small
  62.2 / 32.2, base 68.0 / 30.1; TinyASR fa/ur packs 95-100; Whisper turbo 94.7 (writes Persian/Urdu).
- READ (https://arxiv.org/abs/2612.20675): FLEURS ranking does not hold on unscripted Pashto; 18-33 % of
  the strongest systems' substitutions are one of Pashto's five yeh letters, and about a third of
  those are spelling errors in the references. So WER overstates errors somewhat; real clinic speech
  will be worse than FLEURS read speech.
- FLEURS is in-domain for Omnilingual and MMS (both trained on FLEURS train, READ same paper); our
  20 clips are from the test split.

### 4.6 Dari

No open Dari speech test set was found: FLEURS has none; the Omnilingual ASR corpus has only Pashto
(pbt/pbu/pst) among Afghan languages (MEASURED, `ls_cfg.py facebook/omnilingual-asr-corpus`);
HF dataset search for "dari"/"afghan"/"prs" finds only a commercial sample
(Nexdata/Dari_Conversational_Speech_Data_by_Telephone) (MEASURED, `ls_datasets.py dari`). Dari is
written like Persian, so TinyASR `fa` and Omnilingual are the candidates, untested. Recording 30-50
short Dari clinical sentences from staff would settle it.

## 5. A bilingual TinyASR of our own

What is published (READ https://huggingface.co/TelegramMessenger/TinyASR, `train/README.md`,
`checkpoints/README.md`, `train/recipes/zapformer_c6.json`, `train/finetune.sh`):
- `train/`: data prep to Lhotse cuts (`prepare_cuts.py`), SentencePiece tokenizer per language block,
  training from scratch (`run.py`, example `--end-step 16000`), fine-tuning (`finetune.sh`, default steps
  1000 → 6000 with 1500 cooldown), checkpoint averaging, INT4 QAT (`qat_and_export.sh`, 1500 steps), and
  exporters to `.tzf.gz`. Needs Linux + NVIDIA CUDA, PyTorch, k2, upstream icefall.
- Float32 checkpoints for all 38 packs + tinylid + tinypar: originals for en-fa (Zipformer, 247 MB
  fp32 ≈ 62M params), fa (Zapformer, 258 MB), en-es-it-pt; only dequantized ones for ar, hi-mr-ur, tr-az
  (fine-tune with `--partial-init`).
- Licence: Apache-2.0 for code, packs and checkpoints. Data: "trained primarily on YODAS v3"; **no
  per-pack data list, hours or mixture weights are published.** YODAS v3 has `fa` and `ps` folders
  (READ espnet/yodas3 README; hours per language not given in the lines I read).
- Architecture fact that matters (READ model.rs): in the en-* packs the non-English language can
  already emit English tokens. A code-switch fine-tune of en-fa therefore needs no vocabulary change,
  only training data whose Farsi transcripts contain English words in Latin script.

Estimates (my judgement, not measured):
- **Farsi-English (or Arabic-English) code-switch fine-tune of an existing pack: realistic, and the
  obstacle is data, not compute.** Fine-tune 5-6k steps on one 24-80 GB GPU: roughly 4-12 GPU-hours,
  plus QAT/export ~2 h; cloud cost under ~$50 per run. Data needed: tens of hours (guess 20-100 h) of
  speech with code-switched transcripts, mixed with replay of monolingual fa/en to avoid forgetting.
  Public sources: Arabic-English: ArzEn (Egyptian, 12 h incl. 5.6 h train, CC BY-SA 4.0, READ
  marioraafat10/arzen-clean), Mixat (Emirati, 15 h, CC BY-NC-SA 4.0). Farsi-English and Urdu-English:
  no public training corpus found; would have to be built (LLM-written clinical code-switch sentences
  read by staff or by a TTS voice, or pseudo-labelled YODAS fa audio whose transcripts contain English,
  filtered by a strong cloud model). Perle is a 300-clip test set; do not train on it. Expect several
  weeks of person-time for data and native-speaker review; the GPU part is small.
- **Pashto pack: feasible but with a modest ceiling.** Needs a new tokenizer block and joiner rows
  (copy and edit the recipe), initialising the encoder from `fa` or `en-fa`. Data: Common Voice Pashto 24
  (~113 h train+dev, READ arXiv 2604.06507), FLEURS ps train, Omnilingual corpus pbt/pbu/pst (~900
  train clips each), YODAS v3 ps (noisy captions). Compute: 1-2 GPU-days including QAT. Expected
  accuracy, by analogy with Whisper-small fine-tuned on the same CV data (READ: 24.9 % WER on CV,
  ~35-57 % on FLEURS): roughly 30-45 % FLEURS WER at 30-40 MB, i.e. Omnilingual-level accuracy at a
  tenth of the size and 10x the speed. Worth doing only if Pashto dictation is a real priority.
- **Dari**: nothing to train or test on publicly; not realistic without collecting data.
- **From scratch multilingual**: not realistic for us (the packs were trained on an unpublished YODAS
  mixture of thousands of hours).

## 6. Caveats

- 20 clips per language and 10 per mixed cell: good for ranking and spotting failure modes, ±3-5 WER
  points of noise. FLEURS is read, clean speech; clinic audio will be worse.
- Speed numbers are from a heavily shared machine (load average up to 57).
- The hotword-list results use the exact English words of the test clips: an upper bound.
- Synthetic clips join two different speakers; real switches within one speaker may be easier for LID.
- Dolphin was run without a language hint (sherpa-onnx auto); Dolphin with `lang_sym` in its own
  Python package might do better on Urdu.

## 7. Re-running

```sh
S=~/.hermes/cache/scratch/voice-asr-research; D=~/.hermes/notes/voice-tinyasr/research-asr-data
mkdir -p $S && cp $D/scripts/* $S/ && cd $S
# tinyasr copy + models, as in spikes/tinyasr-voice/README.md; tasr with the new modes:
cp -r <worktree>/spikes/tinyasr-voice/tasr . && cp $D/tasr-src/main.rs tasr/src/ && (cd tasr && cargo build --release)
uv venv -p 3.11 .venv && uv pip install -p .venv/bin/python faster-whisper sherpa-onnx soundfile numpy huggingface_hub onnxruntime torch transformers
python3 fetch_fleurs.py 20 en_us,ar_eg,fa_ir,ur_pk,ps_af,tr_tr
.venv/bin/python make_mixed.py && .venv/bin/python fetch_cs.py 20 && python3 make_hot.py
python3 eval_tasr.py && python3 eval_tasr_hot.py
sh run_chain1.sh; sh run_chain2b.sh            # Whisper, Omnilingual, Dolphin, fine-tunes, Qwen3, turbo
python3 score.py && python3 make_tables.py      # tables.md
```
