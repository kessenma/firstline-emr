# Agent Guide — Firstline EMR

Repository guidance for coding agents lives in **[CLAUDE.md](CLAUDE.md)**. Read that
first — it maps the monorepo and links a per-area guide for each subsystem (patient
chart, admin dashboard, notifications, PowerSync, media, Telegram).

## Layout

| Path | What |
|---|---|
| `apps/web` | Next.js app — API routes, patient chart, admin dashboard |
| `apps/mobile` | React Native (bare, Rock + Re.Pack, New Arch) — offline-first via PowerSync |
| `apps/telegram-bots` | Go — patient bot, staff bot, OpenEMR auto-send (no push) |
| `apps/push-gateway` | Go — Firstline's central iPhone push gateway |
| `apps/powersync-server` | PowerSync service and sync rules |
| `apps/translation-service` | Translation API |
| `apps/auth` | Zitadel SSO and oauth2-proxy |
| `apps/object-storage` | S3-compatible storage (RustFS) |
| `apps/livekit-server` | WebRTC SFU for staff calling |
| `apps/research` | research.firstline.care: static research write-ups (Next.js export, MDX); how to add one in its README |
| `packages/shared` | Shared types, media/audio utilities, legal copy |

## Conventions

- **Package manager**: pnpm 10 workspaces, Node 22. Never mix in npm or yarn.
- **Commits**: Conventional Commits, enforced by commitlint.
- **Database**: Drizzle ORM. Schema lives in `apps/web/db/schema/`; migrations are
  generated, not hand-written, and every migration must appear in
  `_journal.json` or it will not run.
- **PowerSync sync rules**: no JOINs, no ORDER BY or LIMIT in data queries, single-table
  SELECTs only. Complex shapes go through views in the `powersync_views` schema.
- **Mobile runtime is Hermes**: `AbortSignal.timeout()` and `TypedArray.prototype.buffer`
  are unavailable. Use `AbortController` with `setTimeout`, and avoid `Buffer.from`
  on typed arrays.
- **Docs and code stay linked** (`apps/docs`, docs.firstline.care). Each feature page lists
  its code in frontmatter (`keyFiles`, `code`); key files carry a
  `// Docs: https://docs.firstline.care/<page>/` comment. When you change a feature:
  1. Find its page: the `Docs:` comment at the top of the file, or
     `node apps/docs/scripts/code-refs.mjs --pages <file>`.
  2. Update the page if what people see or do changed (copy, screenshots per
     `apps/docs/CLAUDE.md`), and add files you created to its `code:` list.
  3. A big change (new feature, changed workflow, something removed, a new table or
     service) gets one line in `apps/docs/content/history/<page>.md`:
     `- YYYY-MM-DD: What changed, in one plain sentence. (<short hash>)`.
     `--history-draft <page>` lists candidate commits. Bug fixes and refactors don't.
  4. Run `node apps/docs/scripts/code-refs.mjs` (and `--write-comments` if it asks).
     CI and the docs build fail on a broken path, a missing or stray `Docs:` comment,
     or a malformed history line.
  New feature with no page yet: say so in your summary rather than writing a page
  unasked; developer-only topics go under `apps/docs/content/docs/developers/`.

## Questions for the maintainer

Agents on the maintainer's Mac put open questions (product, UX, privacy, deploy or merge
order) on the private questions site, questions.testing.firstline.care, rather than in chat or
only in a doc. The tool is `~/ws/oe-survey` (local only; its README has every command). Anyone
else: list your questions in the pull request.

- **One board per plan, spike or thread.** Create it when the questions are written:
  `./sync.py create-board <slug> --title "…" --description "…"`. Never push to another
  thread's board: `push-questions` replaces every question on the board it targets.
- **Write the questions from a script, not by hand**: a JSON array, each item with `id` (the
  doc's own `Q<n>`), `title`, `body` (two or three plain sentences for someone who hasn't read
  the doc: what each choice changes), `choices` (the default or recommended one first),
  `recommended`, `defaultUsed`, `section` ("Needed before building", "Can wait"), `multi`,
  `allowOther: true`, `images: []`, `status: "open"`.
- **Pull before you push**, so answers given meanwhile aren't lost:
  `./sync.py --board <slug> pull-questions --out pulled.json`, append the new items, then
  `./sync.py --board <slug> push-questions <file>`. Keep the source in
  `content/boards/<slug>.json` in that repo and commit only that file.
- **Tie the board to your thread** so answering it wakes you: `./sync.py board-thread <slug>
  <telegram topic>`, or a work item with `--board <slug> --thread <topic> --needs-you "…"`.
- **In the doc**, keep an Open questions table with the same ids and a line naming the board.
  Send the board's address (`./sync.py --board <slug> url`; it holds no token). Read answers
  with `./sync.py --board <slug> pull-answers` and move them into the doc as decisions.
- Don't wait on answers: build on the defaults and say which ones you used.
- Nothing secret on a board, and no details of an unfixed security weakness.

## Testing on phones and simulators

Agents on the maintainer's Mac test on simulators, the Android emulator and the maintainer's
own Android phone, using the shared Mac tools (Hermes skill `mac-agent-tools`). Anyone else:
say in the pull request which devices you tested on.

- **A locked screen is not a blocker.** `hermes-android unlock` unlocks the USB-attached
  phone (PIN from the Mac's Keychain) and `hermes-android done` locks it again; `hermes-screen
  unlock` / `done` do the same for the Mac's own screen. Never type or ask for a PIN or password,
  and never retry an unlock that failed after a PIN went in.
- **Check nobody else is using the phone** first (`./sync.py holds pixel` in `~/ws/oe-survey`),
  then hold it with your work item (`--holds resource:pixel`) and clear the hold when done.
- **On the phone, touch only Firstline** (`com.fajremr`): install, uninstall and its own files.
  Other apps and their data stay as they are. Pass the device serial to every `adb` command
  (`-s`), so nothing lands on the wrong device. Before every tap or typed text, check Firstline
  is the app in front.
- If you raise the screen timeout for a long check, put it back to 30 s before `done`.
- iOS simulators come from `sim-pick` (never `simctl create`), one iOS build at a time, and
  never a simulator and the Android emulator together (memory).

## Secrets

No credentials belong in this repository. Configuration comes from environment
files that are gitignored; `.env.auth.example` and `.env.powersync.example` show
the shape and contain placeholders only. Generate real values locally
(`openssl rand -base64 48`) and never commit them.

## Deployment

Deployment topology is environment-specific and intentionally not described here.
The `docker-compose.*.yml` files at the repository root define the services; each
expects a reverse proxy to terminate TLS in front of it.
