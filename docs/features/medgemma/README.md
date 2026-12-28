# MedGemma: feature requests for an optional model

Status: plan, round 2, nothing built except the greyed buttons. Round 1 was written 28 Dec 2026 on
`docs/my-cases-followups`; this version folds in Kyle's answers to MG1–MG5 and is written on
`docs/medgemma-round2` from `main` at 17308fb2. Facts were read on the pages linked, 28 Dec 2026.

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
| MG2 | How does Firstline reach the model? | **Both**: an outside service such as OpenRouter if an organisation wants it, and a model on the same server, woken up on a schedule; leaning to a 12–16 GB VM | [Running it](#running-it) (recommendation, open as MG6–MG8) |
| MG3 | Which build do the docs recommend? | **Only the smallest**: E4B, or E2B if it exists | No MedGemma E2B exists ([facts](#facts)). Docs show the E4B 4-bit build only |
| MG4 | Greyed buttons for everyone? | Greyed with a link; an admin switch hides them all | D4 as written; the switch is in Phase 0 |
| MG5 | Keep a record of suggestions? | Yes, without the prompt text | D8; the record also holds batch suggestions until someone acts on them |

## Requests

| File | Who it helps | Without a model | Status |
| --- | --- | --- | --- |
| [triage-specialty.md](triage-specialty.md) | Triage staff picking a patient's specialty | Triage picks by hand, as today | First (MG1) |
| [diagnosis-to-operation.md](diagnosis-to-operation.md) | Planners and clearing clinicians: free-text diagnosis → planned operation and minutes | Typed by hand; minutes from learned durations | Proposed |
| [explain-plan.md](explain-plan.md) | Planners reading a suggested plan | The one-line plan Suggest a plan writes | Proposed, last |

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
  [llama-server docs](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)); not yet
  tried with this model.
- So one triage suggestion (a prompt of about 500 tokens, a short JSON answer, maybe the thinking)
  takes roughly **20–80 seconds on 4 vCPU** and **5–35 seconds on 8 cores** (our estimate from
  the speeds above). Fine for a batch; too slow for a button on a 4 vCPU machine.

**Firstline's own server** (`apps/docs/content/docs/self-hosting/requirements.mdx`): 4 vCPU / 8 GB
is the tested minimum for every feature. Idle use is ~2 GB (Standard) to ~4.5 GB (Full), plus about
2.5 GB while a new web version builds. Model memory (6–7 GB) on top: ~9 GB (Standard), ~11.5 GB
(Full). **The model does not fit on the 8 GB server**, even only while it runs; it fits on a 16 GB
one.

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
validate. **Firstline doesn't ship or host the weights**; the organisation downloads them and
accepts the terms itself.

## Running it

Kyle's design, tested against the facts above. A recommendation he can accept or change (MG6–MG8).

**R1. One connection, three places it can point.** Settings: address, key (optional), model name,
and where it runs: **our own machine** (a VM or PC the organisation runs), **this server** (the
Firstline model container, R3), or **an outside service** (OpenRouter or similar, R6). All three
speak the same OpenAI-style API (llama.cpp server, Ollama and OpenRouter all do), so Firstline has
one client. *Agrees with the lead's reading.*

**R2. Recommended: the organisation's own VM, 16 GB and 8 vCPU.** Memory: 12 GB is enough for the
4-bit E4B (6–9 GB at peak), as Kyle thought. Cores matter more for speed: 4 vCPU writes about 5
tokens a second (20–80 s a suggestion), 8 vCPU about 8–11. So: **4 vCPU / 12 GB is enough for
batches; 8 vCPU / 16 GB for "Suggest now" buttons.** Still sovereign: nothing leaves the
organisation. *Agrees, with the cores added.*

**R3. Optional: the Firstline model container, on servers with 16 GB or more.** A compose file
like `docker-compose.translation.yml`, with the llama.cpp server image, the 4-bit E4B file the
admin downloads after accepting Google's terms, `--sleep-idle-seconds 120`, and a memory limit on
the container (8 GB) so that if memory runs out, the kernel stops the model and not the database
or the web app. Batches only (R4). *Disagrees in part with the lead's reading:* on the tested
8 GB server it never fits (see Facts), so the docs say "16 GB or more" plainly instead of letting
the free-memory check postpone every batch.

**R4. Triage suggestions in scheduled batches.** The admin picks every 1, 3, 6, 12 or 24 hours
(default 1 hour), plus **Run now**. Each batch takes new patients with no specialty and a chief
complaint or diagnosis, and no suggestion for their current details yet; at most 50 a batch, and it
stops before the next one is due. The model wakes for the batch (5–35 s) and sleeps after (R5). On
a connection the admin marks as fast enough (R2, or an outside service), triage also gets a
**Suggest now** button on a row. *Agrees with Kyle and the lead.*

**R5. No pausing other services; check free memory instead.** Only translation (~2 GB) would free
real memory, and it and video calls are things staff are using. Before each batch on **this
server**, Firstline reads the free memory; under 8 GB free, it postpones the batch to the next
slot and tells the admins once a day ("MedGemma waited: 2 GB free, it needs 8"). Phase 0 checks
that the web app's container sees the server's real free memory (`/proc/meminfo`). *Agrees with
the lead's reading.*

**R6. Outside service: off by default, with a plain warning.** Turning it on shows: "Patient text
(the fields below) will leave your server and go to <address>. MedGemma is not offered there; a
general model will answer." The admin ticks that they have read it. Firstline then sends only the
fields each request lists (no names, contact details or record numbers), sets OpenRouter's `zdr`
on every request, and never turns on its web search or tools. The record (D8) keeps which model
answered. *Agrees with the lead's reading, plus the two facts that change it: no MedGemma there,
and the agreement's conditions.*

**R7. Only the smallest build is documented** (MG3): 4-bit E4B, file and memory as in Facts. The
16-bit build and 26B are not in the docs. Gemma 4 E2B (general, lighter) is not offered unless
Kyle says so (MG9).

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
- [ ] Docs page; requirements page row ("MedGemma: your own machine, or this server at 16 GB+")

**Done when:** on a local stack with llama.cpp server on another port, the admin section shows the
model and the test prompt answers; with the env unset, every MedGemma button is greyed with a
working link, and hidden when the switch is on.

### Phase 1: triage specialty suggestion (MG1)

From [triage-specialty.md](triage-specialty.md): the batch runner, the suggestion in the Specialty
cell, Suggest now on fast connections, the outside-service rules.

### Phase 2: the Firstline model container (R3)

- [ ] `docker-compose.medgemma.yml`: llama.cpp server image, model volume, sleep on idle, memory
  limit, internal port only
- [ ] The docs recipe for servers with 16 GB or more; the free-memory postpone shown in admin

**Done when:** on a 16 GB test server, hourly batches run and the model's memory is free again two
minutes after each.

### Phase 3 and 4

[diagnosis-to-operation.md](diagnosis-to-operation.md), then [explain-plan.md](explain-plan.md).

## Risks

- Quality is unknown for this use until tried on cases; each request says how to check it.
- Arabic and other languages: not verified for MedGemma. Check before relying on it for Arabic
  intake text.
- The thinking habit (Facts) can make answers slow or empty with short limits; Phase 1 tests a
  forced JSON shape and a generous limit.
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

| # | Question | Recommended |
| --- | --- | --- |
| MG6 | Where should the model run? | One connection: own VM recommended (4 vCPU / 12 GB for batches, 8 vCPU / 16 GB for buttons); Firstline container only on servers with 16 GB+; outside service optional (R1–R3) |
| MG7 | When do triage suggestions run? | Every hour by default (1/3/6/12/24), Run now, and Suggest now only on fast connections (R4) |
| MG8 | Outside services such as OpenRouter? | Allowed, off by default, warning and tick, only the listed fields, ZDR on every request (R6) |
| MG9 | No MedGemma E2B exists. Offer the general Gemma 4 E2B as a lighter option? | No: MedGemma E4B 4-bit only, for now (R7) |

## Tracking

| Phase | Status |
| --- | --- |
| 0 common ground | Not started (greyed buttons exist) |
| 1 triage specialty | Not started |
| 2 model container | Not started |
| 3 diagnosis to operation | Not started |
| 4 explain a plan | Not started |

Next task: answers to MG6–MG9, then Phase 0 on its own branch.
