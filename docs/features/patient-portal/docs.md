# Patient portal: docs site plan

Kyle, 2026-12-23, while this plan was being written: "While we're working on this I also want to
ensure we are updating the docs website too correctly". So the docs site (`apps/docs`,
docs.firstline.care, deployed from `main`) is part of every package that changes what a reader
would see, not one phase at the end. This file is the docs work order; README → Work order shows
which package carries which pages.

Read before any docs edit: `apps/docs/CLAUDE.md`, and the Hermes skill `product-docs-site`
("Multi-audience docs", "Feature docs", Pitfalls).

## Rules that bind every package

- **Describe only what exists.** A page or sentence lands in the same package (and merge) that
  ships the behaviour it describes, never before. Nothing reaches docs.firstline.care before
  Phase 13 puts the feature on `main`; until then the pages live on `patient-portal`.
- **No Beta marking** (Kyle, 2026-12-23: "I don't think we need to add the 'beta' tag to this
  feature"): no Beta callout, no "(beta)" in titles, no entry on `admin/beta-features.mdx`. Pages
  say plainly that nothing changes until an admin switches a mission to the portal. The roadmap
  lists the unbuilt parts as plain one-liners, no dates (Phase 11).
- **Shots, copy first**: `<Shot id="<page code>-<NN>-<slug>" where="web|web-phone|telegram"
  alt="…">capture note</Shot>` slots go in with the copy; images come in one capture pass from
  the local demo seeded with a portal mission (Phase 11), never from a live server. Blur staff
  names and e-mails. Check the next free number with `pnpm --filter docs shots -- --json` first.
- **Word targets** (prose outside `<Shot>` and code): patient pages ~300 words, clinician, admin
  and leadership pages ~450, IT pages ~600.
- **Pictures**: none planned. If one is added, the fine-line style only (`apps/docs/illustrations/`,
  `docs/features/docs-illustrations-plan.md`): no Bauhaus look, no rhymes.
- **One home per fact.** Privacy facts (what Telegram carries, where messages are kept, what isn't
  end-to-end encrypted) live in `leadership/data-and-privacy.mdx`; every other page links there and
  says at most one sentence. The portal is **not** end-to-end encrypted: say what it does —
  messages are kept on the organization's server and reached over HTTPS; for portal patients
  Telegram carries only the notice, sign-in links and fixed bot texts. No encryption or
  compliance claims beyond that.
- Plain words (README → Privacy wording rules). No code references on patient, clinician, admin
  or leadership pages.
- **Checks in every package that touches `apps/docs` or moves a file a page references**:
  `node apps/docs/scripts/code-refs.mjs`, `pnpm --filter docs shots`, `pnpm --filter docs build`.
  Parallel writers that can't build: compile the changed MDX with the repo's `@mdx-js/mdx` +
  `remark-gfm` (skill Pitfalls) and leave the build to the lead's merge.

## Page ownership

A page belongs to one package at a time. Packages that run side by side never edit the same page;
a later package may add a section to a page an earlier, merged package created.

**Single-writer docs files** (the lead, or the Phase 11 package): `leadership/data-and-privacy.mdx`,
`leadership/status-and-limits.mdx`, `leadership/how-patients-reach-you.mdx`, `about/roadmap.mdx`,
`about/how-it-works.mdx`, `about/changes-since-2025.mdx`,
`admin/index.mdx`, `index.mdx`, `openemr/what-moves.mdx`, `services/translation.mdx`,
`leadership/getting-started.mdx`, and every `meta.json` under `apps/docs/content/docs/`. A package
that needs a sentence there writes it under "Needs from lead".

## New pages

| Page (`apps/docs/content/docs/…`) | Sidebar title | Created by | Sections added later by | Code | Words | Shots (where) |
|---|---|---|---|---|---|---|
| `patients/portal/index.mdx` | Opening your portal | 2: open from Telegram, on another device, how long you stay signed in, signing out, devices | 6: "Telegram tells you when something is new" | `portal` | ~300 | link landing, code screen (web-phone); bot link reply, Yes/No (telegram) |
| `patients/portal/messages.mdx` | Messages and language | 5: messages, photos, voice notes, translations, Join card, switching language, "Telegram or the portal" (chooser missions) | — | `portalmsg` | ~300 | messages (web-phone), Arabic (web-phone), language dialog (web-phone) |
| `patients/portal/documents.mdx` | Documents and your health | 7: prescriptions, visit summaries, health questions, My health | 9: "Changing your details" | `portaldocs` | ~300 | documents, a prescription, My health (web-phone) |
| `patients/portal/meta.json` | "Using the portal" | lead at the merge of 2 | lead | — | — | — |
| `admin/patient-portal/index.mdx` (was `admin/patient-portal.mdx`) | Patient portal | 4: nothing changes until a mission is switched, the three modes, **Check your country's rules** (`[#check-your-countrys-rules]`), sign-in, session lengths, organization defaults | later (bdac1302): on the public demo | `portaladmin` | ~450 | mission card, org card, demo entry (web); demo portal (web-phone) |
| `admin/patient-portal/notices.mdx` | Telegram notices and invites | trim pass (split out of the admin page) | 6: what patients get in Telegram, notice texts (`#notice-texts`), invites | `portaladmin` | ~350 | notice editor and preview (web) |
| `admin/patient-portal/meta.json` | "Patient portal" | trim pass | — | — | — | — |
| `clinicians/portal-patients.mdx` | Patients on the portal | 4: the badge, where messages go, prescriptions and calls, "notices can't reach" | 6: when the patient is told; 9: changes patients make ("From patient", History link to patient-chart); 12: the badge in the iPhone app | `portalstaff` | ~450 | chart panel with badge (web); History (web, Phase 9) |

"Check your country's rules" (Phase 4) says what to look for (whether the health regulator or
data-protection authority accepts consumer messengers for patient conversations; whether the
organization has its own policy), who to ask (the data-protection officer or a legal adviser),
and that Firstline can't answer it. It names no country as allowing or forbidding anything; at
most two or three places where such rules are published, worded "for example".

## Existing pages: every page that mentions Telegram

55 files under `apps/docs/content/docs/` mention Telegram (case-insensitive, 2026-12-23): 53 pages
and 2 `meta.json`. Verdicts: 29 must change, 2 link only, 24 unchanged. "lead" = at the merge of the package that
adds the page.

| Page (`apps/docs/content/docs/…`) | Verdict | Package | What changes |
|---|---|---|---|
| `apps/docs/content/docs/about/changes-since-2025.mdx` | must change | 11 | Row "Patient channel: still Telegram only" → Telegram, plus the patient portal |
| `apps/docs/content/docs/about/how-it-works.mdx` | must change | 11 | One paragraph: the portal path (message stored, Telegram rings the bell) |
| `apps/docs/content/docs/about/roadmap.mdx` | must change | 11 | Section "Patient portal" with what is not built (no dates): SMS and other channels, patients without Telegram, guardians, web push, sending files, the change record on phones |
| `apps/docs/content/docs/admin/clinical.mdx` | must change | 6 | Telegram Bot Settings: the message after registration gains the portal line for portal missions |
| `apps/docs/content/docs/admin/danger-zone.mdx` | must change | 2 | Deleting a patient also ends their portal sign-ins |
| `apps/docs/content/docs/admin/index.mdx` | must change | 11 | Rows for the Missions card and the Organization card |
| `apps/docs/content/docs/admin/missions.mdx` | must change | 4 | A line and link: "How this mission talks with patients" card |
| `apps/docs/content/docs/admin/organization.mdx` | must change | 4, 6 | 4: portal defaults card; 6: notice texts editor link |
| `apps/docs/content/docs/clinicians/exporting.mdx` | must change | 4 | "Telegram Messages" in the export also holds portal messages |
| `apps/docs/content/docs/clinicians/messaging.mdx` | must change | 4 | Portal patients: same panel, Portal badge, link to the clinician portal page |
| `apps/docs/content/docs/clinicians/meta.json` | must change | lead | Add `portal-patients` after `messaging` (at the merge of Phase 4) |
| `apps/docs/content/docs/clinicians/mobile-app/notifications-calls-dictation.mdx` | must change | 5 | Same sentence as telegram-notices |
| `apps/docs/content/docs/clinicians/patient-chart.mdx` | must change | 8, 9 | 8: History link per item and details; 9: "From patient" mark |
| `apps/docs/content/docs/clinicians/prescriptions.mdx` | must change | 4 | "Send on Telegram" goes to the portal for portal patients |
| `apps/docs/content/docs/clinicians/telegram-notices.mdx` | must change | 5 | Notices about patient messages also come for messages written in the portal |
| `apps/docs/content/docs/clinicians/video-calls.mdx` | must change | 4 | The invite reaches portal patients in the portal (Join card) |
| `apps/docs/content/docs/index.mdx` | must change | 11 | "Patients reach the team through a Telegram bot" + "or, where a mission uses it, a patient portal" |
| `apps/docs/content/docs/leadership/data-and-privacy.mdx` | must change | 11 | The one home for privacy facts. Split the **Telegram** row: Telegram-mode patients as today; portal patients: only the notice text, sign-in links and fixed bot texts. Add the portal (messages stay on your server, reached over HTTPS; not end-to-end encrypted) and the chart change record. Keep "bot chats aren't end-to-end encrypted" |
| `apps/docs/content/docs/leadership/how-patients-reach-you.mdx` | must change | 11 | A short section "The patient portal": what changes for patients, link to the admin page and data-and-privacy |
| `apps/docs/content/docs/leadership/status-and-limits.mdx` | must change | 11 | "Telegram is the only way to reach patients remotely" → Telegram, or the patient portal, which still needs Telegram to sign in |
| `apps/docs/content/docs/openemr/what-moves.mdx` | must change | 11 | Row "Telegram, video calls, staff chat: never" also names portal messages and the chart change record |
| `apps/docs/content/docs/patients/for-patients.mdx` | must change | 5 | One line and link: if your clinic uses the portal, see Using the portal |
| `apps/docs/content/docs/patients/for-pharmacists.mdx` | must change | 4 | "The patient gets it on Telegram" → "on Telegram or in their portal" |
| `apps/docs/content/docs/patients/prescription-link.mdx` | must change | 7 | Portal patients see the prescription in the portal, no code asked |
| `apps/docs/content/docs/patients/video-call.mdx` | must change | 5 | Portal patients join from the Join card in the portal |
| `apps/docs/content/docs/self-hosting/domains.mdx` | must change | 2 | `NEXT_PUBLIC_TELEGRAM_BOT_NAME` also feeds the portal's sign-in QR |
| `apps/docs/content/docs/self-hosting/overview.mdx` | must change | 3 | Notifications server row: also the portal's notice timer |
| `apps/docs/content/docs/self-hosting/running-your-server.mdx` | must change | 6 | Troubleshooting row: portal notices don't go out → notifications server down or service key differs |
| `apps/docs/content/docs/services/telegram-bot.mdx` | must change | 3 | Section "Patient portal": `/portal`, sign-in codes, button taps, the notice timer, health component `patient_portal` |
| `apps/docs/content/docs/leadership/getting-started.mdx` | link only | 11 | One link to how-patients-reach-you's portal section where it says patients use a Telegram bot |
| `apps/docs/content/docs/services/translation.mdx` | link only | 11 | "Telegram messages" → link: portal messages are translated the same way |
| `apps/docs/content/docs/admin/notifications.mdx` | unchanged | - | Staff notices only |
| `apps/docs/content/docs/admin/staff-bot.mdx` | unchanged | - | Staff bot only; the patient notice is not a staff-bot setting |
| `apps/docs/content/docs/admin/users.mdx` | unchanged | - | Staff accounts only |
| `apps/docs/content/docs/clinicians/doctor.mdx` | unchanged | - | Joining the care team adds you to the conversation, portal or Telegram alike |
| `apps/docs/content/docs/clinicians/getting-started.mdx` | unchanged | - | Staff bot sign-in only |
| `apps/docs/content/docs/clinicians/mobile-app/index.mdx` | unchanged | - | Link codes stay; the phone badge is on the clinician portal page (Phase 12) |
| `apps/docs/content/docs/clinicians/triage.mdx` | unchanged | - | New patients still arrive through Telegram |
| `apps/docs/content/docs/leadership/offline.mdx` | unchanged | - | Portal messages also need a connection; the Telegram line stays true |
| `apps/docs/content/docs/leadership/running-firstline.mdx` | unchanged | - | No new requirement: the portal uses the same bot and server |
| `apps/docs/content/docs/openemr/export.mdx` | unchanged | - | Messages stay out of the export, portal ones too (same store) |
| `apps/docs/content/docs/openemr/index.mdx` | unchanged | - | Patients still come in through Telegram |
| `apps/docs/content/docs/openemr/it-admin-guide.mdx` | unchanged | - | Notifications server link only |
| `apps/docs/content/docs/openemr/send.mdx` | unchanged | - | Same |
| `apps/docs/content/docs/publishing/index.mdx` | unchanged | - | Staff push only |
| `apps/docs/content/docs/publishing/push.mdx` | unchanged | - | Staff push only |
| `apps/docs/content/docs/self-hosting/mobile-app.mdx` | unchanged | - | Staff app only |
| `apps/docs/content/docs/self-hosting/next-steps.mdx` | unchanged | - | Links stay right |
| `apps/docs/content/docs/self-hosting/quick-install.mdx` | unchanged | - | No new step, env var or BotFather setting |
| `apps/docs/content/docs/self-hosting/requirements.mdx` | unchanged | - | No new service |
| `apps/docs/content/docs/self-hosting/security-checklist.mdx` | unchanged | - | Staff sign-in only |
| `apps/docs/content/docs/self-hosting/updating.mdx` | unchanged | - | Ops bot only |
| `apps/docs/content/docs/services/meta.json` | unchanged | - | No new service page |
| `apps/docs/content/docs/services/staff-bot.mdx` | unchanged | - | Staff bot only |
| `apps/docs/content/docs/services/web.mdx` | unchanged | - | No new env var |

## In-app help links

- Every docs address the app shows lives in one file, `packages/shared/src/patient-portal/docsLinks.ts`
  (Phase 1 creates it with `PORTAL_DOCS_LINKS`: `adminPage` `/admin/patient-portal/`,
  `countryRules` `/admin/patient-portal/#check-your-countrys-rules`, `patientHelp`
  `/patients/portal/`, `staffPage` `/clinicians/portal-patients/`; base `https://docs.firstline.care`).
- Users: the mission card (country rules, admin page; Phase 4), the org card (admin page; 4), the
  staff badge's "How this works" (staff page; 4), the portal footer's "Help" (patient help; 2,
  in the patient's language, the page itself is English).
- `apps/web/lib/portal/docsLinks.test.ts` (created by Phase 2, the first package that shows a link)
  reads each linked page from `apps/docs/content/docs/` and fails when the file or the anchor
  (`[#id]` or the heading's slug) is missing — the same way
  `apps/web/components/adminDashboard/sections/data-exchange/connectionDisplay.test.ts` reads a
  docs page. Because it fails until the page exists, the page has to land in the package that adds
  the link. Phase 2 adds only the `patientHelp` entry to the test; Phase 4 adds the other three.

## Phase 11: the final docs package

Branch `pp-p11-docs`, after Phases 2-10 are merged (Phase 12 adds its line later). Owns the
single-writer docs files and does:

1. The shared pages in the table above (verdict "must change" or "link only" with package 11).
2. Sidebar: `meta.json` entries checked.
3. **Capture pass** from the local demo (Phase 10's seed: one mission in Portal mode, a portal
   patient with messages, a prescription, visits): every portal `<Shot>` slot, 1600 px wide JPEG,
   phone frames for patient pages, staff names blurred, the Next dev badge hidden. Telegram shots
   (`where="telegram"`) need a real bot: the lead takes them on the test install or lists them as
   owed (Human-only in `testing.md`).
4. **Consistency**: one home per fact (grep the built text for "end-to-end", "encrypt", "Telegram
   can read" outside `data-and-privacy`); no Beta marks anywhere (D28);
   word counts per page against the targets (the `product-docs-site` skill's page-text script,
   or a word count of the MDX minus `<Shot>` blocks).
5. **Built-site link check**: after `pnpm --filter docs build`, collect every internal `href="/…"`
   in `apps/docs/out/**/index.html` and confirm each target `index.html` (and anchor id) exists.
6. Preview for Kyle (R2-Q13 default): the lead publishes a private preview of the branch's docs and
   sends him the pages to read first.

Done when: the docs checks pass, the link check finds no dead link, `pnpm --filter docs shots`
reports the owed shots (only Telegram ones may stay owed), the in-app links test passes.
