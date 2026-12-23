# Docs illustrations plan

Status: **done**. Style A (fine line) was chosen. It is on the twelve pages in the first table and, since the second round, on 42 more pages (second table). The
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

## Second round (42 pages)

Kyle asked for more pictures on the long, text-heavy pages. Each one shows a flow, an order of
steps or who gets what, and was checked against its page. Scenes live in one file per docs
section: `scenes-clinical.mjs`, `scenes-admin.mjs`, `scenes-hosting.mjs`, `scenes-tech.mjs`.
Pages left without a picture were skipped on purpose: a picture would repeat a neighbouring one
(e.g. `developers/offline-sync`, `services/translation`), only decorate a list or table
(`leadership/status-and-limits`, `openemr/what-moves`), or be too easy to get wrong
(`services/video-calls` ports).

| Page | Picture | Caption |
| --- | --- | --- |
| `about/how-it-works` | `telegram-to-chart` | Patient messages pass through the notifications server and the web API into the database; photos and voice notes go to object storage. |
| `admin/beta-features` | `beta-switch` | A beta feature stays off until an admin switches it on for the whole organization, and it can be switched off again. |
| `admin/danger-zone` | `patient-deletion` | Deleting a patient removes their record and stored files, but not copies held elsewhere, such as their Telegram chat or older backups. |
| `admin/data-exchange` | `data-exchange` | Charts move as FHIR files or to and from one OpenEMR server; registered systems may only read. |
| `admin/index` | `admin-rights` | Admin is an extra right on a few clinician or triage accounts; it opens the admin dashboard. |
| `admin/missions` | `intake-mission` | New patients join the one active intake mission; patients already in Firstline keep theirs. |
| `admin/organization` | `org-identity` | The name and logo set here show on patient pages, in the browser tab and on exported charts. |
| `admin/staff-bot` | `notice-detail` | The detail level decides how much a Telegram notice to staff says; Minimal, the default, says only that something happened. |
| `admin/users` | `signup-approval` | New accounts wait until an admin approves or denies them; a denied account can be re-approved later. |
| `clinicians/anesthesia/index` | `anesthesia-record` | A case is charted in the iPhone app, then read and printed from the web chart. |
| `clinicians/doctor` | `join-care-team` | Joining a patient's care team also adds you to their Telegram conversation. |
| `clinicians/exporting` | `chart-export` | A chart can be exported as a full PDF, an anonymous PDF with fewer details, or a FHIR file for another system. |
| `clinicians/getting-started` | `account-approval` | An admin checks your sign-up, including your licenses, before you can sign in. |
| `clinicians/mobile-app/index` | `charts-on-phone` | The phone lists every patient but holds only the charts its clinician may open. |
| `clinicians/notes` | `note-lifecycle` | A draft can be finished later, a published note can't be changed, and the edit history shows who did each step. |
| `clinicians/prescriptions` | `medication-orders` | A prescription goes to the patient on Telegram and then to a pharmacy; a request for unavailable medicines goes to the admins. |
| `clinicians/telegram-notices` | `telegram-notices` | The notice says only that something happened; Open shows the details in Firstline. |
| `clinicians/video-calls` | `video-consult` | The patient joins from a Telegram invite; photos come from their camera only with their consent. |
| `command-line/automation` | `cli-scheduled-run` | A scheduled run either finishes on its own or, when an import finds possible duplicates, waits for an admin to decide. |
| `command-line/keys` | `cli-key-pairing` | A one-time pairing code links the machine; it keeps its private key and Firstline keeps the public key. |
| `developers/access-control` | `chart-access-checks` | A chart route checks who is calling, what kind of account it is, and whether the chart rule lets them open it. |
| `developers/audit-and-logging` | `records-and-logs` | Records say who did what; server logs carry ids and error kinds, never people. |
| `developers/auth-and-sessions` | `sign-in-second-step` | When a second step is needed, the password brings only a short-lived token; the second step completes the sign-in. |
| `developers/database-and-migrations` | `migration-watermark` | On each deploy, the migrations newer than the last one the database applied run before the new web app starts. |
| `developers/demo-mode` | `demo-request-rules` | On the demo server, one table of rules allows, blocks or simulates each request. |
| `openemr/connect` | `openemr-connection` | Firstline keeps the pull key and the OpenEMR sign-in encrypted; OpenEMR holds two clients, one for pulling and one for sending. |
| `openemr/import` | `fhir-import-steps` | A file or a pull shows a preview first; nothing is saved until you click Import, and an import can be undone. |
| `openemr/index` | `openemr-directions` | Patients move between Firstline and OpenEMR by file, or by pulling from and sending to a connected OpenEMR server. |
| `openemr/send` | `openemr-send-check` | Firstline checks each patient first and skips any that OpenEMR would refuse, with the reason. |
| `patients/for-pharmacists` | `pharmacy-check` | Scan the patient's QR code, check their last name and date of birth, then record what you gave. |
| `publishing/index` | `push-signing-key` | Apple delivers a push only when it is signed with a key from the team that published the app. |
| `self-hosting/backups` | `backup-copies` | The built-in backup holds records, not media files, and sits in the same file storage; keep copies off the server too. |
| `self-hosting/domains` | `hostname-routing` | Every hostname points at the same server, where Coolify's proxy holds the certificates and passes each request to its service. |
| `self-hosting/getting-started` | `fork-to-server` | Coolify builds Firstline from your fork and runs each service as containers on one server, managed from its dashboard. |
| `self-hosting/mobile-app` | `connect-app` | An invite link or QR code carries only your server's address; the app then shows your server's name and logo. |
| `self-hosting/provision-server` | `provider-firewall` | Your hosting provider's firewall sits in front of the server and lets through SSH, HTTP and HTTPS. |
| `self-hosting/quick-install` | `quick-install-steps` | The installer adds what's missing, waits for your Coolify login, builds Firstline and gives you a setup code. |
| `self-hosting/requirements` | `memory-headroom` | Building a new version needs memory on top of the running services; swap helps small servers get through it. |
| `self-hosting/updating` | `deploy-check` | After you sync your fork, each deploy checks the database first: changes that only add are applied, anything riskier stops the deploy. |
| `services/auth` | `admin-sso` | Admins reach the database and storage consoles through a sign-in tied to their Firstline account. |
| `services/object-storage` | `file-access` | Browsers and phones load files straight from storage through links that expire. |
| `services/staff-bot` | `staff-notice-queue` | Notices wait in a queue in the database, urgent ones first, until the notifications server sends them. |
