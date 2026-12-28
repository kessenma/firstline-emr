# Interactive demos: handoff

For the agent who plans and builds interactive demos. This file says what exists, what the word
could mean here, and how **My cases** could be the first demo. It decides nothing: the plan is
yours, and Kyle answers the questions at the end.

Read on `origin/main` at `ca763153` and `origin/feat/my-cases` at `b609fae5`, 27 Dec 2026. The
public demo answered `GET /api/org/profile` that day with version `0.0.0-ca76315` (main).

Kyle, 27 Dec 2026:

> "I'm also thinking about adding in interactive demos to the demo section of the app and website
> and I think this would be a prime one that clinicians could see how powerful this app can be. I
> haven't built out any other demos yet, and you don't have to plan this out yourself, but if you
> could make a handoff doc to show another agent that can take that on that would be good."

"This one" is My cases ([plan](../my-cases/README.md)): a per-mission case list where surgeons and
anesthesia providers see their cases, planners draft and publish the list, and a mission plans
before the team arrives or on the ground (D17).

## 1. What exists today

### The public demo server

| Piece | Where | What a demo can reuse |
| --- | --- | --- |
| The server | `demo.firstline.care`, sync at `sync.firstline.care`. Plan: [demo-mode-plan.md](../demo-mode-plan.md); what clients rely on: [demo-mode-contract.md](../demo-mode-contract.md); rules in `CLAUDE.md`, "Demo server" | The real app with made-up patients. `isDemo()` (`apps/web/lib/demo/config.ts`) is the only switch; clients read `demo` from `/api/org/profile` (`useDemo()` on web) |
| Entry wizard | Web `apps/web/components/demo/EntryWizard.tsx` (logic `demoEntry.ts`); phone `apps/mobile/src/components/demo/DemoWizard.tsx` (`utils/demoWizard.ts`, kept equal by a test) | Asks admin rights yes or no, Triage or Clinician with a specialty, and whether to show "Start here". Nothing is preselected (Kyle, anesthesia board Q33) |
| Kinds offered | `DEMO_KINDS` in `apps/web/lib/demo/info.ts`; live on 27 Dec: Triage, Clinician (Orthopedics, eight specialties) | No anesthesia or mental-health kind yet: a kind joins together with its seeded account |
| A space per visitor | [demo-per-visitor.md](../demo-per-visitor.md); `apps/web/lib/demo/spaces.ts` (`SPACE_TABLES`), `visitors.ts` | Each visitor id gets its own copy of the patients. One id holds one account per kind (triage, clinician, admin rights), all in the same space. Cleared after 24 hours unused; **Leave the demo** lets it go |
| Reset and seed | `lib/demo/reset.ts`, `resetPlan.ts` (`WIPE_TABLES`, `KEEP_TABLES`), `seed.ts` (`SEED_VERSION` `2026-12-22.1`), local `pnpm --filter web db:seed-demo` | Nightly at 03:00 UTC. Seeded ids are stable across resets (`id("<table>", "<key>")`) |
| Seeded clinic | `seed.ts` | "Firstline Demo Clinic"; Amira Haddad (triage, admin; the admin template), Sara Nasser (clinician, Foot & Ankle; the clinician template) and eight more staff; missions **Amman Orthopedic Mission** (active, 10 days ago to 4 days ahead) and **Irbid Follow-up Clinic** (planned, 30 to 37 days ahead); one signed sample anesthesia case (`anesthesiaSample.ts`); the anesthesia record Beta is on in the demo |
| What the demo refuses | `lib/demo/policy.ts`, enforced in `apps/web/proxy.ts`; contract sections 3 and 4 | 403 `demo_blocked` for refused writes; email, Telegram and push are accepted and go nowhere; uploads are refused and photos are tried on the device |
| "Start here" | Web `apps/web/components/start-here/` (`startHere.ts` holds the words by kind); phone `apps/mobile/src/components/start-here/` | A card on the Patient Dashboard, demo only, when asked for at the entry; steps say where things are and open a made-up patient. The specialties plan chose it over "a tour that points at screens" ([D19](../specialties-and-demo-entry/README.md)) |
| Phone entry | **Try the demo** on `apps/mobile/src/screens/ServerChoiceScreen.tsx`; `DEMO_SERVER_URL` in `apps/mobile/src/config/index.ts`; banner, header pill, **Your demo account** box in `apps/mobile/src/components/demo/` | The demo plan's Tracking (15 Dec) says the phone code is merged but no phone build is out. Check before planning anything phone-only |

### The marketing site and the docs site

