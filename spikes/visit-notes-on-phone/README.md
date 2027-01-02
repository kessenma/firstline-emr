# Spike: draft a SOAP note from a visit transcript, on the phone

Question: can MedGemma 2 E4B, running **on the phone with no connection**, turn a visit transcript
(the Patient Call note Firstline already makes) into a draft SOAP note a clinician would want to
check and publish? How long does it take, and which phones can carry it?

Run 30 Dec 2026 on the Mac mini (M-series, Metal) and Kyle's Pixel 9a (Tensor G4, 8 GB, Android 16)
over adb. Throwaway code: standard-library Python against `llama-server`. The plan built on it is
[`docs/features/medgemma/visit-notes.md`](../../docs/features/medgemma/visit-notes.md).

## What is here

| Path | What |
| --- | --- |
| `transcripts/t1…t4.json` | Four **made-up** visits (no real patients), with what the note must say and must not say |
| `run.py` | Builds the prompt, asks a `llama-server` for JSON in a fixed shape, saves the answer, timings and a score |
| `score.py` | Re-scores saved answers after an expectation changes |
| `results/` | Every answer, timing and score from the runs below |

```bash
# on the Mac (models live outside the repo)
llama-server -m medgemma-2-E4B-it-Q4_K_M.gguf -c 8192 --port 8197 --reasoning-budget 0 -ngl 99
python3 run.py --url http://127.0.0.1:8197 --label mg2-e4b-q4km-mac transcripts/*.json
# on the phone: llama.cpp built with the NDK (arm64, dotprod+i8mm, static), pushed to
# /data/local/tmp/fl-spike with the GGUF, `llama-server -t 4 -c 6144 --port 8089`, then
adb forward tcp:8089 tcp:8089 && python3 run.py --url http://127.0.0.1:8089 --label <label> transcripts/t2*.json
```

The transcripts test what goes wrong in real notes: no vitals on a video call (T1), a long visit
with side topics, a penicillin allergy and a medicine deliberately **not** started (T2), a
correction of side and of a child's dose (T3), and patient lines in Arabic with the note in
English (T4). Minutes of talk are counted at 130 words a minute. The keyword score is a guide only: I read every answer, and the findings below come
from reading them.

## Results

Times are for the whole note. "Must" = facts the note has to carry; "wrong" = a dangerous or
invented statement (a penicillin drug, the wrong side, made-up vitals).

