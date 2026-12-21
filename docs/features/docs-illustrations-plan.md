# Docs illustrations plan

Status: **done**. Style A (fine line) was chosen and is on the twelve pages listed below. The
drawing code, conventions and usage are in `apps/docs/illustrations/README.md`; the candidate
drafts were removed.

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

## Style

Fine line (style A of three candidates: A fine line, B flat soft fills, C isometric schematic):
1.6 px teal lines on the page background, a light teal tint for hair and head coverings, one
warm accent for "waiting" or "urgent". It is the quietest of the three, sits closest to the docs'
own line icons and teal theme, and needs only six colour variables.

## How it is built

Borrowed from the PocketDev and Die Kartei docs, not their look:

- Shared parts (people, phone, laptop, server, database, chart sheet, bubbles, small icons) in
  `apps/docs/illustrations/parts.mjs`, one function per picture in `scenes.mjs`, and
  `build.mjs` (`pnpm --filter docs illustrations`) writes `public/illustrations/<name>.svg` and
  `components/illustration-sizes.ts`.
- Colours are class names mapped to six CSS variables (`--fl-ink`, `--fl-accent`, …) set in
  `app/global.css` for the light theme and `.dark`. Each SVG also carries light values and a
  `prefers-color-scheme` fallback so it reads when opened on its own.
- `<Illustration name alt caption />` (registered in `components/mdx.tsx`) fetches the SVG when
  it nears the viewport and inlines it, so it follows the theme toggle; space is reserved from
  the picture's size. No motion.
- Placement: right after a page's intro paragraph, up to 640 px wide, caption below.

## Pages with a picture

| Page | Picture (`public/illustrations/`) |
| --- | --- |
| `index` (Welcome) | `welcome`: a doctor at a laptop, triage staff with a phone and a patient with a phone, linked to one server. |
| `leadership/getting-started` | `patient-journey`: six stations on one line, from first message to surgery and discharge. |
| `leadership/offline` | `offline-triage`: triage adds a patient on the phone offline; the record waits for the connection. |
| `leadership/roles` | `care-team`: triage staff and two doctors (phone, laptop) linked to one chart. |
| `leadership/how-patients-reach-you` | `patient-messages`: message, photo and voice note travel from the patient's phone to the bot and into the chart. |
| `leadership/data-and-privacy` | `data-location`: the organization (staff phone with a locked copy, database, storage, server) with separate lines out to chat, push, email and another records system. The caption points to the table for the full list. |
| `clinicians/triage` | `triage-board`: a new card placed in the top priority row; a bell links the board to a doctor. |
| `clinicians/patient-chart` | `chart-sections`: one page with a header and sections, one open. |
| `clinicians/messaging` | `translated-messages`: a doctor at a laptop and a patient with a phone, two bubbles and a translation mark. |
| `patients/for-patients` | `patient-at-home`: a patient at home; close up, the chat with the form link and the short form. |
| `services/offline-sync` | `offline-sync`: the phone's locked local database and queued changes; changes go up through the web app to PostgreSQL, the sync service copies records down. |
| `self-hosting/overview` | `server-parts`: one server with the web app, database and storage solid and five optional services dashed. |
