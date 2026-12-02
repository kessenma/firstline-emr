# apps/docs: Firstline self-hosting docs (docs.firstline.care)

Static docs site for **IT managers who self-host Firstline**. Fumadocs (`fumadocs-ui` via the Base UI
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
- **Audience is IT managers**, not developers. Put commands in fenced code blocks, and use callouts for
  warnings that can cause data loss or a security exposure. End pages with "Upstream docs" links rather
  than duplicating Coolify or Docker docs.
- **Numbers:** label measured resource numbers with their source and date. Don't document unbuilt
  features (e.g. the staff Telegram bot) until they ship.
- Fumadocs APIs change often. Check https://fumadocs.dev/llms.txt before changing layout or search
  code.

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
- Use code references on IT and "how it works" pages. Leadership, clinician, patient and pharmacist
  pages stay free of code.
- Before a refactor: `pnpm --filter docs refs --list apps/web/lib/` lists the pages that reference a path.
  `node scripts/code-refs.mjs --since main` lists pages whose referenced files changed on a branch (CI
  adds these as notes on pull requests and pushes).
- The Markdown copies (Copy Markdown, `/llms.mdx`, `llms-full.txt`) turn `Source` and `RepoValues` into
  plain Markdown (`lib/code-refs-markdown.ts`).

## Known noise

`next build` prints a Turbopack CSS warning about `::highlight(fd-search)` coming from Fumadocs'
stylesheet. It's harmless: the rule and the theme are still emitted.
