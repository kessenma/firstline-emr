# MedGemma: feature requests for an optional local model

Status: a folder of requests, nothing built. Written 28 Dec 2026 on `docs/my-cases-followups`,
read on `origin/feat/my-cases` at 82a15dd6. Model facts read on Google's pages on 28 Dec 2026.

## Goal

Kyle (round 2 of My cases, notes on Q34 and Q39):

> I'd also like to start up a folder for "med gemma feature requests" that can ping that LLM once
> we build it in and for orgs that are using it. The other main feature I am building is for the
> triage staff to be assisted by that LLM to help with assigning patients to the right specialty.

> don't want to make it needed for orgs with low PC compute ... For orgs that don't have it
> enabled can just have the buttons or sections that would be available grayed out. and to link to
> the future docs page explaining medgemma and how to set it up and its compute requirements.

So: one place that lists what a local MedGemma could do in Firstline, the ground every request
shares (how Firstline reaches the model, greyed buttons, the docs page), and one file per request.

## Requests

| File | Who it helps | Without a model | Status |
| --- | --- | --- | --- |
| [triage-specialty.md](triage-specialty.md) | Triage staff picking a patient's specialty | Triage picks by hand, as today | Proposed, first |
| [diagnosis-to-operation.md](diagnosis-to-operation.md) | Planners and clearing clinicians: free-text diagnosis → planned operation and minutes | Typed by hand; minutes from learned durations | Proposed |
| [explain-plan.md](explain-plan.md) | Planners reading a suggested plan | The reason list Suggest a plan already writes | Proposed, last |