| Site | What it has | What could host a demo |
| --- | --- | --- |
| `apps/site` (firstline.care, Next static export) | Nav: Docs, Install, GitHub, Download. Home page sections are drawn by hand as JSX inside a phone frame (`components/aboutPage/sections/`, `MobileFrame.tsx`), with a scroll-driven `InteractiveFeatureScroller.tsx` (framer-motion). `/install` replays a real installer run (`components/install/InstallTerminal.tsx` from `transcript.ts`): calm pace, starts in view, pauses off-screen, shows everything at once for reduced motion, fast-forward and replay | The install replay is the nearest thing to a self-playing demo and its pattern carries over. The hand-drawn sections are a small replica: nothing checks them against the app |
| `apps/docs` (docs.firstline.care, Fumadocs) | `<Shot>` slots with numbered marks (`components/shot.tsx`, 165 images in `public/screens/`), a lightbox that steps through a page's shots with the arrow keys (`shot-gallery.tsx`), `<Illustration>`, `publish-timeline.tsx`. The demo entry's guide links point at docs pages (`DEMO_GUIDES` in `lib/demo/info.ts`) | Real screenshots with marks, already captured from the demo seed, and a tool (`pnpm --filter docs shots`) that lists which are owed |

Neither site links to `demo.firstline.care` today (grep of `apps/site` and `apps/docs`, 27 Dec).

### Earlier plans and boards

- No plan or board mentions interactive demos or guided tours (grep of `docs/features/` and
  `~/ws/oe-survey/content/boards/*.json`, 27 Dec).
- Demo board Q6: a demo inside the phone app with no server. Default kept: "Not now"; the phone
  talks to the server from about 180 places, each needing a stand-in.
- Anesthesia board Q33, Kyle's note: an entry wizard "that explains some things" and lets visitors
  pick admin rights and onboarding docs, "but also want to have a 'fast path' for researchers that
  are comfortable with the system and know what they want".
- [anesthesia/prototype.md](../anesthesia/prototype.md), "A 5-minute walk-through to give a
  practitioner": a written script, a good model for a demo scenario.
- My cases package S writes the demo seed for the feature (below); package C adds a made-up
  mission generator to the CLI.

## 2. What "interactive demo" could mean here

| Shape | What the visitor does | Reuses | Costs | Stays correct when screens change |
| --- | --- | --- | --- | --- |
| **A. Scenario inside the real demo** | Enters the demo, picks a scenario ("Plan a mission before arrival"), follows a short checklist that ticks itself as they act | Everything above: server, spaces, entry, Start here's card, the seed | A scenario seed per story, a checklist component on web (and phone later), wording. Server load is the demo's, already limited (300 visitors) | It is the app, so screens are always current. The checklist names places, not pixels; a test can check each step's target route exists |
| **B. Self-playing walkthrough on the site** | Watches a 30-60 second replay of real screens with plain captions, can pause and step; ends with "Try it in the demo" | The install replay's player, docs screenshots and marks | One player component, a script file per demo (like `transcript.ts`), screenshots | Screenshots go stale; list them in the docs shots tooling so a changed screen shows up as owed |
| **C. Sandboxed replica** | Clicks around a copy of the screens with fake data, in the browser, no server | Shared types and words from `packages/shared` | High: every screen rebuilt and kept in step by hand (Q6 counted 180 server calls on the phone alone) | Only by hand; the site's hand-drawn sections show the drift |
| **D. Short screen recordings** | Plays a video | Simulator and browser captures | Cheap to make; needs captions and a transcript, hosting, a retake for each change | Silently stale; nothing fails when a screen changes |

How others do it:

| Product | What they do | Source |
| --- | --- | --- |
| OpenEMR | Three identical public demos with shared logins per role, reset overnight; spares in case one is down or changed | https://www.open-emr.org/demo/ |
| Healthie | "An interactive demo, not the full product": pick a specialty and solo or group, give a work email, and it builds a sample practice; computer only; sample data only | https://www.gethealthie.com/feel-healthie |
| Elation Health | An interactive demo after a few questions about the practice | https://www.elationhealth.com/ |
| Demo-tool vendors (Navattic, Storylane, Arcade) | Click-through tours from screenshots, video or captured HTML; captured pages don't change when the product does | https://getroomi.com/guides/interactive-demo-types-explained (a vendor's guide), https://demosmith.ai/blog/navattic-vs-storylane-vs-arcade |

From memory, unverified: hospital EHR vendors (Epic, Oracle Health) show their products in sales
calls and training environments rather than open public demos.

