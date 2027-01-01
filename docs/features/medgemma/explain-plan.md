# Request: explain a suggested plan in a sentence

Status: proposed, last in line. Part of the [MedGemma folder](README.md); the shared rules are
there.

## Kyle's words

From the My cases board (Q39, round 2): a model could "explain a plan in a sentence", later and
optional, greyed without a model (`docs/features/my-cases/next.md`, Decisions Q39).

## Who and where

Planners, after **Suggest a plan** fills a draft on the Theatre list (web and phone).

## Today without a model

Suggest a plan writes a short list of reasons on each new case ("youngest first", "Ortho →
Dr Khalil, least booked") and on patients it couldn't place ("days full"), and the reasons travel
with the draft (Q42; `packages/shared/src/my-cases/suggest.ts` on `origin/spike/my-cases-next`).
A fixed sentence built from those reasons ("12 cases placed over 3 days; youngest first in each
room; 2 left waiting: days full") covers most of what this request would add. **Build that
template first, with no model**; this request only rewords it.

## What the model gets

The structured result of Suggest a plan: per day and room, the cases' reasons and counts, the
rules that were on, and the unplaced reasons. No patient fields at all, not even initials.

## What it gives back

One or two plain sentences, under 50 words, about the plan as a whole. Checked: every number in
the sentence must match the plan's counts, or the template sentence shows instead.

## How it shows

Under the draft banner "12 cases suggested · Undo": the template sentence, and with a model a
**Reword** link (Beta) that replaces it with the model's sentence. Greyed with the docs link when
off.

## How we check it helps

Ask a planner or two whether the reworded sentence says more than the template. If not, drop the
request; the template stays.

## Edge cases

| Case | Handling |
| --- | --- |
| Sentence states a number not in the plan | Template shown instead (checked in code) |
| Plan with nothing placed | Template only: "Nothing placed: <reasons>" |
| Planner in another language | Later: the sentence in the planner's app language, if the model handles it well |

## Phase

Phase 4 of the folder, last. The template sentence already ships with Suggest a plan
(`apps/web/components/my-cases/PlannerAssistUI.tsx`), so this only rewords it, and only on a
connection marked fast enough for Suggest now (README R2, R4).

## Questions

None beyond MG6–MG9 in the README.