| Model, where | T1 (3.5 min of talk) | T2 (7.5 min, the long one) | T3 (1.5 min) | T4 (Arabic, 1.7 min) | Wrong |
| --- | --- | --- | --- | --- | --- |
| **MedGemma 2 E4B** Q4_K_M, Pixel 9a CPU (llama.cpp) | 166 s | **452 s** | 104 s | not run | 0 |
| MedGemma 2 E4B Q4_K_M, Mac (Metal) | 14 s | 51 s | 15 s | 19 s | 0 |
| MedGemma 2 E4B, shorter answer format, Mac | 15 s | 29 s | 8 s | 14 s | 0 |
| **MedGemma 2 E4B** LiteRT-LM, Pixel 9a **GPU** | not run | **275 s** (+221 s first load, once) | not run | not run | 0 |
| MedGemma 2 E4B LiteRT-LM, Pixel 9a CPU | not run | 1,191 s | not run | not run | 0 |
| Gemma 4 E2B (general model), Pixel 9a CPU | not run | 189 s | not run | not run | 0, but left out the allergy |
| Gemma 4 E2B, Mac | 14 s | 27 s | 13 s | 15 s | 0 |
| Llama 3.2 1B (today's dictation model), Mac | 13 s | 13 s | 10 s | 12 s | 2, plus a made-up drug |

On the Pixel 9a (llama.cpp, 4 threads, CPU):

| | MedGemma 2 E4B Q4_K_M | MedGemma 2 E4B Q4_0 | Gemma 4 E2B |
| --- | --- | --- | --- |
| Reading the transcript (prefill) | 40–44 tokens/s | 36 tokens/s (bench) | 117 tokens/s |
| Writing the note (decode) | 6.0 tokens/s cool, **4.6** after 5 minutes warm | 6.9 tokens/s (bench) | 9.5 tokens/s |
| Memory held (RSS) | 4.1 GB (peak 5.4 GB while loading) | 5.4 GB | 3.8 GB (peak 4.7 GB) |
| Phone temperature over T2 | 24.8 → 35.5 °C | | 29.1 → 34.1 °C |

Free memory on the phone before the runs was about 3 GB of 8 GB, with Kyle's apps in the
background. Nothing was killed and the runs finished, but this is the floor.

Google's own LiteRT-LM build of MedGemma 2 (`.litertlm`, 4.69 GB) on the same Pixel:
see [LiteRT-LM on the Pixel 9a](#litert-lm-on-the-pixel-9a). Google's model card, for comparison:
iPhone 17 Pro GPU 1,433 tokens/s reading, 21.7 writing, 492 MB host memory; Galaxy S26 Ultra GPU
1,138 / 17.2; CPU 162 / 13.7 (1,024 in, 256 out; [model card](https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm),
read 30 Dec 2026, gated: accept Google's terms on Hugging Face to see it).

## Findings

1. **MedGemma 2 E4B writes a usable draft.** On all four visits it kept every key fact, the right
   side, the corrected dose and side, the allergy, "insulin not started today", the side topic
   (back pain), and made up no vital signs on the video calls. It translated the Arabic patient
   lines correctly into an English note (denied fever, Panadol, kneeling at work).
2. **What it gets wrong is leaving things out**, not inventing them: "antibiotics considered, not
   started until the photo" (T1) and "draining the knee considered, not today" (T4) were left out
   in every run, even though the instructions ask for them. Twice (T3, on the Pixel and with the
   shorter format) it left out which wrist. It sometimes keeps small talk ("a long bus trip") and once softened "less walking
   is better" into "avoid walking".
3. **Today's dictation model (Llama 3.2 1B) cannot do this.** It copies transcript lines into
   the wrong sections, repeats one line up to eleven times, invented a drug ("Bendamide") and
   copied "the right wrist, sorry, no, the left" word for word instead of writing "left".
4. **Gemma 4 E2B (a smaller general model) is not a safe stand-in.** About twice as fast, but it
   copies the doctor's words verbatim instead of writing a note, and on the Pixel it **left out the
   penicillin allergy** on the visit where the antibiotic choice depended on it.
5. **ICD-10 codes from the model can't be trusted as given.** About half didn't exist in the
   2027 list (`M54.5`, `L97.41`, `M25.51`), some existed but were wrong (`M96.1` is
   postlaminectomy syndrome, offered for a tibial nail; `L97.419` is heel and midfoot, offered for
   the big toe), and the descriptions it wrote didn't match the codes. Checking against Firstline's
   bundled list removes the made-up ones; a person still has to pick.
6. **On a mid-range phone it takes minutes, and the writing is most of it.** T2 on the Pixel
   with llama.cpp: about 40 s reading, 6.5 min writing 1,900 tokens, slowing as the phone warmed.
   With LiteRT-LM on the GPU: 9 s reading, 4.4 min writing. A shorter answer
   format (each sentence as one string ending in its line numbers) halved the writing on the Mac
   (T2: 964 tokens against 1,791) with the same facts; about 2.5 min on the Pixel GPU by that
   ratio (estimate, not run on the phone).
7. **Reused instructions are free the second time.** The server kept the instruction part between
   notes (T1 read 768 tokens on the phone against 1,063 on a cold Mac).
8. **Memory is the hard limit, not speed.** 4.1 GB held on an 8 GB phone with 3 GB free beforehand.
   Google recommends 12 GB phones for its build; iOS needs the extended virtual addressing
   entitlement for any model over about 2 GB ([react-native-litert-lm](https://www.npmjs.com/package/react-native-litert-lm)).
9. **The model file can't come from Firstline.** Google's `.litertlm` is gated on Hugging Face
   (401 without an account that accepted the terms); the `ggml-org` GGUF is open but is 5.65 GB.
   Either way the organization downloads it and accepts Google's terms. *Later (1 Jan 2027):* a
   public, ungated copy of Google's unchanged file now exists at
   `remoteHaus/medgemma-2-e4b-it-litertlm` (same sha-256 as the file measured here).

## LiteRT-LM on the Pixel 9a

Throwaway Kotlin app, `com.google.ai.edge.litertlm:litertlm-android:0.21.0` (latest on Google
Maven, 30 Dec 2026), Google's `medgemma-2-e4b-it.litertlm`, thinking off, greedy, context 8192,
run.py's instructions and JSON schema passed as a response format. Speeds from LiteRT-LM's own
benchmark stats; memory from `dumpsys meminfo` every ~3 s. Phone on charger, thermal status 0.
The app was uninstalled afterwards. Answer: `results/litert-gpu-pixel9a--t2-diabetic-foot-long.txt`.

| Run | Reading (tokens/s) | Writing (tokens/s) | T2 total | Memory (PSS) |
| --- | --- | --- | --- | --- |
| GPU (OpenCL, all layers on GPU), T2 with schema | 232 | 6.9 | 275 s (1,987 in, 1,830 out) | 4.6 GB, of which 3.6 GB graphics; 2.0 GB CPU side |
| GPU, T2 without schema | 289 | 7.1 | 157 s (1,043 out) | 4.0 GB |
| GPU, 1,024 in / 256 out | 264 | 7.1 | | 4.1 GB |
| CPU, T2 with schema | 11 | 1.7 | 1,191 s | 4.4 GB |
| CPU, 1,024 in / 256 out | 34 | 2.1 | | 3.4 GB |

- **GPU reading is 6–9× faster than llama.cpp; writing is barely faster** (7 against 6 tokens/s),
  far from Google's 17 on a Galaxy S26 Ultra. Writing speed is the same with and without the
  schema, so the schema costs nothing.
- **The first GPU load takes about 3.7 minutes** and writes a 2.5 GB cache; later loads take 6 s.
  Changing the context size rebuilds it.
- **The CPU path is 3× slower than llama.cpp** at writing, with the phone swapping (~2.4 GB);
  cause not confirmed. *Later:* the telehealth run (`docs/medgemma-telehealth`) saw CPU jobs slow
  about 5× once the screen dozed, and a 43 s first GPU load inside the Firstline app.
- **The schema is needed:** without it the answer came in code fences, without line numbers.
- Same quality as llama.cpp: 12/12, nothing wrong, no bad line numbers; same invalid ICD-10
  codes (`L97.41`, `M54.5`).
- Memory is about the same as llama.cpp overall (4–4.6 GB), but most of it sits in graphics memory.

## Not tested

- An iPhone. No iPhone was connected; the iPhone numbers above are Google's.
- Real voices and real speech-to-text errors: the transcripts are typed, so they have no
  mis-heard words. A wrong drug name in the transcript would go into the note.
- In-person visits from one microphone (no doctor/patient labels).
- Visits longer than about 7 minutes of talk (T2: 960 words, 1,700 tokens with the instructions; 30 minutes of talk is about 4,000 words).
- Battery use, and running while the app is in the background.
- Whether a clinician finds the drafts worth editing. That needs a practitioner (Beta).

## Verdict: PARTIAL

MedGemma 2 E4B on the phone writes drafts worth checking, offline, with no made-up findings in
these four visits. It is a background job of 2–5 minutes on an 8 GB phone's GPU, not a button that answers
at once, and it fits only phones with 8 GB or more. The smaller models that would fit more phones
are not safe enough.

### Recommendation for the real build

- Run it after the visit as a background job (the post-call transcription runner already works
  this way), with a notification when the draft is ready.
- Save the draft as an unpublished SOAP note with each sentence linked to its transcript lines,
  and the plan shown as a list the clinician ticks. Ask the model separately for "considered but
  not done" items.
- Check ICD-10 suggestions against the bundled list, show them unticked with the official title.
- Use the shorter answer format, with the JSON schema.
- Run on the GPU with LiteRT-LM; prepare the model (the 3.7-minute first load) right after
  download, not when the clinician first asks. llama.cpp on the CPU as the fallback, not LiteRT-LM's CPU.
- Offer it only on phones with 8 GB or more and the model downloaded; everything else keeps
  today's transcript.
