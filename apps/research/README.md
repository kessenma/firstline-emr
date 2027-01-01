# apps/research: research.firstline.care

Notes from building Firstline: what we tested, how, and what it changed. A static Next.js
export served by nginx, the same stack as `apps/site` (firstline.care), with the same fonts,
colours and logo, light and dark.

## Run it

```sh
pnpm install --frozen-lockfile --filter research...
pnpm --filter research dev      # http://localhost:3300
pnpm --filter research build    # writes out/
```

Docker (build context is the repository root):

```sh
docker build -f apps/research/Dockerfile -t firstline-research .
docker run --rm -p 8080:80 firstline-research
```

## Adding an article

1. Write `content/<slug>.mdx`. Start it with the article's details:

   ```mdx
   export const meta = {
     slug: 'my-article',               // the address: research.firstline.care/my-article/
     title: 'A plain title',
     standfirst: 'One short paragraph under the title and on the card.',
     description: 'Under ~160 characters, for search results and link previews.',
     length: 'Short read',             // or 'Long read'
     topic: 'medgemma',                // an id from `topics` in content/articles.ts
     author: 'Kyle Essenmacher',
     published: '2027-01',             // YYYY-MM, shown as "January 2027"
     updated: '2027-01-15',            // YYYY-MM-DD; change it on each real revision
   };
   ```

   Then write the article in Markdown. Tables, links and lists work as usual (GitHub-style
   tables through remark-gfm). These blocks work without an import (`components/mdx.tsx`):

   - `<KeyNumbers items={[['124', 'made-up forms'], ['3', 'models']]} />`: headline numbers
   - `<Findings><Finding figure="98% vs 87%">One sentence.</Finding></Findings>`
   - `<Ar>نص عربي</Ar>`: Arabic inside an English sentence (right to left)
   - `<Figure name="…" alt="…" caption="…" />`: an image from `public/images/` (how to make one,
     and the size budget: [art/README.md](art/README.md))

2. Import it in `content/articles.ts` and add it to `articles`:

   ```ts
   import MyArticle, { meta as myArticle } from './my-article.mdx';
   export const articles: Article[] = [..., { ...myArticle, Body: MyArticle }];
   ```

3. New topic? Add it to `topics` in the same file (id, title, one-line lead). A topic shows on
   the index only once it has an article, so don't add empty or "coming soon" topics.

The index, the article page, `sitemap.xml` and `feed.xml` (RSS) all read that list.

### How we write them

- First person, plain and short. Say what was tested, on what, and what it can't tell us.
- Every number comes from a file in the repo (a spike's results, a write-up in `docs/`), and the
  article links to it. Don't round in a way that changes a comparison.
- Say when cases are made up or not checked by a clinician, near the numbers, not only at the end.

## Where things are

| Path | What |
| --- | --- |
| `content/` | Articles (MDX), `articles.ts` (the list and topics), `types.ts` |
| `app/page.tsx` | The index, grouped by topic |
| `app/[slug]/page.tsx` | One static page per article |
| `app/feed.xml/`, `app/sitemap.ts`, `app/robots.ts` | Feed, sitemap, robots, built at build time |
| `components/` | Header, footer, theme toggle, card, byline, MDX blocks, `Picture`/`Figure` |
| `art/` | Blender scripts for every image, and the encoder ([art/README.md](art/README.md)) |
| `public/images/` | The encoded images (AVIF and WebP, 800 and 1600 px) |
| `styles/globals.css` | Article typography; imports the generated files below |
| `styles/*.generated.css`, `styles/generated-palette.css` | Colours and fonts from `@firstline/shared/theme`; regenerate with `pnpm --filter @firstline/shared generate:css` |
| `app/fonts/` | Font copies placed by `pnpm --filter @firstline/shared sync:fonts` |

## Deploy

Coolify app `research` (Dockerfile build pack, `/apps/research/Dockerfile`, port 80) on the
Firstline server. The Deploy workflow (`.github/workflows/deploy.yml`) deploys it after a push to
`main` that changes `apps/research/` or the lockfile; run it by hand with `apps=research`.