A new request is a new file with the same headings (see [Writing a request](#writing-a-request)).

## Related work found (linked, not repeated)

- Triage today: [triage page](../../../apps/docs/content/docs/clinicians/triage.mdx) (status,
  priority, specialty; picking a specialty notifies its clinicians).
- Specialties are tables now (fields and specialties):
  [specialties-and-demo-entry](../specialties-and-demo-entry/README.md),
  `apps/web/db/schema/specialties.ts`.
- Suggest a plan (rules, no model): [my-cases/next.md](../my-cases/next.md) §4, and
  `packages/shared/src/my-cases/suggest.ts` on `origin/spike/my-cases-next`.
- No other branch or plan holds triage assistance or model work: searched the names of the 393
  remote branches, every branch's `docs/features/` file list, and commit messages for triage,
  gemma, LLM and ollama (28 Dec 2026). The only model service in the repo is translation.

## What MedGemma is (cited)

| Version | Released | Sizes | Notes |
| --- | --- | --- | --- |
| **MedGemma 2** | 3 Dec 2026 | **E4B** (effective 4B, multimodal, 128K context) and **26B MoE** (about 4B active per token, 256K context) | Built on Gemma 4; adds tool calling and grounding in supplied material ([model card](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card); [releases](https://gemma.ai/models/releases/)) |
| MedGemma 1.5 | 13 Jan 2026 | 4B multimodal | Better medical records and imaging than 1 ([model card 1.5](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card-v1.5)) |
| MedGemma 1 | 20 May 2025 | 4B multimodal, 27B text-only, 27B multimodal | ([model card 1](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card-v1)) |

**Computer each needs** (MedGemma 2, Google's table,
[Get started](https://developers.google.com/health-ai-developer-foundations/medgemma/get-started)):

| Build | Memory to run | Google recommends | Examples Google gives |
| --- | --- | --- | --- |
| E4B, 4/8-bit (`.litertlm`) | about 4–5 GB | 12 GB+ | Phones, tablets, desktops (macOS, Windows, Linux) on CPU or GPU |
| E4B, 16-bit | about 18 GB | 24 GB+ | One 24 GB GPU (L4, RTX 4090) or a 24 GB+ Mac |
| 26B MoE, 16-bit | about 58 GB | 80 GB+ | A100 80 GB, H100 |

Ways to run it, from the same page: Hugging Face Transformers, vLLM, Ollama, llama.cpp, MLX, and
LiteRT-LM, whose `litert-lm serve` gives an OpenAI-compatible local endpoint.

**Firstline's own server sizes** (`apps/docs/content/docs/self-hosting/requirements.mdx`): the
**Full** profile, every feature, is 4 vCPU / 8 GB. Even the smallest MedGemma build (12 GB
recommended) doesn't fit beside it. So MedGemma runs on **another machine** the organisation
owns (a 16 GB+ Mac or PC, or a GPU box), and Firstline points at it. An organisation without one
loses nothing it has today.

**Licence**: the [Health AI Developer Foundations terms of use](https://developers.google.com/health-ai-developer-foundations/terms)
(last modified 15 Nov 2024), plus its prohibited use policy. What matters here:

- "Clinical Use" means "any use in diagnosis or treatment of patients" (1.1a). The terms forbid
  uses that "could cause a Health Regulatory Authority to deem Google to be a 'manufacturer' of a
  medical device" (3.2), and redistribution carries conditions, including passing the use
  restrictions on (3.1).
- "You and your users are solely responsible for Outputs and their subsequent uses" (3.3).
- The model card calls MedGemma "a starting point" that developers must adapt and validate for
  their use ([model card](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card),
  Intended usage).

For Firstline this means: **Firstline doesn't ship or host the weights**; the organisation
downloads them and accepts Google's terms itself (Hugging Face asks for this). Every output is a
suggestion a person accepts or changes. What this means legally for an organisation's own use is
for them and their advisers; it goes on the list to revisit before outside testers (see Risks).

## Ground every request shares

### Decisions

**D1. Optional, off by default, never required.** No feature in Firstline depends on a model.
Every request has a "without a model" path that is today's behaviour or a rule-based one.

**D2. Firstline talks to an OpenAI-compatible endpoint the organisation runs.** Settings:
`MEDGEMMA_URL`, `MEDGEMMA_API_KEY` (optional), `MEDGEMMA_MODEL` (the model name the endpoint
expects), in the web app's environment, like `TRANSLATION_SERVICE_URL`
(`apps/docs/content/docs/services/translation.mdx`). Ollama, vLLM and `litert-lm serve` all
offer that kind of endpoint, so the organisation picks the machine and the runtime. *Rejected for
now:* a model container in Firstline's compose files (the translation service does this, but a
MedGemma container needs more memory than the whole Firstline server); a hosted model API
(patient text would leave the organisation).

**D3. The server says whether it is on.** `/api/server-info` (`apps/web/app/api/server-info/route.ts`)
gains `medgemma: { available, features }`: available when the endpoint answers a health check and
an admin switched it on; `features` lists the requests switched on. Phones and the web read it,
as they do for push and the staff bot today.

**D4. Without it, buttons show greyed, with a link** (Kyle, Q39). A shared "needs MedGemma" state
for the web and phone buttons: disabled, a short line ("Needs MedGemma, an optional local
model"), and a link to the docs page. Links come from one file
(`packages/shared/src/medgemma/docsLinks.ts`) with a test that the page and anchor exist, as the
patient portal does (`packages/shared/src/patient-portal/docsLinks.ts`). An admin can hide them
all with one switch (MG4).

**D5. Suggestions only.** A suggestion is shown as a suggestion, with its short reason, and a
person picks it, changes it or ignores it. Nothing is saved because the model said so. Output is
checked against a fixed list where one exists (the organisation's specialties, known operations),
and anything else is dropped.

**D6. Least data out.** Each request sends only the fields it lists, to the organisation's own
endpoint, never names or contact details. Text typed by patients (Telegram intake) is treated as
data: the answer must still be one of the allowed values (D5).

**D7. Beta.** MedGemma features carry the **Beta** mark wherever a person meets them until a
clinician of that field has looked them over (the rule the orthopedic and anesthesia work
follows; `apps/docs/content/docs/admin/beta-features.mdx`).

**D8. A short record of suggestions.** Per suggestion: the request, the record it was about, what
was suggested, whether it was taken or changed, who, when. No prompt text. This is how an
organisation (and Kyle) can see whether a request helps (MG5).

### Admin

**System Tools → MedGemma**, beside Translation Service: status (endpoint reached, model name),
a test prompt, one switch per request, and the "hide greyed buttons" switch. Secrets show only as
a hint, never editable there (they stay in env).

### Docs page

`apps/docs/content/docs/admin/medgemma.mdx`, the path the greyed buttons link to
(`packages/shared/src/medgemma/docsLinks.ts`). A first version, marked planned, is there now.
With the code, Phase 0 makes it say: what it does in
Firstline, the computer each build needs (the table above, with the date read), a tested recipe
for one runtime on a separate machine, the env vars, how to check it works, Google's terms and
that outputs are suggestions. Linked from the greyed buttons and from
`apps/docs/content/docs/self-hosting/requirements.mdx`.

## Phases

### Phase 0: common ground (no request yet)

- [ ] Env settings, health check, `/api/server-info` flag, admin section (web first)
- [ ] Greyed-button state on web and phone, docs links file and its test
- [ ] Suggestion record (one small table) and its side lists
- [ ] Docs page; requirements page row ("MedGemma: runs on another machine")

**Done when:** on a local stack with Ollama on another port, the admin section shows the model,
the test prompt answers, and with the env unset every MedGemma button shows greyed with a working
docs link.

### Phase 1 onward: one request per phase

In the order of the Requests table, each from its own file.

## Risks

- Quality is unknown for this use until tried on real cases; each request says how to check it.
- Arabic and other languages: not verified for MedGemma. Check before relying on it for
  Arabic intake text.
- Revisit before outside testers: what Google's terms and each country's rules mean for an
  organisation using suggestions in triage.

## Writing a request

Each file: **Kyle's words** (if any) · **Who and where** · **Today without a model** ·
**What the model gets** (fields, nothing more) · **What it gives back** (shape, allowed values) ·
**How it shows** · **How we check it helps** · **Edge cases** · **Phase** · **Questions**.

## Open questions

For the board **medgemma** (https://questions.testing.firstline.care/b/medgemma, once the lead
adds it), each with the recommended answer first.

| # | Question | Recommended |
| --- | --- | --- |
| MG1 | Which request first? | Triage specialty suggestion |
| MG2 | How does Firstline reach the model? | Any OpenAI-compatible endpoint the organisation runs, with one tested recipe in the docs (D2) |
| MG3 | Which build do the docs recommend? | MedGemma 2 E4B on a separate 16 GB+ machine; 16-bit on a 24 GB GPU or Mac for better answers; 26B only for large servers |
| MG4 | Greyed buttons for everyone? | Yes, with a link; an admin switch hides them all (D4) |
| MG5 | Keep a record of suggestions and whether they were taken? | Yes, without the prompt text (D8) |

## Tracking

| Phase | Status |
| --- | --- |
| 0 common ground | Not started |
| 1 triage specialty | Not started |
| 2 diagnosis to operation | Not started (after S2's durations) |
| 3 explain a plan | Not started (after Suggest a plan) |

Next task: answers to MG1–MG5, then Phase 0 on its own branch.
