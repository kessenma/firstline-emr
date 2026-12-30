# Package W: web

Branch `feat/my-cases-web` off `feat/my-cases` (after S merges). Read the plan README (Decisions,
D1 to D18, Screens, Edge cases) and `contract.md`. Build only against the contract's routes; a gap
goes under "Needs from lead".

## Screens

- **My cases** page (new route under `apps/web/app/`, linked from the staff navigation): Day
  (today, tomorrow one tap away), Week and Mission views; filters (room, my role, status, specialty,
  surgeon); "moved to Room 2" / "taken off by" lines; Done fold; empty state per style; **To
  confirm** marks for before-arrival missions (D17).
- **Theatre list** page: all rooms by day; Mission view with a column per day and a **Waiting**
  pool (cleared patients with no case) for before-arrival planning; planners get the Draft banner
  with the count of unpublished changes and a Publish button that stays in view ("Publish
  tomorrow's list" or "Publish the mission's list" by itinerary), drag to order and between rooms
  and days, people pickers (accounts and the mission's local staff), standby, cancel or postpone
  with a reason, confirm, **Ask who can take this** (D16), **Print** (initials and MRN), **Send to
  mission chat**, **Import from a spreadsheet** (CSV, dry run with matched and unmatched rows).
  Queues: Needs a surgeon, Needs anesthesia (wording per anesthesia source, D13).
- **Patient chart**: a Cases section (the patient's cases with day and people; Plan a case / Ask to
  be on this case / Put me on, by style).
- **Mission admin page** (`apps/web/components/adminDashboard/sections/missions/`): a **Cases**
  section with every mission case setting (D2, D5, D9, D10, D13, D17, Q14) and **Copy settings
  from…** with its summary (D11).
- **Settings**: Start screen (patient dashboard or My cases), Case list notifications.
- Join dialog and dashboard **Join Team**: no longer say the patient moves to In Surgery.

Reuse the components the app already has (`components/ui`, the dashboard's table and filter bar,
the admin section pattern). Greyscale default look, Inter; status colours conventional. Patient
names follow the organization's existing name setting.

## Docs pages (in the same branch, house style of `apps/docs`)

New `clinicians/my-cases.mdx` (both itinerary ways, each style, Publish, calls, printing), and
changes to `clinicians/doctor.mdx`, `clinicians/triage.mdx`, `admin/missions.mdx`,
`admin/clinical.mdx`, `clinicians/patient-chart.mdx`. Each changed page gets its `<Shot>` blocks
written; the screenshots are taken in package D. Shared pages (roles, roadmap, admin index,
offline, sidebar `meta.json`) are package D's: list what they need under "Needs from lead". Run the
docs checks the docs app defines (code refs, shots, build).

## Checks

web `check-types` and `test` (baseline first), unit tests for the view models (grouping, ordering,
filters, the Publish count), a browser pass on a local stack with S's demo seed: both itineraries,
each style, as planner and as surgeon, print preview, import dry run. Look at every screenshot
before citing it. Save shots under the shots folder your brief names.

## Done when

A planner can build and publish a mission before arrival and a day on the ground in the browser, a
surgeon sees both on My cases, and the docs build. Update this package's Tracking row.
