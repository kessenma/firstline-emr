# apps/docs: Firstline docs (docs.firstline.care)

Static docs site for everyone who touches Firstline: leadership, clinicians (doctors, triage),
patients and pharmacists, admins, IT managers who self-host, and researchers/developers. Fumadocs (`fumadocs-ui` via the Base UI
build, `fumadocs-core`, `fumadocs-mdx`) on Next.js 16, exported with `output: 'export'`.

## Layout

| Path | What |
| --- | --- |
| `content/docs/**.mdx` | Pages. Frontmatter: `title`, `description` |
| `content/docs/**/meta.json` | Sidebar order (`pages`). Root `meta.json` uses `---Label---` separators and `...folder` to flatten folders into labeled sections |
| `app/(docs)/[[...slug]]/page.tsx` | Renders every page. Docs are mounted at the site root (`docsRoute = '/'` in `lib/shared.ts`) |
| `app/api/search/route.ts` | Static Orama index (`staticGET`), fetched and searched in the browser by `components/search.tsx` |
| `app/llms*.txt`, `app/llms.mdx/` | Markdown copies for "Copy Markdown" and LLM tools |
| `app/og/pages/` | Build-time Open Graph images |
| `app/global.css` | Theme: `--color-fd-*` overrides (Firstline teal; hex values copied from `packages/shared/src/theme/palette.ts`) and fonts |
| `lib/layout.shared.tsx` | Header ("[logo] Firstline / Docs" breadcrumb, PocketDev-docs style), GitHub + "Open Firstline" links |
| `components/mdx.tsx` | MDX components available without imports (Callout, Steps, Tabs, Cards, Source, RepoValues, …) |
| `components/source.tsx`, `lib/code-refs*.{mjs,ts}` | Code references: links to repo files, lists read from the code, Markdown-copy conversion |
| `scripts/code-refs.mjs` | Checks every code reference (runs before `build`, in CI and in the Dockerfile) |
| `Dockerfile.dockerignore` | Build context for the Dockerfile: the whole repo minus deps, builds and secrets (pages read repo files) |

## Rules

- **Static only.** No server-only features: no dynamic route handlers, no `cookies()`/`headers()`, and
  no ISR. Every route must prerender (`revalidate = false`, `generateStaticParams`).
- **No workspace dependencies.** It's deliberately standalone, so `turbo prune docs` stays tiny. Copy
  brand values in; don't import `@firstline/shared`. Reading repo files at build time through the
  code-reference components below is fine: the Dockerfile copies those files in.
- **Internal links** use trailing slashes (`/self-hosting/overview/`) because `trailingSlash: true`.
- **Audience tracks** (sidebar sections in `content/docs/meta.json`): Leadership, Clinicians, Patients and
  pharmacists, Admin dashboard, IT and self-hosting, Services, About. Each track opens with a short
  "start here" page. Leadership, clinician and patient pages use plain language and no code; IT and
  About pages may reference code. On IT pages put commands in fenced code blocks, use callouts for
  warnings that can cause data loss or a security exposure, and end with "Upstream docs" links rather
  than duplicating Coolify or Docker docs.
- **Voice:** humble and practical, short, screenshot-first, bullets over paragraphs. Describe what
  exists now; future work goes on `/about/roadmap/`. No compliance or encryption claims the code
  doesn't back. Never describe unfixed security weaknesses (report them privately per SECURITY.md).
- **Numbers:** label measured resource numbers with their source and date. Don't document unbuilt
  features (e.g. the staff Telegram bot) until they ship.
- Fumadocs APIs change often. Check https://fumadocs.dev/llms.txt before changing layout or search
  code.

## Screenshots

`<Shot id="<page code>-<NN>-<slug>" where="web|web-phone|ios-sim|device|telegram" alt="…">capture note</Shot>`
(`components/shot.tsx`) shows a dashed placeholder until `public/screens/<id>.jpg` exists, then the
image; no page edit needed. `marks={[{ title, text }]}` adds numbered notes (add `x`/`y` in frame
pixels once the image exists). `<Shots>` puts phone shots side by side.

