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
| `packages/shared` | Shared types, media/audio utilities, legal copy |

## Conventions

- **Package manager**: pnpm 8 workspaces, Node 22. Never mix in npm or yarn.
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

## Secrets

No credentials belong in this repository. Configuration comes from environment
files that are gitignored; `.env.auth.example` and `.env.powersync.example` show
the shape and contain placeholders only. Generate real values locally
(`openssl rand -base64 48`) and never commit them.

## Deployment

Deployment topology is environment-specific and intentionally not described here.
The `docker-compose.*.yml` files at the repository root define the services; each
expects a reverse proxy to terminate TLS in front of it.
