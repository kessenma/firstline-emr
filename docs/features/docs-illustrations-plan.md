# Docs illustrations plan

Status: **proposed**. Three candidate styles are drawn and waiting for a pick; nothing is on the
docs pages yet.

## Goal

A small family of calm, clinical illustrations for the Firstline docs (`apps/docs`): one picture
per page where it explains an idea a screenshot can't (offline work, who sees a chart, where data
goes). Screenshots stay the main way pages show the app.

Rules for every picture:

- Hand-written SVG, no raster or generated images.
- No text inside the picture. People are drawn neutrally: no facial features, a range of hair,
  head coverings and (in style B) skin tones, no role stereotypes.
- Readable in the docs' light and dark themes.
- A plain caption of one short sentence under the picture. No rhyme, no claims the page doesn't
  make, no dates.
- Accuracy over flourish: a picture about data or offline work shows only what the page says
  (for example, offline work is the iPhone app; the web app needs a connection).

## Candidate styles

Each is drawn for the same two scenes, in `apps/docs/drafts/illustrations/` (outside `public/`,
so drafts are not shipped):

| Style | Files | Look |
| --- | --- | --- |
| A, fine line (recommended) | `a-fine-line/*.svg` | 1.6 px teal lines on the page background, light teal tint for hair, one warm accent for "waiting to sync" |
| B, flat soft fills | `b-flat/*.svg` | Flat shapes in brand teal, slate and navy, soft teal backdrop panel, warm accent for the patient |
| C, isometric schematic | `c-schematic/*.svg` | Isometric boxes and simple figures on a faded grid, thin teal outlines, like technical documentation |

Scenes: `triage-offline.svg` (triage staff add a patient in the iPhone app while offline; the
record waits on the phone until the server can be reached) and `care-team.svg` (three clinicians,
one on a phone and one at a laptop, linked to one chart). Previews with both themes and the
captions: `apps/docs/drafts/illustrations/previews/`.

Colours come from the shared palette (`packages/shared/src/theme/palette.ts`), the same values
the docs theme copies into `app/global.css`: teal 50 to 950, eastern blue, navy and orange.

Recommendation: A. It is the quietest and most clinical of the three, sits closest to the docs'
own line icons and teal theme, and needs only a handful of colour variables, so ten pictures stay
consistent. B is warmer and shows people's variety more directly; C suits the IT pages but turns
people into tokens, which reads cold on clinician and patient pages.

## How it will be built (after the pick)

Borrowed from the PocketDev and Die Kartei docs, not their look:

- One component per picture in `apps/docs/components/illustrations/<Name>.tsx`, inline SVG
  (`role="img"`, `<title>`), registered in `components/mdx.tsx` so pages use it without imports.
- Shared parts (person, phone, laptop, server, chart sheet, figure wrapper with caption) in
  `components/illustrations/shared.tsx`, so every picture draws the same objects the same way.
- Light and dark: colours are CSS variables (`--fl-ill-ink`, `--fl-ill-accent`, …) defined in
  `app/global.css` under the light theme and `.dark`, not per picture. The draft SVGs carry
  their own `.dark` and `prefers-color-scheme` rules only so they can be opened on their own.
- Class names get a unique prefix per picture (global styles otherwise collide).
- Motion, if any, is slow (a dashed sync line flowing) and off under `prefers-reduced-motion`.
- Placement: right after a page's intro paragraph, about 640 px wide, caption below.
- Review: capture every figure in light and dark into one contact sheet before committing.

## Pages that would gain a picture

| Page | Scene idea |
| --- | --- |
| `index` (Welcome) | One server in the middle; a phone, a laptop and a patient's phone with a chat bubble around it, linked by thin lines. |
| `leadership/getting-started` | A patient's path through a mission: contact on the phone, triage, a doctor's review, surgery, follow-up, as a calm left-to-right line of stations. |
| `leadership/offline` | Scene 1: triage adds a patient on the phone offline; the record waits for the connection. |
| `leadership/roles` | Scene 2: a care team (lead surgeon, consulting doctor, triage) around one chart. |
| `leadership/how-patients-reach-you` | A patient's phone with message, photo and voice-note shapes travelling to the clinic's bot and on into a chart. |
| `leadership/data-and-privacy` | The organisation's server holding the records, with thin lines out only to the outside services the page lists (Telegram, Apple push, the translation model download). |
| `clinicians/triage` | Triage staff sorting new patient cards into priority rows and ringing a doctor's bell. |
| `clinicians/patient-chart` | A chart as stacked sheets: details, history, allergies, medicines, notes. |
| `clinicians/messaging` | A clinician at the chart and a patient on their phone, two speech bubbles with a translation swap mark between them. |
| `patients/for-patients` | A patient at home with their phone, a short form and a reply arriving. |
| `services/offline-sync` (or `about/how-it-works`) | The phone's local copy, a queue of changes, the sync service and the database, with one change refused and set aside. |
| `self-hosting/overview` | One server box with its parts as blocks (web app, database, sync, storage, bots); optional parts dashed. |

The data-and-privacy and offline pictures are drawn last and checked line by line against the
page text before they go in.

## Open question

| Question | Default |
| --- | --- |
| Which style? (asked on the survey board with the previews) | A, fine line |