- `pnpm --filter docs shots` validates ids and counts shots per capture location; `-- --md` writes
  `SHOTS.md`, the capture checklist. Ids never get renumbered; new shots take the next free number.
- Capture from the local demo (`pnpm --filter web db:seed-demo`, accounts `<name>@demo.firstline.local`),
  never from a live instance. Blur staff emails and names in messaging and admin screens.
- Page codes: each page's code is the first part of its shot ids (`triage-02-…`). Keep one code per page.

## Code references

Pages can point at code in the repo. Every reference is checked by `scripts/code-refs.mjs`, which runs
before `pnpm build`, in CI (`.github/workflows/docs-code-refs.yml`) and in the Dockerfile, so a moved or
deleted file fails the build instead of shipping a dead link.

| Write | Gives |
| --- | --- |
| `<Source path="apps/web/lib/dal.ts" />` | Link to the file on GitHub (`main`). Folders end in `/`. Optional label as children |
| `<include cwd lang="yaml">../../docker-compose.web.yml#region-name</include>` | Code pulled into the page at build time (Fumadocs). Mark the region in the file with `# #region region-name` / `# #endregion` (`//#region` in TS) |
| `<RepoValues path="packages/shared/src/patient/enums.ts" name="PATIENT_STATUS_VALUES" />` | The string values of an exported array, object or enum, as a list (`inline` for a sentence). Put the list form on its own line |

- Link to files, never to line numbers. Quote with regions, not copied snippets.
- Use `Source`/`include`/`RepoValues` in the body of IT, developer and "how it works" pages.
  Leadership, clinician, patient and pharmacist pages keep code out of the body: their code goes in
  the frontmatter code map below, which renders collapsed at the bottom.
- Before a refactor: `pnpm --filter docs refs --list apps/web/lib/` lists the pages that reference a path.
  `node scripts/code-refs.mjs --since main` lists pages whose referenced files changed on a branch (CI
  adds these as notes on pull requests and pushes).
- The Markdown copies (Copy Markdown, `/llms.mdx`, `llms-full.txt`) turn `Source` and `RepoValues` into
  plain Markdown (`lib/code-refs-markdown.ts`).

## Code map, Docs: comments and history

Every feature page lists the code behind it in frontmatter. The page shows it in a collapsed "For
developers" box (`components/code-map.tsx`), grouped automatically by path (`lib/code-map.mjs`):

```yaml
keyFiles:            # 1-4 files to start from; each gets a "Docs:" comment pointing here
  - apps/web/app/api/rx-order-qr-code/patient/[uuid]/route.ts
code:                # what else a developer would open; folders end in "/"
  - apps/web/components/rxQrCode/
  - apps/web/db/schema/medOrders.ts
  - docs/features/messaging/
```

- Prefer a folder when the whole folder is the feature (new files are then covered). Aim for 5-25
  entries. Don't list shared infrastructure (`dal.ts`, `db/index.ts`) on every page.
- Key files: the route, screen or view model a developer should open first. Not JSON, Markdown or
  migrations (applied migrations are never edited), and nothing under `apps/docs/`. `pnpm --filter docs refs --write-comments` adds,
  updates and removes the `// Docs:` comments to match; the check fails when they disagree.
- History: `content/history/<page path>.md`, shown at `/<page>/history/` (not in the sidebar or
  search) and collected at `/changelog/`. Lines `- YYYY-MM-DD: One plain sentence. (abc1234)`,
  newest first. Only big changes: a feature added or removed, a changed workflow, a new table or
  service. `pnpm --filter docs refs --history-draft <page>` lists candidate feat/fix commits.
  Lines from before this repo (November 2026) end in `(Fajr EMR)` or `(MedFlow)` instead of a hash:
  those repos are private, so their hashes would be dead links. Security work is described as what
  was built, never as the weakness it closed.
- `pnpm --filter docs refs --pages <file>` names the pages that cover a file.

## Known noise

`next build` prints a Turbopack CSS warning about `::highlight(fd-search)` coming from Fumadocs'
stylesheet. It's harmless: the rule and the theme are still emitted.
