# Docs illustrations

Fine-line pictures for the docs pages: calm teal outlines, neutral people (no facial features), no
words inside the picture. One picture per page at most, where it explains an idea a screenshot
can't (where data goes, what works offline, who shares a chart).

## Files

| Path | What |
| --- | --- |
| `illustrations/parts.mjs` | Shared parts (people, phone, laptop, server, database, chart sheet, speech bubble, small icons) and the style block |
| `illustrations/scenes.mjs` | One function per picture, with its name, height and SVG `<title>`; the first twelve pictures, and the list of all of them |
| `illustrations/scenes-<section>.mjs` | More pictures, one file per docs section (`clinical`, `admin`, `hosting`, `tech`); each exports a default array of the same shape and may define small parts it alone needs |
| `illustrations/build.mjs` | Writes `public/illustrations/<name>.svg` and `components/illustration-sizes.ts` |
| `components/illustration.tsx` | The `<Illustration>` figure used in pages |

Edit `parts.mjs` or `scenes.mjs`, then run `pnpm --filter docs illustrations` and commit the
generated SVGs and `illustration-sizes.ts` with the change. Add `-- --preview /tmp/sheet.html` to get
a review sheet of every picture in light and dark, and
`-- --only scenes-admin.mjs --preview /tmp/sheet.html` for one file's pictures only (writes nothing else).

## Conventions

- **Canvas:** `viewBox="0 0 640 H"`, H usually 256 (shorter for diagrams, e.g. 180). People stand on a
  faint ground line at y = 242; a standing adult's head centre is at y ≈ 76 (seated ≈ 112). Keep
  about 24 px clear at the sides.
- **Lines:** stroke 1.6, round caps and joins. Text-like rows are 2.4 wide. Fills are the page
  background ("paper"), so a shape in front hides the lines behind it.
- **Colour:** never a hex value in a part or scene, only class names (listed at the top of
  `parts.mjs`): `line`, `faint`, `row`, `row-ink`, `tint`, `ink`, `accent`, `accent-line`,
  `accent-edge`, `link`, `warm`, `warm-line`, `screen`, `detail`, `optional`. They map to six
  variables: `--fl-ink`, `--fl-accent`, `--fl-faint`, `--fl-tint`, `--fl-warm`, `--fl-paper`.
  `app/global.css` sets them for the light and dark docs themes (teal 500 / 700 from
  `packages/shared/src/theme/palette.ts`, teal 200 / 400 in dark). Each SVG also carries its own
  light values and a `prefers-color-scheme: dark` fallback, so it reads when opened on its own.
- **Meaning:** dashed accent lines are data moving between things; warm marks something waiting
  or urgent; dashed outlines are optional parts. A phone in someone's hand can be shown close up
  in a large phone with a faint callout.
- **People:** no faces. Vary hair and head coverings (`short`, `long`, `bun`, `crop`, `cap`,
  `scarf`); clinicians may wear a coat and stethoscope, staff a lanyard. Don't tie a look to a role.
- **Size:** each SVG under 30 KB (the build fails above). They are around 3–6 KB.
- **Accuracy:** draw only what the page says. Check a picture about data, security or offline work
  against the page text line by line.

## Using one on a page

```mdx
<Illustration
  name="offline-triage"
  alt="Triage staff register a seated patient on a phone with no connection; the new record waits on the phone until the server can be reached."
  caption="Staff keep working in the iPhone app without a connection; changes sync when it's back."
/>
```

Place it after the page's opening paragraph (or the first screenshot). `alt` describes the scene
for screen readers; `caption` is one short, plain sentence about what it means, with no rhyme and
no claim the page doesn't make. The figure loads when it scrolls near the viewport and follows the
docs theme toggle.