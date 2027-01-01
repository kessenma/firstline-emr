# My cases: run log

Times from `date` on the Mac mini (EST).

- 27 Dec 2026, night: Kyle asked for the plan built to completion overnight, docs updated, two
  itinerary ways (D17), CLI help for testing, and a handoff doc for interactive demos. Lead thread:
  Telegram topic 9206. Integration branch `feat/my-cases`. Nothing goes to `main` without Kyle.

- 28 Dec 2026, overnight: packages S (server, then fixes), W (web, then a ratchet and dark-mode fix
  and a polish round), P (phone), C (CLI) and D (docs) built on their own branches and merged into
  `feat/my-cases` one by one, every suite rerun by the lead after each merge. Test accounts went to
  `main` first (Kyle cleared it), so the CLI's made-up missions build on them. The interactive demos
  handoff is in `docs/features/interactive-demos/handoff.md` with Kyle's answers.

## Going live

1. Merge `feat/my-cases` into `main` in one push of its own (migrations `0102_my_cases` and
   `0103_my_cases_round2`, sync-rule changes). The deploy runs them; check the migrate log says
   "Applied 2 migration(s)" and that `team_members` holds a row per (person, mission) that
   `users.missions` listed before.
2. Right after, redeploy the sync service (PowerSync) by hand, because the sync rules changed, and
   check its log for "Activated new replication stream". Phones then download the new case-list
   buckets.
3. The web, docs and CLI changes are live with that deploy. The phone screens reach people with the
   next app build.
4. On a mission: an admin opens the mission's **Cases** settings, picks how the list is built and
   the style, and marks planners. Until then a mission works as before, plus the list.
5. Before the phone build goes to testers: the simulator pass and the three phone screenshots.
