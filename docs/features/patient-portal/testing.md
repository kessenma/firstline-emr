# Patient portal: testing

Kyle tests everything at once at the end from this file. Each phase appends what it checked
automatically (with counts), then `- [ ]` items only a person can check, then "Found along the
way (not fixed)".

## Environments

| Where | Why | How | Env names (values never in the repo) |
|---|---|---|---|
| This Mac: scratch Postgres + `next dev` | Every phase | Postgres on a spare port (`firstline-web-verify` → "Local stack without the shared dev DB"); `bun scripts/check-migrations.ts --apply` then `bun scripts/seed-demo.ts` in `apps/web`; dev server `node ./node_modules/next/dist/bin/next dev --webpack -p <port>` | `DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `JWT_SECRET`, `FIRSTLINE_SERVICE_KEY`, `TELEGRAM_BOT_TOKEN` (a short fake value) |
| Fake Bot API on this Mac | Every send check | A small local HTTP server that answers like Telegram and records each call (method, body). Point `TELEGRAM_BOT_API_URL` at it for the web and the Go bot. send-photo ignores that setting: test it in-process with a recording `fetch` (Phase 0) | `TELEGRAM_BOT_API_URL` |
| Go notifications server on this Mac | Phases 3, 6 | `go run .` in `apps/notifications-server` against the local web and the fake Bot API; feed it updates from a script (the fake serves `getUpdates`) | `API_BASE_URL`, `FIRSTLINE_SERVICE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_API_URL` |
| Local demo | Phase 10, the docs capture pass | `DEMO_MODE=true`, `POST /api/demo/reset` with the service key | `DEMO_MODE` |
| Test install with a real test bot | Real Telegram (lead, from Phase 6) | Deployed from the branch per the openemr runbook; a test bot from BotFather | gitignored env files only |
| iOS simulator | Phase 12 | `firstline-mobile-verify` | — |

Client limits that matter: Telegram refuses `http://localhost` in button URLs (the bot then puts
the link in the text); the Telegram in-app browser and the phone's own browser keep separate
cookies.

## Automatic checks per phase

| Phase | Checks (beyond types, tests, guards, commitlint) |
|---|---|
| 0 | Before/after recording byte for byte equal; seam broken three ways, each caught |
| 1 | Baseline check; migration on a `main`-built seeded DB with no synced row touched; backup round trip; shared rules tests |
| 2 | Spike 001's 17 checks on the real tables (`PORTAL_TEST_DATABASE_URL`); caller checks; cookie separation both ways; in-app docs link test |
| 3 | Go vet/test on current Go and 1.23; scripted update stream against the fake Telegram |
| 4 | Runtime closed-loop test (no Bot API call for a portal patient); chart rule on `/api/patient/{id}/channel` |
| 5 | Portal message round trip; media of another chat 404; RTL render |
| 6 | Doorbell rules table test with a fixed clock; closed-loop test (one call, template text only); tick within 8 s |
| 7 | Another patient's prescription 404; removed visits hidden |
| 8 | Staff answers equal before/after; one change row per real change; UPDATE refused |
| 9 | Patient edits recorded with actor patient; allergy removal becomes a message |
| 10 | Demo entry 404 outside a demo; reset wipes portal rows |
| 11 | Docs build, code refs, shots, built-site link check, in-app docs links |
| 12 | Phone jest and types equal baseline plus the new test |

How to rerun everything: the commands in `agents.md` → Checks, plus each DB suite with its own
`*_TEST_DATABASE_URL` on a fresh `createdb -T <template>` copy.

## Docs checks

- Built-site link check: after `pnpm --filter docs build`, every internal `href="/…"` in
  `apps/docs/out/**/index.html` has its `index.html` and anchor (Phase 11 script, rerun at Phase 13).
- Shots owed: `pnpm --filter docs shots` lists slots without images; after Phase 11 only
  `where="telegram"` portal shots may be owed. 4 portal shots owed: portal-03, portal-04,
  portal-05 (telegram), portalstaff-03 (ios-sim).
- In-app help links: `bun test lib/portal/docsLinks.test.ts` in `apps/web`.
- `docs.md` inventory: every "must change" row done.

## Human-only

- [ ] Telegram docs shots portal-03, portal-04, portal-05 on the test install; the iPhone badge
  shot portalstaff-03 on a simulator with synced data.
- [ ] Real Telegram, test install: `/portal` reply and its button; the doorbell text and "Open my
  portal" button; the pairing Yes/No question; a forwarded sign-in link doesn't sign anyone else
  in; button links show no preview; behaviour inside Telegram's in-app browser (cookie kept
  between taps?).
- [ ] Real phone: the portal on a small Android and an iPhone browser, voice note recording,
  photo from the camera, Arabic layout.
- [ ] Translations: the seven non-English languages of every portal and bot text read by a
  native speaker (list per file in each texts file's `REVIEWED`); the privacy statement in each.
- [ ] Wording: Kyle reads the privacy statement, the notice boilerplates and the admin's
  "check your country's rules" note.
- [ ] Docs: Kyle reads the portal pages (preview list from Phase 11), the data-and-privacy
  table and status-and-limits; Telegram screenshots taken on the test install.
- [ ] Clinical: a clinician looks at what patients see of their chart and what they may change.

## Found along the way (not fixed)

- (none yet; F28 was fixed on `main` in 61de4916)
