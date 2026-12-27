# Shared font files

One copy of every font the web app, the marketing site, the docs and the phone app load. Roles,
families and which app gets which file: `font-roles.json`. One family plus mono everywhere
(Kyle, Q4): Inter for all text, headings included, Geist Mono for codes; Noto Sans Arabic only
fills in Arabic letters. No display or serif face (DM Serif Text, Aleo and Figtree were removed;
`src/theme/fontSync.test.ts` fails if one comes back). All three families are under the SIL
Open Font License 1.1; each licence text sits next to its file and is copied with it.

| Role | File | Apps | Made from |
| --- | --- | --- | --- |
| sans (UI text and headings) | `inter.woff2` (71 KB) | web, site, docs | rsms/inter v4.1 `InterVariable.ttf` |
| mono (codes, keys, commands) | `geist-mono.woff2` (23 KB) | web, site, docs | Google Fonts Geist Mono, latin |
| arabic | `noto-sans-arabic.woff2` (89 KB) | web, site, docs | google/fonts `NotoSansArabic[wdth,wght].ttf` |

## After changing a file or a role

```sh
pnpm --filter @firstline/shared sync:fonts      # copy into apps/*/app/fonts, delete strays
pnpm --filter @firstline/shared generate:css    # rewrite fonts.generated.css in each app
```

Then update the app's `app/fonts/index.ts` (next/font/local needs literal paths there).
`src/theme/fontSync.test.ts` fails until the copies, the strays and the `index.ts` files agree.

## Phone (static files in `native/`)

React Native can't pick a weight out of a variable font (Android looks a family up by file
name and synthesises weights), so the phone gets one static TTF per weight. File name =
PostScript name; the phone asks for that name per weight (`fontForWeight()` in
`apps/mobile/src/theme/typography.ts`) and never sets `fontWeight` on these faces.

| Role | Files (bytes) | Made from |
| --- | --- | --- |
| sans | `Inter-Regular.ttf` 99,936 · `Inter-Medium.ttf` 99,972 · `Inter-SemiBold.ttf` 100,116 · `Inter-Bold.ttf` 100,160 | rsms/inter v4.1 `InterVariable.ttf` (sha256 `4989b125…`) |
| mono | `GeistMono-Regular.ttf` 45,036 · `GeistMono-SemiBold.ttf` 45,080 | google/fonts `ofl/geistmono/GeistMono[wght].ttf` (sha256 `d00e590b…`) |

Together 490,300 bytes (479 KB) in each of the iOS and Android apps. Licences:
`native/Inter.LICENSE.txt`, `native/GeistMono.LICENSE.txt` (OFL 1.1; the copyright and licence
lines are in each file's name table too).

- Inter: `wght` instanced at 400/500/600/700, `opsz` pinned at 14 (the web file's text design).
  `cv05` (l with a tail) and `cv08` (I with serifs) are baked in: their substitutions are
  written into the cmap, because React Native can't turn on character variants per text (iOS
  `fontVariant` knows only the numeric and stylistic-set values). `tnum` stays a feature
  (`fontVariant: ['tabular-nums']` works on both platforms), so do `zero`, `ss02` and `case`.
- Geist Mono: `wght` at 400 and 600; its I, l and 1 already differ, nothing baked.
- Both: subset to the same Latin ranges as `inter.woff2`, every layout feature kept, names
  rewritten (family `Inter` / `Geist Mono`, style, PostScript `Inter-SemiBold` ...), no STAT.
  Arabic is not in these files: iOS and Android fall back to their system Arabic face (Q14).

```sh
# fontTools 4 (+ brotli); writes the six files, byte-for-byte the same on every run
python scripts/make-native-fonts.py InterVariable.ttf 'GeistMono[wght].ttf' out/
cp out/*.ttf assets/fonts/native/
pnpm --filter @firstline/shared sync:fonts
```

`sync:fonts` copies them to `apps/mobile/ios/FajrEMR/Fonts/` and
`apps/mobile/android/app/src/main/assets/fonts/` (deleting font files no role names there),
keeps the Xcode `Fonts` group and the app target's Resources phase in step, lists them in
`UIAppFonts` of both Info plists, and writes `src/theme/fonts.generated.ts` with the PostScript
names read from the files. A new weight: add it to the role's `native` in `font-roles.json`,
make the file, sync. `src/theme/nativeFontSync.test.ts` fails until everything agrees. The
fonts reach phones only with a new app build.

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
