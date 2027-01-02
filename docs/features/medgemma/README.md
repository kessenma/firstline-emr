# MedGemma: feature requests for an optional model

Status: plan, round 3, nothing built except the greyed buttons. Round 1 was written 28 Dec 2026 on
`docs/my-cases-followups`; round 2 folded in Kyle's answers to MG1–MG5 (`docs/medgemma-round2`).
This round adds his answers to MG6–MG9 and a measured test of the model in a memory-capped
container ([Measured](#measured-the-model-in-a-memory-capped-container)), written on
`docs/medgemma-round3` from `main` at b54ead66. Facts were read on the pages linked, 28 Dec 2026.
[Making it cheaper](#making-it-cheaper) (settings, files, other engines and servers, measured) was
added on `docs/medgemma-efficiency` from `main` at e815c2eb. The run on an 8 GB ARM server
([Measured on an 8 GB ARM server](#measured-on-an-8-gb-arm-server-cax21)) and Kyle's answers to
MG11 and MG12 were added on `docs/medgemma-arm` from `main` at ff867b23. The run on rented x86
CPU pods ([Measured on an x86 CPU pod](#measured-on-an-x86-cpu-pod-4-vcpu-8-gb)) and Kyle's answer
to MG13 were added on `docs/medgemma-x86` from `main` at cf38a38b.

## Goal

Kyle (round 2 of My cases, notes on Q34 and Q39):

> I'd also like to start up a folder for "med gemma feature requests" that can ping that LLM once
> we build it in and for orgs that are using it. The other main feature I am building is for the
> triage staff to be assisted by that LLM to help with assigning patients to the right specialty.

> don't want to make it needed for orgs with low PC compute ... For orgs that don't have it
> enabled can just have the buttons or sections that would be available grayed out. and to link to
> the future docs page explaining medgemma and how to set it up and its compute requirements.

And on how to run it (MG2) and which build (MG3):

> I have thought about setting up open router integration here... to enable orgs the ability to
> offload heavy API requests IF they want. [...] However, I also know that a major draw for this
> app is the ability to run entirely sovereign with no third party dependency, so I so want to
> build the ability to run a model on the same server the app is running. In my mind, I was
> thinking we could setup some sort of throttling setup so the model is not constantly running and
> can be "woken up", ie when patients need triage placements the model could run in intervals set
> up by the admin? every hour, every 3, every 6, 12, or 24? [...] So I was leaning towards saying
> if an org want to use medgemma e2b to resort to a VM with 12-16 gb of ram.... I'm open to your
> feedback and suggestions here.

> right now I just want to start with the e4b / e2b if it exists. I imagine that size may be good
> enough for the use cases I am looking for honestly.

So: one place that lists what MedGemma could do in Firstline, the ground every request shares
(how Firstline reaches a model, when it runs, greyed buttons, the docs page), and one file per
request.

## Decisions from Kyle

| # | Question | Kyle's answer | What it changes here |
| --- | --- | --- | --- |
| MG1 | Which request first? | Triage specialty suggestion | [triage-specialty.md](triage-specialty.md) is Phase 1 |
| MG2 | How does Firstline reach the model? | **Both**: an outside service such as OpenRouter if an organisation wants it, and a model on the same server, woken up on a schedule; leaning to a 12–16 GB VM | [Running it](#running-it) (R1–R7, settled by MG6–MG8) |
| MG3 | Which build do the docs recommend? | **Only the smallest**: E4B, or E2B if it exists | No MedGemma E2B exists ([facts](#facts)). Docs show the E4B 4-bit build only |
| MG4 | Greyed buttons for everyone? | Greyed with a link; an admin switch hides them all | D4 as written; the switch is in Phase 0 |
| MG5 | Keep a record of suggestions? | Yes, without the prompt text | D8; the record also holds batch suggestions until someone acts on them |
| MG6 | Where should the model run? | One connection: own VM recommended, the Firstline container on bigger servers, outside service optional. And: "if... we can get crafty with limiting how much memory the docker container running the e4b model uses that sounds ideal honestly. ie,,, being able to cap it at 4gb.." | Tried: the 4-bit E4B runs in a container capped at 4 GB ([Measured](#measured-the-model-in-a-memory-capped-container)). R3 now caps the Firstline container at 4 GB, so it fits servers with 12 GB or more, and 8 GB servers on the Standard install when 4 GB is free (R5) |
| MG7 | When do triage suggestions run? | Every hour by default (1, 3, 6, 12 or 24), Run now, Suggest now only on fast connections | R4 as written |
| MG8 | Outside services such as OpenRouter? | Allowed, off by default, a warning and a tick, only the listed fields, zero data retention on every request | R6 as written |
| MG9 | No MedGemma E2B. Offer a lighter general model? | MedGemma E4B 4-bit only, for now | R7 as written. The 3-bit files of E4B are not offered either: they were slower in the test |
| MG10 | Offer the Firstline model container on 8 GB servers? | Yes on the Standard install after the x86 check; 12 GB+ for Full. Kyle: "it would be ideal to shove it in a 8gb server if we can… could pause the model container when a build is processing so those two don't collide as they seem to both be the biggest memory hogs" | Phase 2 as written, plus [Builds and the model](#builds-and-the-model-mg10): no batch runs while the web image builds |
| MG11 | Which server for the Phase 2 check? | His own: "Can't we use one of the hetzner servers I already have? ... I know I have an 8gb one used already". All his Hetzner servers are ARM (Ampere Altra); the 8 GB one is a CAX21 that already runs other apps | Measured there, beside the apps, without stopping anything ([Measured on an 8 GB ARM server](#measured-on-an-8-gb-arm-server-cax21)). x86 measured later on rented CPU pods (MG13) |
| MG12 | How long may a triage suggestion be? | Up to three specialties, a reason for the first only. Kyle: "start with 3 and see how that goes, I'm ok with tinkering" | [triage-specialty.md](triage-specialty.md), What it gives back, as written; the answer length measured on ARM and x86 |
| MG13 | Still check x86 before the docs promise 8 GB? | Yes, on RunPod instead of renting a Hetzner x86 server: "Is it possible to use runpod for this? I have some money there." | Measured on two rented x86 CPU pods (4 vCPU, 8 GB), with a memory balloon standing in for a Firstline install, for under $1 ([Measured on an x86 CPU pod](#measured-on-an-x86-cpu-pod-4-vcpu-8-gb)) |
| MG14 | Tell the admins when an update pauses suggestions? | **No**, only for low memory (as built) | [Builds and the model](#builds-and-the-model-mg10): an update's hold shows in the admin line only; low memory keeps the once-a-day notice |
| MG15 | When a batch waits for memory, when does it try again? | **Every minute**, as built (the 4 GB check before a batch too) | A batch paused by a build resumes a minute after the memory is back, not at the next slot |

## Requests

| File | Who it helps | Without a model | Status |
| --- | --- | --- | --- |
| [triage-specialty.md](triage-specialty.md) | Triage staff picking a patient's specialty | Triage picks by hand, as today | First (MG1) |
| [diagnosis-to-operation.md](diagnosis-to-operation.md) | Planners and clearing clinicians: free-text diagnosis → planned operation and minutes | Typed by hand; minutes from learned durations | Proposed |
| [explain-plan.md](explain-plan.md) | Planners reading a suggested plan | The one-line plan Suggest a plan writes | Proposed, last |
| [telehealth.md](telehealth.md) | A telehealth organisation working in Gaza: triage, clinicians, the queue, medicines; Arabic intake measured | Triage and clinicians read the form by hand | Proposed (ranked requests, Arabic spike) |
| [on-device-jobs.md](on-device-jobs.md) | An organisation whose MedGemma server falls behind: staff phones run the same batch jobs, each job once | The server batch runs every job | Proposed (plan; Pixel 9a pre-check) |
| [visit-notes.md](visit-notes.md) | Clinicians after a video call: a draft SOAP note from the transcript, made **on the phone** | The transcript only; the SOAP note typed by hand | Spike done, round 1 |

A new request is a new file with the same headings (see [Writing a request](#writing-a-request)).

## Related work found (linked, not repeated)

- Triage today: [triage page](../../../apps/docs/content/docs/clinicians/triage.mdx) (status,
  priority, specialty; picking a specialty notifies its clinicians).
- Specialties are tables (fields and specialties):
  [specialties-and-demo-entry](../specialties-and-demo-entry/README.md),
  `apps/web/db/schema/specialties.ts`.
- The greyed buttons already exist: `apps/web/components/medgemma/MedGemmaButton.tsx`,
  `apps/mobile/src/components/my-cases/MedGemmaButton.tsx`, with the line and docs link from
  `packages/shared/src/medgemma/docsLinks.ts` (Suggest operation, Explain this plan).
- Background jobs run from `apps/web/instrumentation.ts` (the chart sync sweep and the My cases
  reminders, `apps/web/lib/my-cases/sweep.ts`, once a minute). The batch runner follows them.
- The only model service in the repo is translation (`docker-compose.translation.yml`, about 2 GB).
- Kyle's earlier project [go-convex-telegram-turborepo](https://github.com/kessenma/go-convex-telegram-turborepo)
  runs a small Llama 3.2 1B in a container through a Python wrapper, with the compose memory limit
  and reservation per service (`deploy.resources.limits.memory`) and a long health-check start
  period. The compose pattern carries over to R3; the model baked into the image doesn't (Firstline
  doesn't ship the weights), and it has no sleep on idle (llama.cpp server does).
- [TensorFold](https://tensorfold.dev) ([source](https://github.com/ashhart/TensorFold), Apache
  2.0, read 28 Dec 2026 at commit 406f7822) is a Zig engine for Apple silicon, NVIDIA and AMD GPUs,
  mostly serving MLX and NVFP4 checkpoints. It does have a CPU engine (`--backend=cpu`, GGUF
  serving since 1.4.9), but only for dense Llama, Mistral, Qwen2 and Qwen3 GGUF files and one
  Qwen3.5-2B checkpoint, text only, with plain decoding (no drafter on the CPU)
  (`zig/src/native/cpu.zig`). Gemma 4 E4B, the base of MedGemma 2 E4B, appears only in a Metal and
  CUDA adapter that its recipe says is not yet checked on a device, and MedGemma is not in its [supported models](https://github.com/ashhart/TensorFold/blob/main/docs/supported-models.md).
  Its other CPU path, Ling-3.0-tiny on aarch64 Linux, takes token IDs and has no server or
  tokenizer. So it can't run MedGemma on Firstline's CPU-only servers. The ideas it is built on
  carry over, and we measured each with llama.cpp in [Making it cheaper](#making-it-cheaper):
  reusing the prompt prefix (worth it), drafting tokens (MTP: no gain on a CPU), one thread per
  core given (yes), and memory measured per setting (done).

## Facts

### What MedGemma is

| Version | Released | Sizes | Notes |
| --- | --- | --- | --- |
| **MedGemma 2** | 3 Dec 2026 | **E4B** (effective 4B; 8.0B parameters in the file) and **26B MoE** (about 4B active per token) | Built on Gemma 4; tool calling ([model card](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card); [releases](https://gemma.ai/models/releases.md.txt); [Hugging Face, E4B](https://huggingface.co/google/medgemma-2-E4B-it)) |
| MedGemma 1.5 | 13 Jan 2026 | 4B multimodal | ([model card 1.5](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card-v1.5)) |
| MedGemma 1 | 20 May 2025 | 4B multimodal, 27B text-only, 27B multimodal | ([model card 1](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card-v1)) |

**There is no MedGemma E2B.** Google's MedGemma models on Hugging Face are the seven listed above
(`huggingface.co/api/models?author=google&search=medgemma`, 28 Dec 2026), and the releases page
lists MedGemma 2 in E4B and 26B only. E2B exists for the general models Gemma 4 and Gemma 3n
([releases](https://gemma.ai/models/releases.md.txt)), which are not medical models. Gemma 4 is
under Apache 2.0 ([Google](https://opensource.googleblog.com/2026/03/gemma-4-expanding-the-gemmaverse-with-apache-20.html));
MedGemma 2 is under Google's Health AI Developer Foundations terms (below).

### The smallest build on a CPU

E4B is the smallest MedGemma 2. Numbers are for text only (the image part adds about 0.6–1 GB when
loaded and isn't needed for these requests).

| | 4-bit (Q4_K_M GGUF, llama.cpp / Ollama) | 16-bit (BF16) |
| --- | --- | --- |
| File | 5.65 GB ([ggml-org GGUF](https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF)); Ollama `medgemma2:e4b` 6.6 GB with the image part ([Ollama](https://ollama.com/library/medgemma2/tags)) | 15.1 GB GGUF ([ggml-org GGUF](https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF)) |
| Memory while loaded | 6.1–7.0 GB at a 4K context; 9.3 GB peak with the image part ([a](https://www.bigiron.cc/guides/medgemma-2-e4b-on-a-cpu-tool-calls-lost-in-thinking), [b](https://computingforgeeks.com/medgemma-2-ollama/), [c](https://practicaldev-herokuapp-com.freetls.fastly.net/ishank-dev/medgemma-2-e4b-as-an-offline-clinical-agent-on-a-16-gb-cpu-tool-calling-fhir-and-chest-x-rays-1lem)). Google: "~4–5 GB", 12 GB+ recommended, for its own 4-bit build ([Get started](https://developers.google.com/health-ai-developer-foundations/medgemma/get-started)) | ~18 GB, 24 GB+ recommended ([Get started](https://developers.google.com/health-ai-developer-foundations/medgemma/get-started)) |
| Writing speed, 4 vCPU (AVX2) | 5.0–5.4 tokens/s ([a](https://www.bigiron.cc/guides/medgemma-2-e4b-on-a-cpu-tool-calls-lost-in-thinking)) | Not measured by anyone we found. A CPU reads the weights for every token, so expect about a quarter of the 4-bit speed (our estimate) |
| Writing speed, 8 vCPU | 7.5 tokens/s ([b](https://computingforgeeks.com/medgemma-2-ollama/)); 10.7 tokens/s on an 8-core Xeon ([c](https://practicaldev-herokuapp-com.freetls.fastly.net/ishank-dev/medgemma-2-e4b-as-an-offline-clinical-agent-on-a-16-gb-cpu-tool-calling-fhir-and-chest-x-rays-1lem)) | As above |
| Reading speed (the prompt) | 53–65 tokens/s on 4 vCPU ([a](https://www.bigiron.cc/guides/medgemma-2-e4b-on-a-cpu-tool-calls-lost-in-thinking)); 255 tokens/s on 8 cores ([c](https://practicaldev-herokuapp-com.freetls.fastly.net/ishank-dev/medgemma-2-e4b-as-an-offline-clinical-agent-on-a-16-gb-cpu-tool-calling-fhir-and-chest-x-rays-1lem)) | As above |
| Load time | 5.2 s when the file is already in memory cache ([c](https://practicaldev-herokuapp-com.freetls.fastly.net/ishank-dev/medgemma-2-e4b-as-an-offline-clinical-agent-on-a-16-gb-cpu-tool-calling-fhir-and-chest-x-rays-1lem)); about 35 s for the same-size Gemma 4 E4B from disk on 6 vCPU ([Big Iron](https://www.bigiron.cc/guides/gemma-4-on-a-cpu-only-box-measured)) | Longer (2.7× the file) |

Two things these sources found that matter for us:

- The model often "thinks" for 240–340 tokens before answering, even with thinking switched off;
  a short answer limit then returns nothing ([a](https://www.bigiron.cc/guides/medgemma-2-e4b-on-a-cpu-tool-calls-lost-in-thinking)).
  llama.cpp can force the answer into a JSON shape (`json_schema` / `response_format`,
  [llama-server docs](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)).
  **Tried in our container test** ([Measured](#measured-the-model-in-a-memory-capped-container)):
  with thinking off (`--reasoning-budget 0`) but free text, the model spent all 200 tokens on a
  bullet-point analysis and never gave the two-line answer we asked for; with a JSON schema whose
  specialty is one of a fixed list, it answered in 55 tokens ("General surgery" and one sentence).
- So one triage suggestion (a prompt of about 400–500 tokens and a 55-token JSON answer) takes
  roughly **20 seconds on 4 vCPU** and **under 10 seconds on 8 cores** (our estimate from the
  published speeds above; about 8 seconds on our test machine). Fine for a batch; slow for a
  button on a 4 vCPU machine.

**Firstline's own server** (`apps/docs/content/docs/self-hosting/requirements.mdx`): 4 vCPU / 8 GB
is the tested minimum for every feature. Idle use is ~2 GB (Standard) to ~4.5 GB (Full), plus about
2.5 GB while a new web version builds. With the 6–7 GB the sources above report on top: ~9 GB
(Standard), ~11.5 GB (Full), so read that way the model doesn't fit on the 8 GB server. Those
figures are the whole file read into memory. **Capped at 4 GB with the file memory-mapped** (our
test, [Measured](#measured-the-model-in-a-memory-capped-container)) it is ~6 GB (Standard) and
~8.5 GB (Full) while a batch runs: it fits an 8 GB server on the Standard install when no update
is building, and any install from 12 GB.

### Outside services (OpenRouter)

- **MedGemma is not on OpenRouter.** Its model list has Gemma 4 26B A4B and 31B (also `:free` and
  `:tee` variants) and no MedGemma (`openrouter.ai/api/v1/models`, 28 Dec 2026). Using OpenRouter
  means using a **general** model, not MedGemma.
- **Patient data.** OpenRouter's [data processing agreement](https://openrouter.ai/data-processing-agreement)
  (dated 2 Dec 2026, in effect 10 Jan 2027) §2(f): US "protected health information" is
  **prohibited data unless a business associate agreement is in effect**; other health
  information is "Sensitive Data", allowed only when the customer turns on **ZDR-only routing**,
  has not opted into prompt logging, has turned off temporary output storage and has no web search
  or tools on that request, **and** has the notices, consents and legal bases its own law needs. We
  found no business associate agreement offered on its public pages.
- **Data use.** OpenRouter keeps prompts only if you opt in, or for abuse and legal reasons;
  some provider endpoints keep data ("Safety Retention") or train on it. ZDR can be forced per
  request with a `zdr` parameter ([ZDR](https://openrouter.ai/docs/guides/features/zdr),
  [data collection](https://openrouter.ai/docs/guides/privacy/data-collection)). Its terms make
  the customer responsible for deciding a model and use are appropriate
  ([terms](https://openrouter.ai/terms), §16).

Whether a given organisation may send patient text there is for that organisation and its
advisers; Firstline can make the safe settings the only ones it uses.

### Waking a model up and putting it to sleep

The runtimes do this themselves, so Firstline doesn't need to start or stop containers:

- **llama.cpp server**: `--sleep-idle-seconds N` unloads the model and its memory after N idle
  seconds; the next request loads it again. Health and status checks don't wake it. A router mode
  loads and unloads models on request (`/models/load`, `/models/unload`)
  ([llama-server docs](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md),
  "Sleeping on Idle", "router mode"). Official image `ghcr.io/ggml-org/llama.cpp:server`.
  Tried in our test with `--sleep-idle-seconds 30`: 45 s after the last request the container held
  0.76 GiB (0.21 GiB its own, the rest file cache the kernel drops when needed); the next request
  woke it and answered in 13–16 s.
- **Ollama**: keeps a model 5 minutes after the last request by default; `keep_alive: 0` on a
  request, or `OLLAMA_KEEP_ALIVE=0` on the server, unloads it right after
  ([Ollama FAQ](https://docs.ollama.com/faq)). `keep_alive` is on Ollama's own API, not on its
  OpenAI-compatible one, so the server setting is the simple way.

### Licence

The [Health AI Developer Foundations terms](https://developers.google.com/health-ai-developer-foundations/terms)
(last modified 15 Nov 2024) and its prohibited use policy cover MedGemma, GGUF copies included.
"Clinical Use" means "any use in diagnosis or treatment of patients" (1.1a); uses that "could cause
a Health Regulatory Authority to deem Google to be a 'manufacturer' of a medical device" are
excluded (3.2); redistribution passes the restrictions on (3.1); "You and your users are solely
responsible for Outputs" (3.3). The model card calls MedGemma "a starting point" to adapt and
validate. **Firstline doesn't ship or host the server's weights**; the organisation downloads them
and accepts the terms itself. The phone file is the exception: Google's unchanged MedGemma 2 E4B
`.litertlm` (sha-256 `559f7104…d793`) is re-hosted, public and without a login, at
[remoteHaus/medgemma-2-e4b-it-litertlm](https://huggingface.co/remoteHaus/medgemma-2-e4b-it-litertlm),
with the terms, Google's notice, the prohibited use policy and a note that nothing was changed
(3.1).

## Running it

Kyle's design, tested against the facts above and against our own measurements (below). Kyle
accepted R1–R7 with MG6–MG9; R3 and R5 changed after the 4 GB test he asked for.

**R1. One connection, three places it can point.** Settings: address, key (optional), model name,
and where it runs: **our own machine** (a VM or PC the organisation runs), **this server** (the
Firstline model container, R3), or **an outside service** (OpenRouter or similar, R6). All three
speak the same OpenAI-style API (llama.cpp server, Ollama and OpenRouter all do), so Firstline has
one client. *Kyle: yes (MG6).*

**R2. Recommended: the organisation's own VM.** Cores matter more than memory: 4 vCPU writes
about 5 tokens a second (published for x86; measured 5.1 on an ARM server with 3 of its 4 cores,
[Measured on an 8 GB ARM server](#measured-on-an-8-gb-arm-server-cax21), and 7.6–12.8 on two
rented x86 pods with 3 threads, quieter and faster than a shared vCPU,
[Measured on an x86 CPU pod](#measured-on-an-x86-cpu-pod-4-vcpu-8-gb)), so a suggestion takes
about 14 s once the fixed part of the prompt is cached and about 28 s for the first of a batch
(5–10 s and 9–22 s on the x86 pods); 8 vCPU writes about 8–11. With the memory-mapped setup of R3
the model itself needs 4 GB, so **4 vCPU / 8 GB is enough for batches; 8 vCPU / 16 GB for
"Suggest now" buttons** (the extra memory is for whatever else the VM runs). Still sovereign:
nothing leaves the organisation. *Kyle: yes (MG6).*

**R3. Optional: the Firstline model container, capped at 4 GB.** A compose file like
`docker-compose.translation.yml`, with the llama.cpp server image, the 4-bit E4B file the admin
downloads after accepting Google's terms (`medgemma-2-E4B-it-Q4_K_M.gguf`, 5.65 GB, no image
part), and these settings, all measured below:

```sh
docker run --memory 4g --memory-swap 4g --oom-score-adj 1000 --cpus 3 --restart unless-stopped \
  -v <models>:/models:ro ghcr.io/ggml-org/llama.cpp:server \
  -m /models/medgemma-2-E4B-it-Q4_K_M.gguf -c 4096 --parallel 1 -t 3 -tb 3 \
  --reasoning-budget 0 --sleep-idle-seconds 120 --no-webui --host 0.0.0.0 --port 8080
```

`--memory-swap` equal to `--memory` gives it no swap of its own, `--oom-score-adj 1000` makes it
the kernel's first choice if the server runs out of memory, and `--cpus 3` leaves one of 4 cores
to the app (on a server of its own, `--cpus 4 -t 4 -tb 4`). At worst the kernel stops the model:
that batch is lost, the restart policy brings the model back, and the batch is tried again later;
the database and the web app keep running ([Builds and the model](#builds-and-the-model-mg10)).

Keep the default memory-mapped loading (never `--no-mmap` / `--load-mode none`: that needs 7 GB),
leave out `--mmproj`, and send every request with a JSON schema (D5). Set `-t` and `-tb` to the
`--cpus` number: `--cpus` is a time share, not a list of cores, so without them llama.cpp starts a
thread for every core of the server and the threads wait on each other. On a 4 vCPU server that
also runs the Firstline app, give the model 3 (`--cpus 3 -t 3 -tb 3`): measured on an 8 GB ARM
server beside other apps, their response times didn't change during batches (a 4th thread was
only 6–8% faster on the x86 pods, whose 4 vCPU are 2 cores). 4 GB is the smallest cap (at 3.5 GB
it wrote at half speed from a cold cache, measured on ARM; on x86 it lost up to 15% and read the
file from disk 10–35 times as often). Use the official llama.cpp image; ik_llama.cpp needs about
6 GB to run at speed
([Measured on an 8 GB ARM server](#measured-on-an-8-gb-arm-server-cax21)). Keep llama.cpp's prompt
cache on (its default) and build each prompt with the fixed part first (instructions, the
specialty list in a stable order, the answer shape) and the patient's fields last: from the second
patient of a batch on, only the patient part is read ([Making it cheaper](#making-it-cheaper)).
The cap means that if memory runs short, the kernel drops the model's file cache or stops the
model, never the database or the web app. Fits servers with 12 GB or more, and 8 GB servers on the
Standard install, where R5 postpones a batch while an update builds (measured on an 8 GB ARM
server beside about 3 GB of other apps: about 2 GB stayed free while it answered; on x86 pods
beside a 3.5 GB balloon standing in for the app, at full speed, MG13). Batches only (R4).
*Changed after MG6:* round 2 said 16 GB or more with an 8 GB cap.
*Added in Making it cheaper:* `-t`/`-tb` and the prompt order. *Added after MG11:* 3 cores beside
the app, 4 GB as the floor, not ik_llama.cpp. *Checked after MG13:* the same on x86.

**R4. Triage suggestions in scheduled batches.** The admin picks every 1, 3, 6, 12 or 24 hours
(default 1 hour), plus **Run now**. Each batch takes new patients with no specialty and a chief
complaint or diagnosis, and no suggestion for their current details yet; at most 50 a batch, and it
stops before the next one is due. The model wakes for the batch (6–15 s measured, more on slow
disks; 15 s on the ARM server, 3–9 s on the x86 pods) and sleeps after (R5). Patients are sent one
after another, not several at once (measured: no faster, see [Making it cheaper](#making-it-cheaper)).
A full batch of 50 takes about 3 minutes on our test machine, about 12 minutes on an 8 GB ARM
server with 3 cores (14 s a patient, measured on 10), about 4 and 8 minutes on two rented 4 vCPU
x86 pods (a best case, measured on 10) and, by our estimate from published speeds, about 10
minutes on a shared 4 vCPU x86 server (15 without the prompt order of R3); each fits an hourly
schedule. On a connection the admin marks as fast enough (R2, or an outside service), triage also
gets a **Suggest now** button on a row. *Kyle: yes (MG7).*

**R5. No pausing other services; check free memory instead.** Only translation (~2 GB) would free
real memory, and it and video calls are things staff are using. Before each batch on **this
server**, Firstline reads the free memory; under 4 GB free, it tries the batch again a minute
later and tells the admins once a day ("MedGemma waited: 2 GB free, it needs 4"). Before every
patient it checks again, against a lower floor ([Builds and the model](#builds-and-the-model-mg10)).
*Changed with Builds and the model:* a minute later, not at the next slot. Phase 0 checks
that the web app's container sees the server's real free memory (`/proc/meminfo`). *Changed after
MG6:* the threshold follows the 4 GB cap (round 2 said 8). *Seen on the 8 GB ARM server:* the
available figure is the right test for fitting, but a start while the page cache was full moved
0.3–0.7 GB of other apps' idle memory to swap (their response times didn't change); Phase 2 checks
whether that matters on the Standard install.

**R6. Outside service: off by default, with a plain warning.** Turning it on shows: "Patient text
(the fields below) will leave your server and go to <address>. MedGemma is not offered there; a
general model will answer." The admin ticks that they have read it. Firstline then sends only the
fields each request lists (no names, contact details or record numbers), sets OpenRouter's `zdr`
on every request, and never turns on its web search or tools. The record (D8) keeps which model
answered. *Kyle: yes (MG8).*

**R7. Only the smallest build is documented** (MG3): 4-bit E4B (Q4_K_M), file and memory as in
Facts and below. The 16-bit build and 26B are not in the docs, and neither is Gemma 4 E2B
(general, lighter). The 3-bit files of E4B (Q3_K_M, IQ3_XXS) fit in 4 GB too but read prompts
about three times slower in our test, so they aren't offered. *Kyle: yes (MG9).*

### Measured: the model in a memory-capped container

28 Dec 2026, on the question Kyle asked in MG6: can MedGemma E4B run in a Docker container capped
at 4 GB? **Yes, with the 4-bit file memory-mapped (llama.cpp's default).** Read into memory
instead, it needs 7 GB.

**How.** llama.cpp server, official image `ghcr.io/ggml-org/llama.cpp:server` (build 6606b17,
7 Dec 2026), MedGemma 2 E4B from [ggml-org](https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF)
(Q4_K_M) and the 3-bit files from
[mradermacher](https://huggingface.co/mradermacher/medgemma-2-E4B-it-i1-GGUF) (i1-Q3_K_M,
i1-IQ3_XXS). Text only (no `--mmproj`), `-c 4096 --parallel 1 -t 4 --reasoning-budget 0`;
`docker run --memory <cap> --memory-swap <cap> --cpus 4`, model file in a Docker volume, file
cache dropped before each start. A made-up triage note (409 tokens in) asking for one specialty
from a list and one line why, `max_tokens` 200, temperature 0, prompt cache off, 3 runs per row
(medians shown). Docker ran in colima on a Mac mini (Apple silicon, CPU only):

- **VM A**: the Mac's shared colima VM (4 vCPU, 7.7 GiB, other containers running, the Mac busy
  with other work: load average 7–23). Speeds here are lower and jumpy.
- **VM B**: a separate VM for this test only (4 vCPU, 9 GiB), used to check speeds on a quieter
  VM and for caps above what VM A had free.

"Own" memory is what the server allocated itself (weights rearranged for the processor, the
context and buffers); it can't be given back without stopping the model. "File" is the model file
in the kernel's cache: it counts against the cap, but the kernel drops it and reads it again from
disk when the cap is reached.

| Build | Cap | Model file | Answer shape | Result | Own + file memory after load (GiB) | Load (s), A · B | Read tok/s, A · B | Write tok/s, A · B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Q4_K_M (5.65 GB) | `3584m` | mapped (default) | free text | B: runs | 3.32 + 0.14 | – · 6.0 | – · 94 | – · 23 |
| Q4_K_M (5.65 GB) | `4g` | mapped (default) | free text | A: runs; B: runs | 3.32 + 0.65 | 14.2 · 9.8 | 55 · 85 | 10 · 21 |
| Q4_K_M (5.65 GB) | `5g` | mapped (default) | free text | A: runs; B: runs | 3.32 + 1.64 | 9.1 · 7.1 | 67 · 97 | 11 · 24 |
| Q4_K_M (5.65 GB) | `6g` | mapped (default) | free text | A: runs; B: runs | 3.32 + 2.64 | 12.4 · 6.0 | 66 · 90 | 11 · 22 |
| Q4_K_M (5.65 GB) | `8g` | mapped (default) | free text | A: runs (VM limit, cap not reached); B: runs | 3.32 + 3.57 | 9.2 · 9.4 | 77 · 85 | 10 · 20 |
| Q4_K_M (5.65 GB) | `4g` | mapped, `--lazy-mode on` | free text | A: runs | 3.32 + 0.65 | 5.9 · – | 72 · – | 14 · – |
| Q4_K_M (5.65 GB) | `4g` | mapped (default) | JSON schema | A: runs; B: runs | 3.33 + 0.64 | 8.9 · 9.3 | 83 · 82 | 19 · 22 |
| Q4_K_M (5.65 GB) | `4g` | read in (`--load-mode none`) | free text | A: killed, out of memory, at 17 s | – | – | – | – |
| Q4_K_M (5.65 GB) | `5g` | read in | free text | A: killed, out of memory, at 8 s | – | – | – | – |
| Q4_K_M (5.65 GB) | `6g` | read in | free text | A: killed, out of memory, at 7 s | – | – | – | – |
| Q4_K_M (5.65 GB) | `7g` | read in | free text | B: runs | 6.05 + 0.92 | – · 30.3 | – · 83 | – · 18 |
| Q4_K_M (5.65 GB) | `8g` | read in | free text | A: killed when VM A ran out (6.1 GB own); B: runs | 6.05 + 1.92 | – · 10.3 | – · 81 | – · 19 |
| Q3_K_M (4.85 GB) | `4g` | mapped (default) | free text | A: runs | 1.53 + 2.44 | 15.4 · – | 22 · – | 6 · – |
| Q3_K_M (4.85 GB) | `4g` | read in | free text | A: killed, out of memory, at 10 s | – | – | – | – |
| IQ3_XXS (4.01 GB) | `4g` | mapped (default) | free text | A: runs | 0.76 + 2.56 | 4.8 · – | 19 · – | 9 · – |
| IQ3_XXS (4.01 GB) | `4g` | read in | free text | A: killed, out of memory, at 6 s | – | – | – | – |

What it shows:

- **Why 4 GB works.** llama.cpp's own log splits the model in two. 3.0 GiB of weights are
  rearranged for the processor's fast path and held in the server's own memory (with the context
  and buffers, the 3.3 GiB "own" above). The other 2.7 GiB stay in the file: that is mostly the
  table of per-layer embeddings, of which each token needs only a few rows. At a 4 GB cap about
  0.65 GiB of the file stays cached and little is read again (about 1,400 page reads over loading
  and three answers); bigger caps just keep more of the file cached. Read in
  (`--load-mode none`, the old `--no-mmap`), the table is copied into memory too: 6.05 GiB of its
  own, so it needs a 7 GB cap. The 6.1–7.0 GB the sources in Facts report is that second way.
- **4 GB costs no speed here.** Read and write speeds at 3.5–8 GB are the same within the noise
  on VM B (85–97 and 20–24 tokens a second). 3.5 GB still ran but read the file from disk five
  times as often (7,141 page reads against about 1,400), so **4 GB is the smallest cap we
  recommend**: about 0.5 GB above the floor, for slower server disks.
- **The 3-bit files are not worth it.** They fit, but llama.cpp rearranges only 1.3 GiB of the
  Q3_K_M weights for the fast path (against 3.0 GiB for the 4-bit file), so more of the weights
  every token needs stay in the file and are read again under the cap: prompts read about three
  times slower, and writing was no faster (6 and 9 tokens a second against 10).
- **Ask for JSON.** Free text with thinking off still produced a 200-token analysis and no answer
  in every run; with a JSON schema it answered in 55 tokens, about 8 s a suggestion.
- **Sleep frees it.** See [Waking a model up](#waking-a-model-up-and-putting-it-to-sleep): 0.76 GiB
  left 45 s after the last request, 13–16 s to wake and answer.

**What 4 GB buys:** the 4-bit E4B, text only, one request at a time, a 4K context, at full speed.
It does not buy the image part (+0.6–1 GB), reading the file into memory, or any larger model.
Longer contexts are cheap for this model (16K costs 0.3 GB more, below); two requests at once fit,
four don't ([Making it cheaper](#making-it-cheaper)).

**Limits of this test.** The speeds are Apple silicon cores; a 4 vCPU x86 cloud server is about
four times slower (5 tokens a second writing in Facts), so plan on about 20 s a suggestion there
and up to 20 minutes for a batch of 50 (about 10 with the prompt order of R3, [Making it
cheaper](#making-it-cheaper)), which still fits an hourly schedule. The memory figures
should carry over (same file, same server), but whether llama.cpp's x86 build keeps the same
3.3 GiB working copy is not checked: Phase 2 repeats the 4 GB run on an 8 GB x86 test server
before the docs promise it. The model file sat on a fast SSD; slow disks make loading and any
re-reading slower. One prompt, one patient: a speed test, not a quality test. *Since then:* the
same 3.3 GiB working copy and the 4 GB floor were measured on an 8 GB ARM server (next section),
and x86 on rented CPU pods, where llama.cpp kept only 1.85 GiB of its own and 4 GB was enough too
([Measured on an x86 CPU pod](#measured-on-an-x86-cpu-pod-4-vcpu-8-gb)).

### Measured on an 8 GB ARM server (CAX21)

29 Dec 2026, on Kyle's MG11 answer: use a server he already has. All of his Hetzner servers are
ARM (Ampere Altra, Neoverse N1 cores: dot-product instructions, no `i8mm`, no SVE). The test ran
on his 8 GB **CAX21** (4 vCPU, 7.7 GiB usable, 4 GB swap, the server's own SSD, Linux 6.8), which
already runs other apps: a job-search web app with a small model service, and a Firstline test
install (web, database, sync, storage, notifications), about 3 GB in use and 4.5 GB available
before we started. Nothing of theirs was stopped, restarted or changed.

**How.** The R3 container with the settings for a server it shares: `--cpus 3 -t 3 -tb 3` (one
core left to the apps), `--cpu-shares 256` and `nice -n 10` (the apps go first when both want the
processor), `-c 4096 --parallel 1 --reasoning-budget 0 --sleep-idle-seconds 120 --no-webui`,
model file memory-mapped from the server's disk, no image part. Engines: the official image
`ghcr.io/ggml-org/llama.cpp:server-b13741` (the build of Making it cheaper), and ik_llama.cpp at
commit c11dbea built on the Mac for this processor (`-mcpu=neoverse-n1`, `--jinja`). The prompt
and the 10 made-up patients of Making it cheaper (fixed part first, JSON schema, `max_tokens`
200, temperature 0); each run starts the container, sends the 10 patients one after another,
then the first patient 3 times with the prompt cache off (the whole prompt read). Medians of 3
runs unless the row says otherwise. Before every start: at least 4.5 GB available and the other
model service under 1.5 GiB; during every run, free memory sampled every 2 s, with the container
stopped at once if available memory fell under 700 MB or swap grew by more than 300 MB.
"Cold" means the server's page cache was emptied of the model file before the start (as after a
reboot); "warm" means part of the file was still cached from the run before.

| Engine and cap | Runs | Load (s) | Read tok/s | Write tok/s | First patient (s) | Each next (s) | 10 patients (s) | Own memory, peak (GiB) | Page reads from disk a run | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| llama.cpp, `4g` (cold 2, warm 1) | 3 | 15.2 | 25 | 5.1 | 28.2 | 13.7 | 151 | 3.42 | 1,900–2,000 | Runs, steady |
| llama.cpp, `3584m`, warm | 2 | 14.5 | 25 | 5.0 | 28.5 | 13.9 | 152 | 3.42 | 2,000–5,600 | Runs |
| llama.cpp, `3584m`, cold | 2 | 16.1 | 25 | 2.3 | 28.7 | 25.9 | 259 | 3.42 | 225,000–287,000 | Runs, re-reading the file all the time |
| ik_llama.cpp, `3584m` | 1 | 8.1 | 33 | 0.6 | 81.8 | 79.6 | 808 | 0.46 | 2,740,000 | Re-reads the file for every token; runs 2 and 3 not done |

All 10 patients got the expected specialty in every run of every row (a speed test, not a
quality test). "Read" is the whole prompt (464 tokens) with the cache off; with the fixed part
cached, each next patient read 83–118 new tokens in about 4 s and wrote about 50 in about 10 s.

What it shows:

- **4 GB is the floor on ARM too.** llama.cpp kept the same 3.3 GiB working copy as on the Mac
  (3.29 GiB after loading, 3.42 GiB peak while answering). At a 4 GB cap the rest of the cap holds
  enough of the mapped file and speed was the same cold or warm. At 3.5 GB it ran at full speed
  only while the server still had the file cached from an earlier run; from a cold cache it read
  the file from disk about 250,000 times a run (about 40 GB in 4 minutes) and wrote at 2.3 tokens a
  second, half the speed. The apps didn't notice (below), but a slower disk would.
- **Speed: about 14 s a patient once the fixed part is cached, 28 s for the first.** Writing ran at
  5 tokens a second on 3 cores, the same as the published figure for 4 x86 vCPU in
  [Facts](#the-smallest-build-on-a-cpu); reading the whole prompt at 25 tokens a second on 3
  cores is about half the published figure for 4 x86 vCPU (53–65). So a batch of 50 takes about
  12 minutes plus the wake (below), which fits the hourly default of R4.
- **ik_llama.cpp is no use here.** It keeps almost nothing of its own (0.46 GiB) because it computes
  from the mapped file, so it needs the whole 5.4 GB of weights cached to run at speed. Under a
  3.5 GB cap it read the file from disk for every token (2.7 million page reads in one run) and
  wrote at 0.6 tokens a second. The same with and without the JSON schema (0.6–0.8 against
  0.64–0.66), so the answer shape is not the cause. By our estimate it would need a cap of about
  6 GB, which an 8 GB server beside an app hasn't got. On the Mac it ran at full speed under a
  4 GB cap, probably because the VM still held the file in its cache from earlier runs (as in the
  warm 3.5 GB row here); not checked.
- **Sleep frees it.** With `--sleep-idle-seconds 120`, the container's own memory went from
  3.42 GiB to 0.23 GiB at 120 s after the last request (0.79 GiB with the file cache it still
  holds), and the server's available memory went from about 2.2 GB back to 5.5 GB. The next
  request woke it and answered in 41 s (15 s loading, 17 s reading the whole prompt again, 10 s
  writing); the one after reused the fixed part again (14 s).
- **The apps didn't slow down.** Response time of the job-search app's home page and the Firstline
  test install's `/api/health`, through the server's own proxy, 10 samples each: 42–45 ms median
  (60 ms at most) idle, 41–47 ms median (62 ms at most) during every batch, cold 3.5 GB runs and
  the ik_llama.cpp run included. Available memory never fell under 1.8 GB.
- **Loading can push other apps' idle memory to swap.** The first two starts were stopped by the
  swap rule: with the page cache full (4.5–5 GB "available", under 0.5 GB free), loading the model
  moved 0.3–0.7 GB of the other apps' idle memory to swap within 5 seconds, although the container
  was capped. The kernel (Linux 6.8 with its newer page-reclaim code on) swapped idle app memory
  although cached files could have been dropped instead. With the clean page cache dropped before
  a start whenever less than 4 GB was free, no later start or run grew swap by more than 51 MB.
  The swapped pages were idle (the apps' response times stayed the same), but it means "available
  memory" alone doesn't promise a quiet start on a busy server; Phase 2 checks it on the Standard
  install.
- **Answer length (MG12).** With Kyle's shape (up to three specialties, a reason for the first)
  the model wrote 58 tokens a patient (median) against 50 for one specialty and a reason: 16.0 s
  against 13.8 s a patient, about 2 minutes more for a batch of 50. It listed two or three
  specialties every time and named Internal medicine for all 10 patients (second for 7), so the
  second and third places carry little; worth watching when Phase 1 is tried on real cases. The
  answers came as indented JSON (spaces and line breaks are tokens too); a compact shape is a
  cheap thing to try then.

**What 8 GB ARM buys:** the model beside about 3 GB of other apps, batches only, at 4 GB with 3 of
the 4 cores, about 2 GB left free while it answers and 5.5 GB once it sleeps. Not ik_llama.cpp,
not a cap under 4 GB, and not while a web image builds
([Builds and the model](#builds-and-the-model-mg10)).

**Not the hosted demo.** Firstline's own production server, which also serves the hosted demo, is
a 4 GB CAX11 (2 vCPU): it can't run the model beside the app, and the docs mustn't suggest it.

### Measured on an x86 CPU pod (4 vCPU, 8 GB)

1 Jan 2027, on Kyle's MG13 answer: check x86 on RunPod instead of renting a Hetzner x86 server.
Two rented CPU pods, each 4 vCPU and 8 GB, the size of a Hetzner CPX32 and of Firstline's tested
minimum, deleted right after; the whole test cost under $1.

- **Pod A**: AMD EPYC 9575F (Zen 5, up to 5 GHz, AVX-512 with VNNI).
- **Pod B**: AMD EPYC 7713 (Zen 3, up to 3.7 GHz, AVX2, no AVX-512).

On both, the 4 vCPU are 2 physical cores with 2 hardware threads each, and the pod's memory limit
is 8.0 GB (7.45 GiB) for everything in it, with no swap. Linux 6.8.

**How.** A pod is a container, so llama.cpp ran as a plain process, not in Docker: the official
prebuilt Linux x64 release of build 13741 (the same build and commit as the ARM run's image; it
picks the best of its CPU variants at start, the AVX2 one on pod B), the same Q4_K_M file from
ggml-org (checksum checked), the same settings as the ARM run (`-t 3 -tb 3 -c 4096 --parallel 1
--reasoning-budget 0 --sleep-idle-seconds 120 --no-webui`, file memory-mapped, no image part), and
the same prompt, 10 made-up patients and order (fixed part first, JSON schema, `max_tokens` 200,
temperature 0; the 10 patients one after another, then the first 3 times with the prompt cache
off). Every start was cold: the model file was dropped from the page cache first. Medians of 3
runs unless the row says otherwise.

**The memory cap is emulated.** A container can't narrow its own memory limit, so a second process
(the "balloon") allocated 3.5 GB, touched every page and stayed resident, standing in for a
Firstline Standard install. That leaves the model about 4 GiB of the pod for its own memory and the
file cache, like the `4g` cap on ARM; a 4 GB balloon leaves about 3.5 GiB, like the `3584m` cap.
It is not a real app: it never sleeps, never builds, and can't be pushed to swap.

| Machine and memory | Threads | Runs | Load (s) | Read tok/s | Write tok/s | First patient (s) | Each next (s) | 10 patients (s) | 50 patients, estimate (min) | Own memory, peak (GiB) | Page reads from disk a run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ARM CAX21 (Neoverse N1), `4g` cap, beside real apps | 3 | 3 | 15.2 | 25 | 5.1 | 28.2 | 13.7 | 151 | 12 | 3.42 | 1,900–2,000 |
| Pod A, no balloon | 3 | 3 | 2.8 | 100 | 12.9 | 8.5 | 4.8 | 52 | 4.1 | 1.85 | 0 |
| Pod A, 3.5 GB balloon | 3 | 3 | 4.0 | 100 | 12.8 | 9.0 | 4.9 | 53 | 4.2 | 1.85 | 2,100–2,300 |
| Pod A, 3.5 GB balloon | 4 | 1 | 3.7 | 119 | 13.5 | 7.8 | 4.6 | 49 | 3.9 | 1.85 | 4,000 |
| Pod A, 4 GB balloon | 3 | 1 | 4.1 | 94 | 12.4 | 8.8 | 5.1 | 54 | 4.3 | 1.85 | 24,000 |
| Pod A, 3.5 GB balloon, Q4_0 file | 3 | 3 | 3.3 | 106 | 14.5 | 8.3 | 4.7 | 50 | 4.0 | 2.40 | 1,500–1,700 |
| Pod B, no balloon | 3 | 3 | 6.8 | 32 | 7.7 | 21.4 | 9.6 | 108 | 8.3 | 1.85 | 0 |
| Pod B, 3.5 GB balloon | 3 | 3 | 8.8 | 31 | 7.6 | 21.7 | 9.6 | 109 | 8.3 | 1.85 | 2,300–2,700 |
| Pod B, 3.5 GB balloon | 4 | 1 | 8.9 | 35 | 8.6 | 19.5 | 8.8 | 98 | 7.7 | 1.86 | 4,200 |
| Pod B, 4 GB balloon | 3 | 1 | 10.1 | 31 | 6.4 | 22.1 | 11.1 | 125 | 9.6 | 1.85 | 86,000 |
| Pod B, 3.5 GB balloon, Q4_0 file | 3 | 3 | 8.8 | 29 | 8.1 | 23.4 | 10.0 | 113 | 8.7 | 2.40 | 1,700–1,800 |

All 10 patients got the expected specialty in every run of every row (a speed test, not a
quality test). "Read" is the whole prompt (464 tokens) with the cache off. "Own memory" is what
llama.cpp allocated itself; page reads are the pod's, loading included. The 50-patient estimate
is loading, the first patient and 49 more at the "each next" time, without the wake.

What it shows:

- **8 GB is enough on x86 too.** Beside the 3.5 GB balloon the pod sat at its 7.45 GiB limit while
  the model answered, nothing was stopped by the kernel, and speed was the same as without the
  balloon on both processors. llama.cpp's x86 build keeps less of its own than on ARM and the Mac
  (1.7 GiB after loading, 1.85 GiB peak, against 3.3 and 3.4 GiB): its log shows 1.5 GiB of
  weights rearranged for the x86 fast path, against 3.0 GiB on ARM, and the rest read from the
  mapped file. So with 4 GiB it keeps about 2 GiB of the file cached and reads little from disk.
- **4 GB stays the recommended floor.** With about 3.5 GiB (the 4 GB balloon) pod A kept its speed
  and pod B lost about 15% on each patient, and they read the file from disk 10 and 35 times as
  often (24,000 and 86,000 page reads a run). These pods have fast local disks; a slow server disk
  would feel it, as the cold 3.5 GB run on ARM did.
- **Speed depends on the processor, not the memory.** Pod A answered each next patient in 4.9 s
  (1.2 s reading the patient part, 3.7 s writing about 48 tokens), pod B in 9.6 s (3.4 and 6.3 s),
  the ARM server in 13.7 s. Pod B's first patient is slow (21.7 s) because it reads the whole
  prompt at 31 tokens a second; from the second patient on, the cached fixed part hides that.
- **The 4th thread adds little.** `-t 4 -tb 4` was 6–8% faster a patient than `-t 3 -tb 3`: the 4
  vCPU are 2 cores with 2 threads each, so the 4th thread shares a core. Keep 3 beside the app
  (R3).
- **Sleep frees it, as on ARM.** 120 s after the last request llama.cpp's memory went from 3.9 GiB
  (1.85 its own, 2.0 file cache) to 0.23 GiB. The next request woke it and answered in 11.5 s on
  pod A and 29 s on pod B (loading, the whole prompt, writing); the one after reused the fixed
  part again (5.1 and 10.1 s).
- **Answer length (MG12).** Up to three specialties and a reason for the first: 58 tokens a
  patient against 49–50, 5.6 against 4.8 s on pod A and 10.8 against 9.6 s on pod B, about a
  minute more for a batch of 50 on pod B. As on ARM it named Internal medicine for most patients
  (9 of 10).

**Caveat: a best case for x86.** Each pod was pinned to 4 hardware threads of a large host and
ran steadily (runs within 3% of each other), and pod A's processor is newer and faster than what a
shared-vCPU server like a Hetzner CPX usually gives. The published figure for 4 x86 vCPU in
[Facts](#the-smallest-build-on-a-cpu) (5 tokens a second writing) is lower than both pods. So take
the memory result as settled for x86 (it doesn't depend on the processor's speed) and the speeds
as an upper bound: on a shared 4 vCPU x86 server plan on a speed between pod B's and the published
figure, about 8–10 minutes for 50 patients, which still fits the hourly default of R4.

**What this means for the 8 GB promise:** the model's side holds on x86 as on ARM (4 GB beside
about 3.5 GB of other use, asleep at 0.23 GiB between batches). What is still open is the real
server's side, which a balloon can't show: whether loading pushes the app's idle memory to swap (as
seen on ARM; these pods have no swap), and a web image build next to a held batch. Those stay in
Phase 2, on a real Standard install.

### Making it cheaper

28 Dec 2026, on Kyle's question: can we take anything from TensorFold (see
[Related work](#related-work-found-linked-not-repeated)), or other libraries or strategies, to run
the model as cheaply as possible on a low-cost server?

**How.** The R3 container as above (4 GB cap, `--cpus 4`, file mapped, no image part, JSON
schema, `-c 4096`), a newer image (`ghcr.io/ggml-org/llama.cpp:server` build 13741, commit
96585a55b), in a VM of our own on the same Mac mini (4 vCPU, 7 GiB). A new prompt shaped like the
real one: the fixed part first (instructions, the 11 specialties with a line each, the answer
shape; 346 tokens), then one of 10 made-up patients (83–118 tokens). Each patient has one obvious
specialty, and every run that finished gave the expected one for all 10 (a speed test, not a
quality test). Medians of 3 runs. **The Mac was not quiet**: other agents' work kept its load
average at 2–22 (12 cores), with Docker builds of the web image during some runs, so single
requests sometimes stalled (writing at 2–4 tokens a second); compare rows by their medians, and
small differences not at all. Rows compared in one sitting say so.

| Strategy | Measured effect | Memory (of the 4 GB) | Adopt? |
| --- | --- | --- | --- |
| **Fixed part first, prompt cache on** (llama.cpp's default) | Reading the prompt: 5.2 s for the first patient, 1.2 s for each next one (346 of about 445 tokens reused). One suggestion 7.2 s, then 3.2 s; 10 patients 36 s, against 71 s with the cache off | No change (3.3 GiB own) | **Yes** (R3) |
| Keep the cache over sleep (`--slot-save-path`, save and restore a slot) | Sleep empties the cache: the first request after waking took 13.6 s, nothing reused. Restoring a saved slot wakes the model and took 7.9 s (the restore itself 49 ms); the next patient then reused the 346 tokens (3.5 s) | 75 MB file a slot, on disk | No: saves about 2 s once a batch, and the file holds the last patient's note on disk, in the model's own form |
| Two patients at once (`--parallel 2 -c 8192`) | 10 patients sent together: 40 s, against 62 s on one slot with the 10 sent together and 36 s sent one after another. Each slot misses the cache on its first patient, and two answers written together took about 4.5 s each, against 2.5 s alone | 3.6–3.7 GiB own (the file cache squeezed to 0.3 GiB) | No: no faster than one after another on 4 cores |
| Four at once (`--parallel 4 -c 16384`) | Stopped by the kernel, out of memory, in 2 of 3 runs at 4 GB; the third took 51 s. With the Q4_0 file (below) four fit and took 42 s | 3.9 GiB own (Q4_0: 3.4–3.5) | No |
| **Threads** (`-t`, `-tb`) | Reading / writing, tokens a second: `-t 2` 43 / 13; `-t 3` 61 / 18; **`-t 4` 80 / 20**; `-t 3 -tb 4` 75 / 17; `-t 4 -tb 2` 40 / 13 | No change | **Yes**: both equal to `--cpus` (R3) |
| 8-bit attention cache (`-ctk q8_0 -ctv q8_0 -fa on`) | Same speed within the noise (4K: 89 / 24 against 72 / 14; 8K: 75 / 18 against 75 / 19) | Cache 104 → 55 MiB at 4K, 168 → 89 MiB at 8K | No: 50–80 MiB isn't worth a setting |
| Q4_0 file, rearranged at load ([mradermacher i1-Q4_0](https://huggingface.co/mradermacher/medgemma-2-E4B-it-i1-GGUF), 5.19 GB), against Q4_K_M | Same specialty for all 10 patients in every run. Reading 94 against 86, writing 22 against 22 tokens a second; one suggestion 7.2 against 7.3 s (medians over 33 and 96 requests) | 2.8 against 3.3 GiB own | **No.** *Since then* on two x86 pods beside a 3.5 GB balloon: writing 14.5 against 12.8 and 8.1 against 7.6 tokens a second, but it wrote longer answers (53–54 tokens against 48–49) and read slower on the AVX2 processor, so a patient took 4.7 against 4.9 s and 10.0 against 9.6 s; 2.4 against 1.85 GiB own there ([Measured on an x86 CPU pod](#measured-on-an-x86-cpu-pod-4-vcpu-8-gb)). The docs keep Q4_K_M from ggml-org (R7) |
| Drafting with Gemma 4 E4B's MTP assistant ([GGUF](https://huggingface.co/AtomicChat/gemma-4-E4B-it-assistant-GGUF), Q8_0, 99 MB; `--spec-type draft-mtp`) | 47% of drafted tokens accepted; writing 22 against 23 tokens a second; same answers. No MedGemma assistant exists; this one belongs to the general Gemma 4 E4B | +0.2 GiB own | No: on a CPU, checking the drafts costs about what they save |
| N-gram drafting (`--spec-type ngram-mod`) | No drafts made on these short answers; no change | No change | No |
| ik_llama.cpp ([source](https://github.com/ikawrakow/ik_llama.cpp), commit c11dbea, built from source in 5 minutes; supports Gemma 4 E4B on the CPU; needs `--jinja` for the model's chat template) | Same answers. Reading 157 against 92 tokens a second, writing 21 against 24; 10 patients 32 s against 38 s (medians, mainline's image run alongside in the same sitting). Its run-time repacking (`-rtr`) reads the whole file into memory and was stopped, out of memory, at 4 GB | 0.5 GiB own (it computes from the mapped file; 3.5 GiB of the file stays cached), against 3.4 GiB | **No.** On the 8 GB ARM server it read the file from disk for every token under a 3.5 GB cap: 0.6 tokens a second writing, 13 minutes for 10 patients ([Measured on an 8 GB ARM server](#measured-on-an-8-gb-arm-server-cax21)). It needs the whole file cached, about 6 GB; and no official image, no sleep on idle |
| **Skip unchanged patients** | Not measured: a patient whose fields haven't changed since the last suggestion is not sent again (the input fingerprint, D8; [triage-specialty.md](triage-specialty.md), When it runs) | – | **Yes**, already in the plan |

What it shows:

- **Reading the prompt is the cost the cache removes.** The fixed part is three quarters of each
  prompt; with it first and identical for every patient (same specialty order, no date, counts or
  patient details in it), the server reads only the patient part from the second patient on. Any
  change in the fixed part (an edited specialty list) costs one full read, then it is cached again.
- **Sleep empties the cache**, which is fine: the first patient of each batch fills it again.
  Saving and restoring a slot would win about 2 s a batch and leave patient text on disk.
- **More slots don't help on 4 cores.** Writing was limited by the cores here, not by memory, so
  two answers at once took almost twice as long each, and every extra slot reads the fixed part
  once more. Four slots don't fit in 4 GB.
- **Threads equal to the cores given.** Fewer threads lose speed in proportion, and fewer batch
  threads than threads (`-t 4 -tb 2`) made reading slow and the runs jumpy. On a shared-vCPU
  server expect the same kind of jumps as on our busy Mac, so batches, not buttons (R4).
- **The attention cache is small already.** Only 4 of the model's 42 layers keep a full-length
  cache; 20 keep a window of the last 512 tokens and 18 reuse an earlier layer's, so 4K costs
  104 MiB and 16K 296 MiB (3.5 GiB own in all). Longer contexts fit in 4 GB if a request ever needs
  one.
- **Q4_0 against Q4_K_M: a tie here.** Q4_0 needs 0.5 GiB less of its own memory but wasn't
  faster where it counts. On x86 it may differ: llama.cpp's x86 build rearranges Q4_0 and Q4_K
  weights for its fast path but not Q8_0 or Q6_K (`ggml/src/ggml-cpu/repack.cpp`), and the Q4_K_M
  file keeps 216 of its tensors in Q8_0 (the Q4_0 file none). Phase 2 runs both on the x86 test
  server; until then the docs keep Q4_K_M from ggml-org (R7). *Since then:* on x86 it was no
  faster a patient either (4.7 against 4.9 s on an AVX-512 processor, 10.0 against 9.6 s on an
  AVX2 one), and it kept more of its own memory there, not less (2.4 against 1.85 GiB)
  ([Measured on an x86 CPU pod](#measured-on-an-x86-cpu-pod-4-vcpu-8-gb)). Q4_K_M stays.
- **ik_llama.cpp reads prompts faster and keeps little of its own.** It read prompts about 1.7
  times as fast and wrote slightly slower, and it held 0.5 GiB of its own memory, against 3.4 GiB
  for llama.cpp's rearranged copy of the weights; the rest is file cache the kernel can drop. It
  has no sleep on idle, which matters less when so little is its own. *Since then:* on the 8 GB
  ARM server that file cache turned out to be the catch. Capped at 3.5 GB, the kernel kept dropping
  it and ik_llama.cpp read the file from disk for every token, about eight times slower than
  llama.cpp ([Measured on an 8 GB ARM server](#measured-on-an-8-gb-arm-server-cax21)). It isn't
  a candidate for a server shared with the app.
- **On x86, writing is the larger cost.** At the published 5 tokens a second a 50-token answer
  takes about 10 s, against under 2 s to read a patient once the fixed part is cached (our
  estimate). Shorter answers are then the main lever: about 2 s a suggestion for every 10 tokens
  fewer ([MG12](#open-questions)). *Measured since* on two x86 pods: writing 3.7 and 6.3 s,
  reading the patient part 1.2 and 3.4 s
  ([Measured on an x86 CPU pod](#measured-on-an-x86-cpu-pod-4-vcpu-8-gb)).

**Hourly batch estimate.** On our test machine: wake 6–15 s, the first patient 7.2 s, each next
one 3.2 s, so 50 patients in about 3 minutes (6 before). On a 4 vCPU x86 server, from the published
speeds in [Facts](#the-smallest-build-on-a-cpu) (our estimate): the first patient about 17 s, each
next about 12 s, so about 10 minutes for 50 (about 15 without the prompt order). On the 8 GB ARM
server (measured with 3 cores): wake 15 s, the first patient 28 s, each next one 14 s, so about
12 minutes for 50. On two rented 4 vCPU x86 pods (measured with 3 threads, a best case): wake
4–9 s, the first patient 9 and 22 s, each next one 4.9 and 9.6 s, so about 4 and 8 minutes for 50.
An hourly schedule has room for each.

#### Low-cost servers (looked up, not tried)

Hetzner Cloud plans with 8 GB, price a month excluding VAT (a public IPv4 address adds €0.50),
read 28 Dec 2026:

| Plan | Cores | vCPU | Memory | € a month | Orderable now |
| --- | --- | --- | --- | --- | --- |
| CX33 | Shared, Intel or AMD | 4 | 8 GB | 8.49 | No, "not available" |
| CAX21 | Shared, Ampere Altra (ARM) | 4 | 8 GB | 10.49 | No, "not available" |
| CPX32 | Shared, AMD | 4 | 8 GB | 29.99 (Helsinki) to 35.49 (Nuremberg); €0.048 an hour | Yes |
| CCX13 | Dedicated, AMD | 2 | 8 GB | 36.49 (Helsinki) to 42.99 (Nuremberg) | Yes |
| CCX23 | Dedicated, AMD | 4 | 16 GB | 72.99 to 85.99 | Yes |

CPX and CCX prices are from the price data behind Hetzner's own [cloud pages](https://www.hetzner.com/cloud/general-purpose/)
(`/_resources/app/data/bench/cloud_data.json`). Hetzner's [Cost-Optimized page](https://www.hetzner.com/cloud/cost-optimized/)
lists CX and CAX as "not available" without a price; their prices are from Hetzner's 15 June 2026
price table as copied by [Northflank](https://northflank.com/blog/hetzner-cloud-server-price-increases)
and [cloudspend](https://cloudspend.xyz/article/hetzner-price-increase-2026/) (Hetzner's own table
page no longer loads).

- **Shared or dedicated.** Shared vCPUs (CX, CPX, CAX) vary with the neighbours, as our busy Mac
  did; fine for batches. Dedicated (CCX) is steady, but at 8 GB it has 2 vCPUs, about half the
  speed, and since June 2026 it costs more than a shared plan with 4.
- **ARM (CAX).** Its Ampere Altra (Neoverse N1) cores have the dot-product instructions
  (`asimddp`) but not the 8-bit matrix ones (`i8mm`) or SVE
  ([Arm N1 manual](https://developer.arm.com/documentation/100616/latest/),
  [Spare Cores, CAX21](https://sparecores.com/server/hcloud/cax21)). llama.cpp then uses its
  dot-product kernels for the rearranged 4-bit weights, the same kernels the official image chose
  in our test (it reported DOTPROD, not i8mm), and each vCPU is a whole core. So CAX suits this on
  paper. *Since then:* measured on Kyle's own CAX21, beside his other apps (MG11,
  [Measured on an 8 GB ARM server](#measured-on-an-8-gb-arm-server-cax21)): 5 tokens a second
  writing on 3 cores, 25 reading, 4 GB enough.
- **For the Phase 2 x86 check:** CPX32, the same 4 vCPU / 8 GB as Firstline's tested minimum,
  billed by the hour (a few hours of tests cost well under €1). Kyle chose his own ARM server
  instead (MG11). *Since then:* x86 measured on two rented CPU pods of the same size instead
  (MG13, [Measured on an x86 CPU pod](#measured-on-an-x86-cpu-pod-4-vcpu-8-gb)).

## Ground every request shares

### Decisions

**D1. Optional, off by default, never required.** No feature in Firstline depends on a model.
Every request has a "without a model" path that is today's behaviour or a rule-based one.

**D2. One connection setting** (R1). Address, key and model name stay in the web app's environment
(`MEDGEMMA_URL`, `MEDGEMMA_API_KEY`, `MEDGEMMA_MODEL`), like `TRANSLATION_SERVICE_URL`. Where it
runs, the schedule, "fast enough for Suggest now" and the outside-service acknowledgement are admin
settings. *Rejected:* separate code paths for OpenRouter and local runtimes (one API covers both).

**D3. The server says what is on.** `/api/server-info` (`apps/web/app/api/server-info/route.ts`)
gains `medgemma: { available, features, suggestNow, nextRunAt }`. Phones and the web read it, as
they do for push and the staff bot.

**D4. Without it, buttons show greyed, with a link** (MG4). As built: disabled, "Needs MedGemma, an
optional local model", and the docs link from `packages/shared/src/medgemma/docsLinks.ts`. An
admin switch **hides them all** (MG4, Phase 0). With an outside service the line stays (the
greyed state only shows when nothing is connected).

**D5. Suggestions only.** A suggestion is shown as a suggestion, with its short reason, and a
person picks it, changes it or ignores it. Nothing is saved to the chart because the model said so.
Answers must be one of the allowed values (the organisation's specialties, known operations);
anything else is dropped. Where the runtime allows it, the answer is forced into a JSON shape.

**D6. Least data out.** Each request sends only the fields it lists, never names, contact details
or record numbers. Text typed by patients (Telegram intake) is treated as data: the answer must
still be one of the allowed values (D5).

**D7. Beta.** MedGemma features carry the **Beta** mark until a clinician of that field has looked
them over (`apps/docs/content/docs/admin/beta-features.mdx`).

**D8. A record of suggestions, without prompt text** (MG5). One table, `medgemma_suggestions`:
request, patient (or case), a fingerprint of the input fields (to know when details changed; not
the text), the suggestion and reason, model name, where it ran, made at, and the outcome (waiting,
taken, changed, ignored) with who and when. A batch suggestion waits here until triage acts on it.
It is patient data: deleted with the patient, in backups, in demo spaces.

**D9. Batches by default, buttons only when fast** (R4). The batch runner starts from
`apps/web/instrumentation.ts` like the existing sweeps.

**D10. Free memory before each batch on this server** (R5); postpone and tell the admins.

### Admin

**System Tools → MedGemma**, beside Translation Service:

- Status: address reached, model name, where it runs, last batch (when, how many, how long), next
  batch, last error.
- Where it runs: our own machine · this server · an outside service (warning and tick, R6).
- Schedule: every 1 · 3 · 6 · 12 · 24 hours, **Run now**; "fast enough for Suggest now".
- One switch per request; **Hide MedGemma buttons** (MG4).
- A test prompt. Secrets only as a hint (they stay in env).

### Docs page

`apps/docs/content/docs/admin/medgemma.mdx` (the greyed buttons link there). Now: planned, the
smallest build only (MG3). With Phase 0 it says: the three places a model can run and what each
needs (R2, R3, R6), a tested recipe for the own-machine route (llama.cpp server or Ollama), the env
vars, the schedule, how to check it works, Google's terms, and the outside-service warning.

## Phases

### Phase 0: common ground

- [ ] Connection settings, health check, `/api/server-info` flag, admin section (web first)
- [ ] Hide-buttons switch; greyed state reads the flag
- [ ] `medgemma_suggestions` table and its side lists (baseline, backups, deletion, demo spaces)
- [ ] Free-memory reading checked inside the web container
- [ ] Docs page; requirements page row ("MedGemma: your own machine, or this server with 4 GB
  free: 12 GB+, or 8 GB on the Standard install")

**Done when:** on a local stack with llama.cpp server on another port, the admin section shows the
model and the test prompt answers; with the env unset, every MedGemma button is greyed with a
working link, and hidden when the switch is on.

### Phase 1: triage specialty suggestion (MG1)

From [triage-specialty.md](triage-specialty.md): the batch runner, the suggestion in the Specialty
cell, Suggest now on fast connections, the outside-service rules.

### Phase 2: the Firstline model container (R3)

- [ ] `docker-compose.medgemma.yml`: llama.cpp server image, model volume, the settings in R3
  (4 GB cap with swap equal to it, memory-mapped, no image part, 4K context, one request at a
  time, threads equal to the cpus, sleep on idle), internal port only
- [x] Repeat the 4 GB run of [Measured](#measured-the-model-in-a-memory-capped-container) on an
  8 GB server before the docs promise 8 GB: ARM measured on CAX21 (MG11), x86 measured on a RunPod
  CPU pod (MG13, a balloon standing in for the app); the Q4_0 file against Q4_K_M on x86 (Q4_K_M
  stays). `--parallel 2` was not repeated: it was no faster on 4 cores in
  [Making it cheaper](#making-it-cheaper), and the x86 pods' 4 vCPU are 2 cores. ik_llama.cpp is
  out (measured on ARM: it needs the whole file cached)
- [ ] Measure the first start of the model on the Standard install with the page cache full: how
  much of the app's idle memory goes to swap, and whether the app notices (R5)
- [ ] Phase 1's prompt builder puts the fixed part first and the patient last (R3)
- [ ] The docs recipe for servers with 12 GB or more, and 8 GB on the Standard install (MG10); the
  free-memory postpone shown in admin

- [x] Builds and the model (MG10, below): the hold, the check before every patient, its admin
  line, the capped container in the docs; checked on the 8 GB ARM server with a build-sized
  memory balloon
- [ ] A real web image build on the 8 GB test server with the model asleep and a batch held (the
  balloon stood in for it)

**Done when:** on an 8 GB test server with the Standard install (x86, and ARM like the CAX21 the
measurements ran on), hourly batches run in the 4 GB container, the kernel stops nothing else,
the model's memory is free again two minutes after each, and a web image build run at the same
time as a batch finishes without either being
stopped by the kernel.

#### Builds and the model (MG10)

Kyle: "I'd like to add in some sort of ability to pause the medgemma run on the server when the
app is being built ... to limit the amount of crashes I think that's important."

The web image build and the model are the two largest memory users on a small server (a fresh
build of the web image peaked at about 3.9 GB above idle on our build machine; the model holds
up to 4 GB while it answers). They must not run at the same time on an 8 GB server. The model
sleeps when idle (R3, `--sleep-idle-seconds`), so between batches it holds under 1 GB: the only
clash is a batch running during a build. As built (branch `feat/medgemma-pause`):

- **The check before every patient.** A batch asks one function, `mayContinue()`
  (`apps/web/lib/medgemma/pauseGate.ts`), before every patient: of the "look first" batch, the
  triage batch, Run now and a run for some patients. It answers run, or pause with the reason
  (the hold, or memory). A pause stops the batch there: the patient being read finishes (one
  request, 5–30 s), the others stay waiting and go first in the next batch (oldest first), which
  is tried a minute later, not at the next slot. The 4 GB check before a batch (R5) also tries
  again a minute later now, so a paused batch goes on as soon as the memory is back.
- **The hold, for an update that builds on the server.** Before it builds, a deploy calls
  `POST /api/medgemma/hold` (`{"minutes": 30}` at most) with the deploy token
  (`MEDGEMMA_HOLD_TOKEN`, a Bearer header, compared in constant time, wrong tokens limited per
  address); `DELETE` ends it; `GET` says held or not and whether the model is idle (no request for
  120 s, so asleep), so a deploy script can wait for the model to sleep before it builds (3
  minutes at most). Without the token set, the route answers 404. The hold is kept in
  `medgemma_settings` with until when, why, and the commit of the process that took it. It ends
  when its time runs out or when a process of another commit starts (the new version is up), so
  a failed build can't pause suggestions for more than 30 minutes. No patient data goes in or
  out. The app only stops sending work; the model goes to sleep on its own: nothing needs the
  Docker socket or rights to stop containers, and a failed deploy can't leave the model stopped.
- **The memory check, for builds started any other way** (Coolify's dashboard, a git auto-deploy,
  a backup, another app). When the model runs on this server, the check reads the available
  memory (`/proc/meminfo`) and Linux's memory pressure (`some avg10` in `/proc/pressure/memory`,
  where the kernel has it): under 1.5 GB available, or over 20, it pauses. 1.5 GB because on the
  8 GB ARM server at least 1.8 GB stayed available during every batch with the model loaded; it
  has to sit below the 4 GB start gate, which counts memory the model then takes. The numbers are
  `MEDGEMMA_MIDBATCH_MIN_FREE_GB` and `MEDGEMMA_MIDBATCH_MAX_PRESSURE` in
  `packages/shared/src/medgemma/pause.ts`.
- **The admin line.** System Tools → MedGemma says "Suggestions paused while the server
  updates" or "Suggestions paused: server memory is low (1.2 GB free)", with when it tries
  again. Low memory tells the admins once a day (the same notice as the 4 GB check); an update's
  hold does not, as it is planned. The words are shared (`medgemmaPauseLine`); the phone has no
  MedGemma admin section yet.
- **Last resort: the container's cap.** The documented container (R3, the docs page) has the
  4 GB cap with no swap of its own, `oom_score_adj` 1000 (the kernel's first choice when memory
  runs out), a restart policy and a `cpus` limit leaving one core to the app. At worst the kernel
  stops the model: that batch is lost and tried again later, the app keeps running.
- Self-hosters who build elsewhere (a registry image) never need the hold; the memory check
  still covers them.
- Coolify's pre-deployment hook runs in the old container after the image is built
  (`docker-compose.web.yml`, top comment), so it can't take the hold before a build. Firstline's
  own deploy runs over SSH as `gh-deploy` into a script on the server; the lines that take the
  hold there are in the pull request for the lead to apply. Production runs no model, so the
  hold there only proves the path.

##### Checked on the 8 GB ARM server (1 Jan 2027)

The branch's own gate, memory check, batch loop and model client (bundled with esbuild, run with
bun in a container the way the web app runs, reading the server's `/proc`), against the real
model in the documented container (`--memory 4g --memory-swap 4g --oom-score-adj 1000 --cpus 3
--restart unless-stopped`, `-t 3 -tb 3`, `--sleep-idle-seconds 120`, under `nice`), on the CAX21
beside two Firstline test installs and a small model service of its own. 30 patients (the 10
made-up patients of Making it cheaper, three times). After the 4th, a memory balloon ramped in
128 MB steps towards 3.9 GB, the size of a web image build, growing only while more than 1.2 GB
stayed available (a real build would not wait; the server's apps should not pay for the test), held 150 s at full
size, then let go. A watchdog stood by to stop everything at under 700 MB available or 300 MB
more swap; it never fired.

| What | Result |
| --- | --- |
| Pause within one patient | Available fell under 1.5 GB at 08:14:55, 12 s into the 4th patient; that patient finished at 08:14:57 and the gate paused before the 5th ("Suggestions paused: server memory is low (1.3 GB free)"). No patient started after the floor was crossed |
| While the balloon grew and held | The model slept 120 s after its last request (3.9 GB to 0.6 GB); the balloon then reached 3,968 MB. Tries every minute: 3 paused by the floor (1.2–1.3 GB), 3 held by the 4 GB start gate (1.5 GB) |
| Resume | The balloon let go at 08:20:15; the next try at 08:20:57 started with the 5th patient and read the other 26 without a pause. 30 of 30 answers were the expected specialty; 13.6 s a patient (median) |
| Swap | +51 MB at most (the first start, below: +278 MB) |
| Available memory, lowest | 1,198 MB |
| Memory pressure (`some avg10`), highest | 14.6, while the model loaded from a cold disk cache; under 1 while it answered. The pressure limit never paused the batch |
| The apps' health | Both Firstline test installs' `/api/health`: 200 in all 99 samples each (every 10 s), median 42 ms, 100 ms at most |
| The model container | Peaked at its 4 GB cap (own memory plus the file's cache); the kernel stopped nothing |

The first start of the run found the model awake (it loads in full at start and sleeps 120 s
later): the 4 GB start gate kept the batch waiting, as it should, while the balloon grew beside
the awake model and pushed 278 MB of the apps' idle memory to swap. That start was stopped by
hand; the second waited for the model to sleep first. Both numbers held: 1.5 GB caught the
balloon at once, and 20 left room for a model loading from a cold cache (11–15). Not measured: a
real image build instead of the balloon (Phase 2).

### Phase 3 and 4

[diagnosis-to-operation.md](diagnosis-to-operation.md), then [explain-plan.md](explain-plan.md).

## Risks

- Quality is unknown for this use until tried on cases; each request says how to check it.
- Arabic and other languages: not verified for MedGemma. Check before relying on it for Arabic
  intake text.
- The thinking habit (Facts) made free-text answers run out of tokens in our test; with a JSON
  schema the answer came in 55 tokens. Phase 1 always sends the schema and keeps a generous limit.
- The 4 GB figure was measured on Apple silicon, on an 8 GB ARM server beside other apps and on
  rented x86 pods beside a balloon standing in for the app (faster processors than a shared vCPU).
  A real 8 GB x86 server with the Standard install is still checked in Phase 2 (swap on start,
  builds) before the docs promise it.
- On an 8 GB server a build and a batch together could run out of memory; the hold and the check
  before every patient keep them apart, and the container's cap and `oom_score_adj` make the
  model the kernel's first choice if they don't (Builds and the model).
- An outside service answers with a different model than MedGemma; its suggestions are checked
  the same way, and the record shows which model made each.
- Revisit before outside testers: what Google's terms and each country's rules mean for an
  organisation using suggestions in triage.

## Writing a request

Each file: **Kyle's words** (if any) · **Who and where** · **Today without a model** ·
**What the model gets** (fields, nothing more) · **What it gives back** (shape, allowed values) ·
**How it shows** · **How we check it helps** · **Edge cases** · **Phase** · **Questions**.

## Open questions

For the board **medgemma** (https://questions.testing.firstline.care/b/medgemma), each with the
recommended answer first.

MG6–MG13 are answered (see [Decisions from Kyle](#decisions-from-kyle)). None is open.

## Tracking

| Phase | Status |
| --- | --- |
| 0 common ground | Not started (greyed buttons exist) |
| 1 triage specialty | Not started |
| 2 model container | 4 GB cap measured (R3); cheaper settings measured (Making it cheaper); 8 GB ARM server measured beside other apps; x86 measured on rented CPU pods (MG13); builds and the model built (hold, check before every patient, admin line), checked on ARM |
| 3 diagnosis to operation | Not started |
| 4 explain a plan | Not started |

Next task: Phase 0 on its own branch.
