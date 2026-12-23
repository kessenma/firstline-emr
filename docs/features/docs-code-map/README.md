# Docs code map: audit and plan

Kyle's ask (2026-12-23): link each docs page to the code behind it, link code back to the
docs, keep a history of big changes per page, and add a section for contributors and
developers. This note records the audit, what was built and how to keep it current.

Board for open questions: https://questions.testing.firstline.care/b/docs-code-map

## Audit (2026-12-23)

Five read-only agents mapped every page in `apps/docs/content/docs` to the files that
implement it, and looked for developer topics with no page.

| | Count |
| --- | --- |
| Docs pages mapped | 91 (all of them) |
| Distinct code paths across all maps (files + folders) | 1,365 |
| Paths per page | median about 20; 5 pages over 35 (admin/users 74, clinicians/getting-started 45, anesthesia/during 44, openemr/it-admin-guide 40, openemr/import 38) |
| Pages with code links before this work | 34 (all IT, services, about, a few admin) |
| Mapping confidence | high 72, medium 17, low 2 |
| Effort to link, per page | S 64, M 24, L 3 |
| Developer pages proposed | 26 (11 priority 1) |

Paths used by many pages (shared infrastructure, listed on IT pages only):
`docker-compose.web.yml` (12), `docker-compose.notifications.yml` (11),
`apps/web/db/schema/dataExchange.ts` (10), `docker-compose.yaml` (10).

Raw mappings (on the Mac, not in the repo): `~/.hermes/cache/scratch/fl-docs-audit/*.json`.

### Page copy that disagrees with the code

Found during mapping. Not fixed in this branch (it only touches frontmatter); see board question.

- `leadership/status-and-limits`: puts an admin section for legal texts on the Roadmap, but
  **Legal Documents** exists.
- `admin/index`: the section map leaves out Staff Telegram Bot, Chart Access Record, Privacy
  Settings and Server Setup.
- `admin/analytics`: says Drizzle Studio; the service runs the Drizzle Gateway image.
- `openemr/send`: quotes "Last name is shorter than 2 characters"; the code says "Name is
  shorter than 2 characters…".
- `publishing/index`, `about/changes-since-2025`: say self-hosted servers have no offline
  sync; the quick install's `--sync-domain` sets it up.
- `about/roadmap`: lists "one shared app, each organization enters its own server address",
  which is built.
- `self-hosting/mobile-app` says the app isn't in the App Store yet; `about/changes-since-2025`
  says it is ("Fajr Mission EMR").
- `publishing/build-mac` links the Fastfile by raw URL and `openemr/what-moves` names
  `fhir-mapping.md` as plain text, so the checker can't catch a rename.
- Not confirmed in code: "the reset email names the connected Telegram account"
  (clinicians), "translation silently falls back to English".

### Repo hygiene noticed (not docs)

- Web `pnpm lint` is a no-op; no CI workflow runs the test suites (only docs code-refs and
  the schema check).
- Root `package.json` has scripts for packages that no longer exist (`telegram-bot`,
  `websocket-server`).
- README calls `apps/analytics` self-hosted analytics; it's a Drizzle Gateway Dockerfile.
- About 19 design notes in `docs/` are stale or duplicated (e.g. `docs/AUTHENTICATION.md`,
  `apps/web/db/README.md`, the MedEvac/WebSocket/TanStack notes).

## Decisions from Kyle (2026-12-23)

| Question | Decision |
| --- | --- |
| Where code links go on feature pages | Collapsed "For developers" box at the bottom (chat) |
| Where history lives | Its own page at `/<page>/history/`, mostly text (chat) |
| Docs: comments | Main files only (1-3 per page), managed by the script |
| History depth | Big changes from git, a few lines per page |
| Developer section | Public sidebar section, safe-to-publish topics only |
| Agent rules (AGENTS.md / CLAUDE.md) | Not yet: Kyle reads the draft on branch `docs-agent-rules` first |
| Security-related developer pages | Publish as written |
| Copy that disagreed with the code | Fixed on a separate branch, merged |
| History before November 2026 | Also from the predecessor repos (Fajr EMR, MedFlow) |
| Repo hygiene | Remove dead scripts, fix the README line, add a CI job for the tests |

## What was built

- **Code map** in each page's frontmatter (`keyFiles`, `code`), shown as a collapsed
  "For developers" box at the bottom of the page and appended to the Markdown copies agents
  read (`/llms.mdx/...`, `llms-full.txt`).
- **`// Docs: <page url>` comments** in each page's key files (1-3 per page), written by
  `pnpm --filter docs refs --write-comments`.
- **History pages**: `apps/docs/content/history/<page>.md`, served at `/<page>/history/`
  (not in the sidebar or search, `noindex`), all collected at `/changelog/`.
- **Checker** (`apps/docs/scripts/code-refs.mjs`, already run by CI, the docs build and the
  Docker image) now also fails on: a missing code-map path, a key file without its comment, a
  stray or outdated comment, a history file for a page that doesn't exist, a malformed history
  line. New modes: `--pages <file>`, `--history-draft <page>`, `--write-comments`.
- **Contributors and developers** section: start here, local development, contributing,
  database and migrations, offline sync internals, security model, sign-in internals, access
  control, audit records, demo mode, testing, writing docs. The security-related pages describe
  only what's built; what they leave out is in a private note on the Mac mini.
- **Agent rules** (AGENTS.md, CLAUDE.md, apps/docs/CLAUDE.md): on branch `docs-agent-rules`,
  not merged until Kyle approves.

## Keeping it manageable

1. **Let the checker carry it.** Nothing here relies on people remembering: a moved file, a
   deleted page or a dropped comment fails CI and the docs deploy, with the fix in the message.
2. **Folders over files.** A code map that lists `apps/web/components/rxQrCode/` covers new
   files there without an edit. Only key files are listed one by one.
3. **Few comments.** Comments only in 1-3 key files per page (about 150 files in total), so
   code reviews and merges barely notice them. The script writes them; nobody hand-edits.
4. **History only for big changes**, one line each, written in the same PR as the change.
   `--history-draft` lists candidate commits, so catching up later is cheap too.
5. **CI already notes pages whose code changed** (`--since` on every PR and push). With code
   maps on every page, that note now reaches every feature page, not just IT pages.
6. **Docs redeploy only when quoted code changes.** Links in code maps don't need a rebuild, so
   the deploy workflow rebuilds the docs for `include`/`RepoValues` changes only.
7. **Review in batches.** Once a month (or before a release), run `--history-draft` for the
   pages CI noted and fold anything missing into the history files.
