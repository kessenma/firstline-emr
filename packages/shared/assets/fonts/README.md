# Shared font files

One copy of every font the web app, the marketing site and the docs load. Roles, families and
which app gets which file: `font-roles.json`. All four families are under the SIL Open Font
License 1.1; each licence text sits next to its file and is copied with it.

| Role | File | Apps | Made from |
| --- | --- | --- | --- |
| sans (UI text) | `inter.woff2` (71 KB) | web, site, docs | rsms/inter v4.1 `InterVariable.ttf` |
| mono (codes, keys, commands) | `geist-mono.woff2` (23 KB) | web, site, docs | Google Fonts Geist Mono, latin |
| display (docs and site headings) | `dm-serif-text.woff2` (17 KB) | site, docs | Google Fonts DM Serif Text, latin |
| arabic | `noto-sans-arabic.woff2` (89 KB) | web, site, docs | google/fonts `NotoSansArabic[wdth,wght].ttf` |

## After changing a file or a role

```sh
pnpm --filter @firstline/shared sync:fonts      # copy into apps/*/app/fonts, delete strays
pnpm --filter @firstline/shared generate:css    # rewrite fonts.generated.css in each app
```

Then update the app's `app/fonts/index.ts` (next/font/local needs literal paths there).
`src/theme/fontSync.test.ts` fails until the copies, the strays and the `index.ts` files agree.
The phone gets its own static files in Phase 6 of `docs/features/design-system/README.md`.

## How the files were made

fontTools 4 (`pyftsubset`, with brotli for woff2):

```sh
# Inter: keep the wght axis, pin the optical-size axis at the text design
python -c "from fontTools.ttLib import TTFont; from fontTools.varLib import instancer; \
  instancer.instantiateVariableFont(TTFont('InterVariable.ttf'), {'opsz': 14}).save('Inter-wght.ttf')"
pyftsubset Inter-wght.ttf --layout-features='*' --flavor=woff2 --output-file=inter.woff2 \
  --unicodes='U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0100-017F,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD'

# Noto Sans Arabic: pin width at 100, keep weight; the same ranges as its unicode-range
python -c "from fontTools.ttLib import TTFont; from fontTools.varLib import instancer; \
  instancer.instantiateVariableFont(TTFont('NotoSansArabic[wdth,wght].ttf'), {'wdth': 100}).save('Arabic-wght.ttf')"
pyftsubset Arabic-wght.ttf --layout-features='*' --flavor=woff2 --output-file=noto-sans-arabic.woff2 \
  --unicodes='U+0600-06FF,U+0750-077F,U+FDF0-FDFF,U+FE70-FEFF'
```

`--layout-features='*'` keeps Inter's `cv05` (l with a tail), `cv08` (I with serifs), `ss02`,
`tnum`, `zero` and `case`. The apps turn on `cv05` and `cv08` for all UI text
(`--font-sans--font-feature-settings`).
