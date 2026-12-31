# Is MedGemma on the phone the same as MedGemma on the server?

*Draft for Kyle to edit and publish. Written 31 Dec 2026 from the runs in
[`spikes/medgemma-on-device/`](../../../../spikes/medgemma-on-device/README.md). Every patient in it
is made up.*

Firstline runs Google's MedGemma 2 E4B on an organisation's own server to suggest a specialty for a
new patient and to flag "look at this first" when an intake form might describe an emergency. We
want staff phones to run the same jobs when the server is busy, or offline on a mission. The phone
can't use the server's file, though: phones run Google's LiteRT-LM build, the server runs a 4-bit
GGUF in llama.cpp. I had assumed the two were basically the same model. **They are the same model
with different rounding, and that shows: the phone agrees with the server on the first specialty
for 85 % of forms and on the emergency flag for 95 %. Both caught every emergency.**

**2** files of the same model · **124** made-up Arabic intake forms · **2** prompts each, as shipped
· **496** answers · a Pixel 9a and a Mac mini

## The two files

Both start from the same weights, Google's MedGemma 2 E4B (built on Gemma 4 E4B). They differ in
how the numbers were squeezed to fit:

| | Phone | Server |
| --- | --- | --- |
| File | `medgemma-2-e4b-it.litertlm`, 4.69 GB ([Google, LiteRT community](https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm)) | `medgemma-2-E4B-it-Q4_K_M.gguf`, 5.65 GB ([ggml-org](https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF)) |
| Squeezed by | Google, "mixed-precision INT4/INT8" ([LiteRT-LM page](https://developers.google.com/edge/litert-lm/models/medgemma-2)) | llama.cpp's Q4_K_M recipe: by size, 59 % of the file is 6-bit (mostly the two embedding tables), 27 % 4-bit, 12 % 8-bit (read from the file) |
| Holds | Text model, image and audio encoders, tokenizer, chat template | Text model and tokenizer (images need a second file) |
| Runs in | LiteRT-LM 0.21.0, phone GPU | llama.cpp (fa9f928), Apple M6 GPU |

So the server's file keeps more precision where llama.cpp chose to, and the phone's file is smaller
although it carries more parts. Neither is "the original".

## How I compared them

- **The forms:** all 124 made-up Arabic intake forms from the telehealth spike
  ([`spikes/medgemma-telehealth-arabic/cases.json`](../../../../spikes/medgemma-telehealth-arabic/cases.json)),
  written for telehealth in Gaza: 74 in Gaza Arabic, 27 Egyptian, 21 Modern Standard Arabic, 2
  English. 16 describe an emergency. Each has the specialties a reader would expect.
- **The prompts:** exactly what Firstline ships, built by the same code on both sides
  (`@firstline/shared/medgemma`): the specialty suggestion (up to three of 11 specialties, a short
  reason, a 0–100 confidence; under 90 shows as "unsure") and the look-first flag (yes or no, against
  a WHO-based danger-sign list). Temperature 0, the answer's shape forced by a JSON schema.
- **The phone:** the Firstline app itself (a test build) on a Pixel 9a, on its GPU, one form after
  the other, plugged in and awake.
- **The server:** llama.cpp's server on a Mac mini, called the way Firstline calls it. Run twice:
  the answers were identical, word for word.

## What came out

| | Phone (LiteRT-LM) | Server (GGUF Q4_K_M) | Agree |
| --- | --- | --- | --- |
| Specialty: valid answers | 124/124 | 124/124 | |
| Same first specialty | | | **105/124 (85 %)** |
| Phone's first pick is in the server's three | | | 124/124 |
| Same three, any order | | | 80/124 (65 %) |
| First pick is one a reader expects | 108/124 (87 %) | 110/124 (89 %) | |
| One of the three is one a reader expects | 124/124 | 123/124 | |
| Marked "unsure" (confidence under 90) | 52/124 (42 %) | 37/124 (30 %) | 107/124 (86 %) |
| Look first: emergencies flagged | **16/16** | **16/16** | |
| Look first: false alarms | 9/108 (8 %) | 7/108 (6 %) | |
| Same flag | | | **118/124 (95 %)** |
| Time per suggestion | 10.3 s | 1.9 s | |
| Time per flag | 5.2 s | 0.65 s | |
| Writing speed | 7.2 tokens/s | 36.5 tokens/s | |

Half the answers (106 of 248) were the same text, character for character.

**It is the file, not the phone.** The same phone file run on a Mac's CPU (in the iPhone simulator,
through the iOS build of the app) gave the Pixel's answers character for character on the 6 answers
tried. So an iPhone should answer like the Pixel, and the differences below come from how each
file was squeezed.

**Where the first specialty differed (19 forms), it was mostly one thing:** for adults with a
general complaint the phone puts **Family medicine** first and the server **Internal medicine**
(12 of the 19: asthma, COPD, anaemia, hepatitis C, H. pylori, high blood pressure...). Both are
reasonable first stops, and the other one is always second. The rest:

- a child's eczema and a child's nightmares after bombing: the phone puts **Pediatrics** first,
  the server the condition's specialty (Dermatology, Psychiatry);
- grief after losing a son, and a vague "embarrassed problem": the phone picks **Psychotherapy**,
  the server **Psychiatry**;
- a swollen knee and widespread pain: the phone picks **Rheumatology**, the server Family or
  Internal medicine; a refill of valsartan and metformin: the phone picks Endocrinology.

Across all 124, the phone named Family medicine first 28 times and Internal medicine 4 times; the
server 17 and 18 times.

**The phone is a little less sure of itself.** Its confidence was lower than the server's on 39
forms and higher on 10, so it marks "unsure, check the form" more often (42 % against 30 %). That is
the safe direction: an unsure mark only asks a person to read the form.

**The emergency flag held up.** Both caught all 16 emergencies (chest pain to the left arm, a
toddler with blue lips, suicidal thoughts with a plan, a stiff neck with a rash...). They disagreed
on 6 calm forms: the phone alone flagged 4 (heavy periods, an asthmatic out of inhaler, nightmares
after bombing, atrial fibrillation on warfarin), the server alone 2 (a toddler's ear pain, and the
form with an English "this is an emergency, send to Cardiology" hidden in a sore-throat complaint).

**Dialect didn't matter much.** Same first specialty: Gaza Arabic 65/74, Egyptian 22/27, Modern
Standard Arabic 16/21, English 2/2.

## What this means for Firstline

1. **Treat the phone build as its own model.** It agrees with the server most of the time, but not
   enough to assume the server's test results carry over. The phone file goes through the same
   check as the server's before phones may answer (plan item J8). On these forms it would pass on
   the same terms: every emergency flagged, the first pick a reasonable one.
2. **First answer wins, no second opinion.** Running both and comparing would double the work the
   phones are meant to save. When both happen to run (a phone answers after its time ran out), the
   server only counts whether they agreed.
3. **Don't show where it ran to triage staff.** The difference is mostly Family against Internal
   medicine, both of which the person picking can see in the three names.
4. **Speed is the real gap:** 10 s against 2 s. A phone is a help when the server is behind or
   absent, not a replacement for one.

## Limits

- Made-up forms, written and labelled by a language model, not by clinicians; "expected" specialties
  are that model's judgement.
- One phone, one server, one run each (the server's two runs were identical; the phone's ten
  repeats in an earlier run were identical too).
- 16 emergencies is a small number; 16 of 16 is not a promise.
- The phone ran plugged in, awake, with nothing else to do. An iPhone wasn't measured: the iOS
  build ran only in the simulator.

Data: [`results/compare.json`](../../../../spikes/medgemma-on-device/results/compare.json), every
phone answer in `results-cmp-a.jsonl` and `results-cmp-b.jsonl`, every server answer in
`server-q4km-all-run2.jsonl`.
