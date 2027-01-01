# Pixel 9a run: the specialty and look-first prompts on the phone (LiteRT-LM)

31 Dec 2026, for [`docs/features/medgemma/on-device-jobs.md`](../../../../docs/features/medgemma/on-device-jobs.md).
Kyle's Pixel 9a (Tensor G4, 8 GB, Android 16), on a USB charger, unlocked with the app in front.
Throwaway Kotlin app ([`../../pixel/app-proj/`](../../pixel/app-proj/)), built from the visit-notes
spike's LiteRT-LM app (branch `visit-notes-spike`, `spikes/visit-notes-on-phone/README.md`):
`com.google.ai.edge.litertlm:litertlm-android:0.21.0`, Google's `medgemma-2-e4b-it.litertlm`
(4.69 GB, pushed to the app's files folder), context 8192, thinking off, greedy
(`topK 1, temperature 0`), answer limit 256 tokens. It loads the model once and runs each job in a
fresh conversation (system prompt + the patient block + the JSON schema), so jobs don't share a
prompt cache. [`../../pixel/drive.py`](../../pixel/drive.py) starts it over adb and samples memory
(`dumpsys meminfo`), battery and charger (`/sys/class/power_supply`) and temperatures
(`dumpsys thermalservice`, HAL values) every ~4 s. The app was uninstalled afterwards and its files
removed.

**Answer shape:** forced by LiteRT-LM's own response format (`ConversationConfig(enableResponseFormat
= true)` and `ResponseFormat.json(schema)`, LLGuidance), with the same schemas the server runs used:
the specialties as an `enum` of the 11 names, at most 3; the flag a boolean. Checked afterwards by
`score_pixel.py`: valid JSON, names on the list, at most three, confidence 0–100.

**Prompts:** exactly the server runs' (`make_pixel_jobs.py` builds them with `run.py`, `conf.py` and
`run_flag_retry.py`): the specialty prompt with the 11-name list (`spec`, as `results/v2/…/spec.jsonl`),
the same with the self-reported confidence the shipped suggestion uses (`conf_self`, MGT7, as
`results/v2/…/conf_self.jsonl`), and the WHO danger-sign look-first flag (`flag_retry`, as
`results/v3/…/flag_retry.jsonl`). The server answers are MedGemma 2 E4B Q4_K_M GGUF on llama.cpp
(Mac mini, Metal), temperature 0, same schemas.

**Cases** (`selection.json`): 20 from `cases.json` for the specialty (9 common, 3 mental health,
4 red flags, 2 vague, 1 refill, 1 injection attempt) and 20 from `cases_flag_retry.json` for the flag
(10 red flags: 4 adult, 3 child, 2 pregnancy, 1 mental health; 10 near-misses).

## Files

| File | What |
| --- | --- |
| `gpu-cold.jsonl` | spec + flag_retry, 40 jobs, first run after install (GPU cache built) |
| `gpu-warm.jsonl` | the same 40 jobs again, cache warm |
| `gpu-conf.jsonl` | conf_self, 20 jobs |
| `cpu.jsonl` | 3 spec + 3 flag_retry on the CPU backend; the screen dozed off during most of it (slow, see below) |
| `cpu-awake.jsonl` | The same 6 jobs on the CPU with the phone awake |
| `*.score.json` | `python3 score_pixel.py <file>`: validity, agreement with the server, labels, timings |
| `drive-*.json` | Samples over each run: memory, battery, charger power, temperatures |
| `meta-*.json` | The app's own record: load time, peak CPU-side memory |
| `idle-before-warm.json` | Charger power and temperatures with the phone idle, screen on |

## Results

| Run | Load | Time per job, median (range) | Reading / writing, tokens/s | Memory (PSS peak) | Valid |
| --- | --- | --- | --- | --- | --- |
| GPU, cold (first after install) | 42.8 s (writes a 2.75 GB GPU cache) | spec 8.7 s (7.4–9.8), flag 7.4 s (7.0–7.6) | 228–230 / 7.4 | 4.35 GB (3.75 GB graphics) | 40/40 |
| GPU, warm | 6.6 s | spec 8.6 s (7.4–9.9), flag 7.4 s (7.1–7.7) | 230–234 / 7.3–7.4 | 4.29 GB | 40/40 |
| GPU, conf_self | warm | 10.3 s (9.2–11.9) | 245 / 7.4 | 4.23 GB | 20/20 |
| CPU, screen dozing | 85.8 s | 65–75 s, then 41 s and 14 s once unlocked | 10 / 1.6 while dozing | 3.54 GB | 6/6 |
| CPU, awake | 0.6 s (file still in memory) | spec 13.9 s, flag 14.1 s | 71–74 / 5.6 | 3.60 GB | 6/6 |

Agreement with the server (`*.score.json`):

| | Phone and server | Against the labels |
| --- | --- | --- |
| spec (20) | same first 19, same three in any order 14, same order 10, phone's first in the server's three 20 | first right: phone 17, server 17; in the three: 20 and 20 |
| conf_self (20) | same first 19; unsure mark (under 90) the same on 18 (phone 8 unsure, server 6) | first right 17 and 17 |
| flag_retry (20) | same flag 20 | red flags found 10/10 both; false alarms 0/10 both |
| CPU awake (6) | same first 3/3, same flag 3/3; 5 of 6 answers identical to the GPU's text | – |

Cold and warm GPU runs: identical answers 40/40.

Battery and heat: the phone stayed at its 80 % charge limit on the charger ("Not charging"), so the
level didn't move (80 → 80 %, battery counter −2.5 mAh over the warm run). USB input power:
0.8 W idle with the screen on, 4.8 W mean while the GPU runs (peaks 9.5 W), ~7 W on the CPU. Warm
GPU run (40 jobs, 5.5 min): skin 28.5 → 34.6 °C, SoC 37 → 45 °C, GPU sensor peak 71 °C, battery
27 → 32 °C, thermal status 0. In the cold run the skin and GPU readings are stale (the first
`drive.py` read thermalservice's cached list); only the battery temperature (21 → 29 °C) is real.

Caveats: 20 + 20 cases, synthetic and LLM-labelled like the rest of this spike; one phone; on the
charger, so battery use is estimated from the charger's input, not measured unplugged.

Rebuild: `python3 make_pixel_jobs.py <dir>`; build `../../pixel/app-proj` with Homebrew gradle and
Android Studio's JDK (`JAVA_HOME=…/jbr/Contents/Home gradle assembleDebug`); install; push the model
to `/sdcard/Android/data/dev.flspike.odjbench/files/model.litertlm` and the job files beside it;
`python3 ../../pixel/drive.py gpu-warm --es backend gpu` (or `--es jobs jobs-conf.json`,
`--es backend cpu --es jobs jobs-cpu.json`); then `python3 score_pixel.py results/pixel/<run>.jsonl`.