Firstline already does what OpenEMR does, with a space per visitor and no published passwords.
Shapes A and B add the "show me the point" part that Healthie and the vendors sell. A hosted
vendor tool is not needed (screens on someone else's service, another account). If a pointer
library is ever wanted: Driver.js is MIT (https://github.com/kamranahmedse/driver.js); Shepherd.js
is AGPL-3.0 or paid (https://docs.shepherdjs.dev/guides/license/), and the repo is Apache-2.0.

## 3. My cases as the first demo

Read the plan's D2 (styles), D4 (Draft and Publish), D10 (reminders), D16 (call for someone) and
D17 (two itineraries) first. Screen names below are the plan's; check what packages W and P built.

### Who the visitor plays

| Role | How they enter today | Note |
| --- | --- | --- |
| Planner | Triage or Clinician with admin rights (admins can always plan, D5) | Works on web now; planning on the phone after package P |
| Surgeon | Clinician, Orthopedics, a specialty | Sees My cases, the published notice, the charts |
| Anesthesia provider | Not offered at the entry | Needs an anesthesia kind and its seeded account (`DEMO_KINDS`, `visitors.ts`) |

One visitor id keeps one account per kind in the same space, so a visitor can plan as one account
and then enter as another to see what the team sees. That switch is the demo's "telling everyone"
moment: push is silent on a demo, and notices reach only accounts in the patient's space, so
seeded staff will not visibly react.

### Story 1: before the team arrives

1. Planner opens the before-arrival mission (starts in a few days): **Theatre list**, **Mission**
   view, a column per day and a **Waiting** pool of cleared patients.
2. Drags patients onto days and rooms, puts surgeons on cases, sees a case with no anesthesia.
3. **Publish the mission's list**: one notice per person, listing their cases.
4. Enters as the surgeon: the notice, then **My cases** with the trip's cases; on the phone, the
   charts are already there (turn the network off and open one).
5. Screening day: the surgeon marks a case **Confirmed**; one patient did not come and is
   cancelled with that reason.

### Story 2: on the ground

1. Amman, mid-mission: today's list by room, tomorrow in draft.
2. On the phone, the planner turns the network off and reorders tomorrow; leaves the app; a
   reminder 5 minutes later (local notification; check it shows on a demo phone, which does not
   ask for push permission).
3. Back online: **Publish tomorrow's list**, a count of changes, then one notice per person.
4. A case is missing anesthesia: **Ask who can take this**; the visitor answers **I can take it**
   from their other account, and the call shows "Taken".
5. Print the day, or send it to the mission chat.

### The moments that show the app

| Moment | Where | What has to be true in the demo |
| --- | --- | --- |
| Drafts kept offline | Phone | A demo phone build that syncs; the draft bucket reaches the visitor's planner account |
| One Publish tells everyone | Web or phone | The notice lands in the visitor's other account (same space) |
| Charts on the phone before travel | Phone | Published assignments put the charts on the visitor's surgeon account |
| The call for someone | Web or phone | Someone who can answer: the visitor's other account, or a seeded call already answered |
| Two itineraries | Web | One mission of each, with dates relative to today |

### Seed data from package S

Package S's brief ([phases/S-server.md](../my-cases/phases/S-server.md), step 10) asks for two
made-up missions, one **before arrival** with five planned days and one **on the ground** with
today's list and tomorrow in draft, in different styles, and a planner among the seeded accounts.
Read what S actually landed in `lib/demo/seed.ts` (a `SEED_VERSION` after `2026-12-22.1`) and its
`contract.md`, then check the scenarios have:

- dates from `daysAgo` / `daysFromNow`, so a story works on any day, and each mission's time zone;
- cleared patients with no case (the **Waiting** pool and **Needs a surgeon**);
- a case missing anesthesia, and one with a local staff name (D13);
- each new table in `WIPE_TABLES` or `KEEP_TABLES`, and the patient-linked ones (cases,
  assignments, calls) in `SPACE_TABLES`, so each visitor plans their own copy;
- rows keyed by mission rather than patient (drafts, publications, case settings, mission roles,
  local staff) kept per visitor too, or read-only in the demo (question 4);
- planner and anesthesia lead markers that follow the visitor's own copy of a seeded account, or
  stories that rely on admin rights instead.

## 4. Constraints

- **Shared server, reset nightly.** One small server (3.7 GiB in the demo plan's findings) serves
  every visitor, the reviewer account and the phone's sync. Look at it, never write to it while
  building; test on a local stack (`DEMO_MODE=true`, `bun scripts/check-migrations.ts --apply`,
  `pnpm --filter web db:seed-demo`).
- **Made-up data only**: names, places, record numbers, doses. No real person, case or mission.
  The anesthesia sample's rule holds: a seeded dose needs a cited source.
- **The demo contract's write rules.** New routes need a row in `lib/demo/policy.ts`; read-only
  POSTs go in `POSTS_THAT_ONLY_READ`; senders stay silent inside themselves; no uploads. A client
  never decides "demo" by hostname. Change the contract first, then the code.
- **Public repo.** Never write an unfixed weakness into a file, commit or issue.
- **Kyle's tone.** Short, humble, not flashy. No marketing gloss, no superlatives, no dates on
  future plans.
- **Look.** Greyscale default, Inter (Geist Mono for codes and numbers), status colours
  conventional (green go, amber caution, red stop). Docs illustrations are clinical fine-line,
  with plain one-sentence captions and no rhymes.
- **Motion.** Anything that plays by itself pauses off-screen and shows everything at once for
  reduced motion, as the install replay does.
- **Words.** "Clinician", not "doctor", in new text. "Anesthesia given by local staff", never
  "local only" (plan F7). Patient names follow the organization's name setting.
- **No new dependency** without a reason in the plan; check its licence against Apache-2.0.
- Agent rules: `CLAUDE.md`, `AGENTS.md`, `apps/docs/CLAUDE.md`. Docs travel with the code.

## 5. First steps for the next agent

1. `git -C ~/ws/firstline-emr fetch -q origin`; read this file, the My cases plan, its
   `contract.md` and Tracking table (is W, P, C merged into `feat/my-cases` or `main`?).
2. Read `CLAUDE.md` "Demo server", the demo contract, demo-per-visitor, the specialties plan's
   "The demo entry (B)" and D19, `lib/demo/info.ts`, `lib/demo/spaces.ts`, `lib/demo/seed.ts`,
   `components/start-here/startHere.ts`, `apps/site/components/install/InstallTerminal.tsx`.
3. Look at the live demo as a visitor (web), both kinds, with "Start here" on. Read only.
4. Bring up a local demo stack from `feat/my-cases` and walk both stories by hand; note every step
   that needs seed or code.
5. Write the plan in `docs/features/interactive-demos/README.md` (goal, shapes chosen, scenario
   scripts, seed, phases, tracking), with questions for the board (`interactive-demos`, through
   the lead).
6. Base work on `origin/main` once My cases has merged; until then, on `feat/my-cases`.

## Kyle's answers (28 Dec 2026, board my-cases Q18 to Q22)

Read these before the questions below; they win over the recommendations there.

| Q | Answer |
| --- | --- |
| Q18 (shape) | A scenario in the real demo with a checklist card first, a site walkthrough second. "I don't want screen recordings. I was just thinking an interactive 'click through' type of experience. Probably would be best to even build a 'demo walk through harness' that can be used to make other UX" |
| Q19 (where) | A nav link and a short demos page; scenarios say which entry to pick. "I would ultimately like to make a website for demo.firstline.care and direct people there. But I also have the demo experience in the mobile app already" |
| Q20 (anesthesia) | Yes: add an anesthesia entry choice and a seeded anesthesia account as part of the demos work |
| Q21 (guidance) | A checklist that ticks as the visitor acts, self-guided. "I'm ok with them demoing all the experiences but the ones I'm thinking about initially are the patient onboarding experience, the case management demo we're building, the patient dashboard, and the admin dashboard with some of the admin UX" |
| Q22 (phone) | Web first; the phone story once a demo phone build is out |
| Q4 of this doc | Decided by the My cases lead: each visitor gets their own copy of the demo missions' case settings and drafts (package S) |

What that means for the next agent's plan:

- **Build a harness, not one demo.** One reusable walkthrough engine (scenario file: steps, the
  action that ticks each step, the screen it lives on, the entry choice it needs) and the checklist
  card that renders it, so new scenarios are data, not code.
- **First four scenarios**: patient onboarding, My cases (both itinerary ways), the patient
  dashboard, the admin dashboard (a chosen part of it).
- **demo.firstline.care** today *is* the demo app (it and app.firstline.care answer from the same
  server). A demos website at that address means moving the app's demo entry to another name or
  path, or serving the demos page from the app itself. Settle that with Kyle before building; the
  phone app's demo entry may point at the current address (check `apps/mobile/src` for it).

## 6. Open questions for Kyle (answered above, kept for the record)

Recommended answer first.

1. **Which shape first?** A "Try My cases" scenario inside the real demo, with a checklist card;
   a self-playing site walkthrough that ends in it comes second. *Else:* walkthrough only, or
   short videos.
2. **Where is the demo section?** A "Try the demo" link in the site's nav and a short demos page
   listing scenarios; each says which entry choice to make, without preselecting it (Q33).
   *Else:* preselect the choice when arriving from a scenario link.
3. **Anesthesia at the entry?** Yes: add an anesthesia kind and seeded account as part of this
   work, since the story needs it. *Else:* planner and surgeon only for now.
4. **Mission case settings in the demo?** Each visitor gets their own copy of the demo missions'
   settings and drafts, as with patients. *Else:* settings fixed in the demo, the **Cases** admin
   section shown read-only with a note.
5. **Pointers on screens?** No: a checklist that ticks as the visitor acts, like "Start here"
   (D19). *Else:* a pointer tour with an MIT library.
6. **Phone side?** Web first; the phone story (offline drafts, charts before travel) once a demo
   phone build is out. *Else:* wait and launch both together.
