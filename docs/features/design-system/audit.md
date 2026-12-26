# Design system audit: type, colour, buttons (Dec 2026)

Status: audit done on branch `typography/audit` (from `main` at `a8003ae6`). The plan built on it
is in [README.md](README.md).

What was looked at: the web app (`apps/web`), the phone app (`apps/mobile`), the docs site
(`apps/docs`) and the marketing site (`apps/site`). Lens: Cuvii's
[Typography notes](https://cuvii.dev/notes/typography/) (hierarchy by size, weight, colour and
space; proximity; line length; line height by size; tracking; line breaks; telling I, l and 1
apart; type scales; font loading), plus clinical rules: minimum sizes, big text on phones,
contrast, numbers that line up, Arabic and German.

How: code counts with scripts, computed styles measured in a browser on demo.firstline.care and
the docs site (1440 and 390 px, light and dark), an iOS simulator build against the demo
(light, dark, Accessibility Large and the largest size), and font files read with fontTools.
Not done: Android, Windows and Linux rendering, the iPhone SE, printed output (read from code).

Finding ids: **W** web, **M** phone, **D** docs and site, **T** tokens, **B** buttons and
organization colours. Severity: high = can be misread, clipped or fails contrast; medium =
inconsistent; low = polish.

## The short version

1. **Each app has its own fonts, and the web app doesn't use its own.** Web imports Inter but
   never applies it, so it shows SF, Segoe or Roboto depending on the computer (W1). Docs use
   Geist, the site Inter with Aleo and Figtree, the phone the system font (D12).
2. **The Inter file in the repo can't tell I from l.** It is a trimmed Google Fonts copy without
   the letter variants Inter has for that (`ss02`, `cv05`, `cv08`, `zero`); checked with
   fontTools. Tabular figures (`tnum`) are there but barely used (D3, W15, W7).
3. **No type scale in practice.** Web: 87 % of sizes are `text-xs`/`text-sm`, 52 arbitrary pixel
   sizes down to 8 px, page titles in 7 styles (W8, W19). Phone: 21 sizes, 418 literal sizes,
   49 % of text at 12 pt or less (M5). Site: 61 styles on the home page (D9).
4. **Two global CSS rules undo layout on web and site.** `* { margin: 0; padding: 0 }` sits in
   the utilities layer and cancels every `space-x-*`/`space-y-*` (605 uses), and
   `a { font-size: 18px }` makes links 18 px inside 14 px text (W3, W4, D7).
5. **Colours aren't shared.** "Primary" is navy on the phone, near-black on web and site, teal
   on docs (T1). Phone tertiary text is 2.73:1 (T2, M2).
6. **Buttons:** 17 variants on web, 361 of 753 uses restyle them by hand, 208 raw `<button>`
   elements, 23 looks on 9 pages; the phone's Button draws 1 in 6 buttons, with 12 pt labels
   (B1-B4, M6).
7. **Organization colours stop at patient pages.** The admin picks two colours and shared code
   derives the rest (`packages/shared/src/org/colors.ts`), but staff web pages and the phone
   ignore them; the phone already downloads them (B, organization-identity plan Phase 7).

## Web (W)

| Id | Finding | Sev | Where |
| --- | --- | --- | --- |
| W1 | Inter imported, never applied: every page uses the OS font | high | `apps/web/app/layout.tsx:4` |
| W2 | 5 font files (141 KB) preloaded on every page, nearly unused | medium | `apps/web/app/fonts/index.ts` |
| W3 | `* {margin:0;padding:0}` in `@layer utilities` cancels 605 `space-*` uses in 177 files | high | `apps/web/styles/globals.css:451` |
| W4 | `a { font-size: 18px }` | medium | `globals.css:461` |
| W5 | 10 px status/priority on phone-width patient cards at 3.2:1; 42 more 8-10 px sites | high | patient dashboard cards |
| W6 | Patient ID chip shows a middle piece of a UUID without "…" | high | `PatientIdCell.tsx:47` |
| W7 | No tabular figures in vitals, labs, doses, times (24 uses, none in chart) | medium | chart, dashboard |
| W8 | No roles: page titles in 7 styles, `CardTitle` overridden in 65 of 118 uses, dead `ui/text.tsx` | medium | `components/ui` |
| W9-W10 | Heading levels don't match looks; some headings sit closer to the text above | medium | Missions, admin |
| W11 | Fixed transparent header overlaps page text (Home title under the logo) | medium | `LoggedInNav` |
| W12-W13 | `leading-none` on labels; tracking the wrong way round in places | low | |
| W14 | amber-500 / green-500 used as text (~2.1:1) | medium | |
| W16 | Print sheet in Helvetica at 9/8/7 px; emails in Arial | medium | `AnesthesiaPrintSheet.tsx`, `utils/emails` |
| W17-W23 | Line length on wide rows, no `text-wrap`, near-duplicate sizes, toasts/legal in other families, Arabic/German readiness, dead CSS, table sizes | low | |

Measurements and the proposed web scale: `web-findings.md` in the audit notes (see Sources).

## Phone (M)

| Id | Finding | Sev | Where |
| --- | --- | --- | --- |
| M1 | At big text the chart's fixed header grows to 2× and stays: one line of messages left at Accessibility Large | high | `CHROME_MAX_FONT_SCALE = 2` (~25 places) |
| M2 | Tertiary grey text 2.73:1 light, 3.2-4.2:1 dark (65 texts + 42 placeholders) | high | `utils/colors.ts` `textTertiary` |
| M3 | Prescription cards: drug and dose 12 pt regular, their labels 12 pt semibold; 80 pt label column breaks "Diagn/osis:" | high | Rx card |
| M4 | Clinical text cut with "…": hospital, specialty, allergies (2 lines), chief complaint (1 line) | high | ~15 places |
| M5 | 21 sizes, 418 literals in 77 files, 138 combinations | medium | |
| M6 | No shared Text; `ui/Label` unused; `ui/Button` label 12 pt at every size; 203 files draw their own buttons | medium | `components/ui` |
| M7-M8 | Page titles 28/24/22 pt; section labels 11 pt in Settings, 16 in Profile; anesthesia 16 pt vs chart 12 pt | medium | |
| M9-M10 | "Welco/me" breaks mid-word at the largest size; avatar initials overflow | medium | Home, Profile |
| M11-M12 | Monospace spelled 5 ways (23 places); tabular figures only in the anesthesia record | medium | |
| M13-M17 | Text under 11 pt, line heights without a system, tracking, lone words | low | |

## Docs and marketing site (D)

| Id | Finding | Sev | Where |
| --- | --- | --- | --- |
| D1 | Code comments in code blocks 4.4-4.6:1 light, 3.6:1 dark | high | Fumadocs highlight theme |
| D2 | Screenshot note badges white on light teal in dark mode, 2.49:1 | high | `apps/docs/components/shot.tsx:160,208` |
| D3 | I and l identical at 12 px in Inter and Geist; shipped Inter lacks the fix | high | font files |
| D4 | Docs paragraphs 106-120 characters per line on desktop | medium | `apps/docs/app/global.css:83` |
| D5 | Flat heading scale: h1 28 px serif 400 vs h2 24 px sans 600; headings at body line height | medium | |
| D6 | Two inline-code styles; file paths at 11.9 px | medium | |
| D7-D8 | Site: 18 px links; install page 14 px text at 134-144 characters per line | medium | `apps/site/styles/globals.css:448` |
| D9 | Site: no scale, 132 text elements under 11 px (phone mockups, not hidden from screen readers) | medium | `apps/site/components` |
| D10 | No `text-wrap: balance/pretty`: 9 of 12 site headings end on one word at 390 px | medium | |
| D11-D12 | No Arabic face in any font stack; three brand voices | medium | |
| D13-D20 | Unused preloads, site `font-sans` not Inter, Aleo bold, stacked headings, right-aligned hero, four caption styles, one 975-line CSS file in both site and web | low | |

## Tokens (T)

| Id | Finding | Sev |
| --- | --- | --- |
| T1 | Semantic colours not shared; primary = navy (phone), near-black (web, site), teal (docs) | high |
| T2 | Phone `textTertiary` 2.73:1; error text 4.14:1; warning text 3.03:1 | high |
| T3 | The site is an old fork of web's theme (missed web's contrast fixes) | medium |
| T4 | Docs colours typed by hand; docs not on `@firstline/shared`; deploy filter ignores shared | medium |
| T5 | Same token names, different values: phone radius `md` 8 vs web 6; phone text `base` 14 vs web 16 | medium |
| T6 | The palette generator redefines Tailwind's colour names (`green-500` is teal, `white` is cream) | medium |
| T7 | Role colours are dead on both apps | medium |
| T8-T9 | Line heights stored as multipliers; many phone literals (1,163 spacing, 270 radius, 539 colours) | medium |
| T10-T15 | Name mismatches, dead web tokens, a contrast test that parses CSS by offsets, a wrong turbo output path, overlap with `feat/languages`, `hsl()` wrapping | low |

PocketDev's token system and what not to copy from it (hand-copied CSS that drifted, a font
sync that never deletes, variable fonts named wrong for Android, docs that went stale, rules
without a guard): `tokens-findings.md`, section 3b.

## Buttons and organization colours (B)

| Id | Finding | Sev | Where |
| --- | --- | --- | --- |
| B1 | Three web button systems on one screen (chart header 42/16 px hand-made, section buttons 32/12, others 36/14); 23 looks on 9 pages | medium | chart header, Export dialog |
| B2 | Variant names don't match what they draw (`orange`, `darkBlueOutline` draw black); 1 unused, 6 tied to roles; `submit` adds a second icon | medium | `apps/web/components/ui/button.tsx` |
| B3 | 180 of 361 `<Button className>` overrides are extra variants (size 135, colour 59, round 37, palette colours 20) | medium | web, 104 files |
| B4 | Phone `ui/Button` draws ~17 % of buttons (79 vs ~377 hand-made); 32/40 pt tall, 12 pt labels | high | `apps/mobile/src/components/ui` |
| B5 | Phone has two primaries: Button `#2A3867` in both modes, hand-made buttons navy-600 / cream; neither is web's | high | `apps/mobile/src/utils/buttonColors.ts` |
| B6 | The same variant names mean different things on web and phone | medium | |
| B7 | Staff branding today would misfire: `brandVariables()` writes secondary into `--accent` (hover/selected, 239 uses); ~88 headings use `text-primary`; ~300 palette classes and ~100 hex values stay Firstline's | high | `packages/shared/src/org/colors.ts` |
| B8 | Brand contrast is a warning only, light mode only, at 3:1, while the colour is also used as link/heading text (4.5:1); demo teal links 3.6:1 in dark | high | `contrastWarnings` |
| B9 | Phone parses org colours and ignores them; `createTheme` takes no brand | medium | `apps/mobile/src/utils/orgProfile.ts` |
| B10 | At phone width 41 of 54 dashboard buttons are under 36 px, "+" cut off; chart header buttons wrap to 3 lines (90 px) | medium | web, 390 px |
| B11 | Focus ring 1 px with no offset, invisible on filled buttons; 6 raw buttons remove focus | medium | |
| B12 | No loading or icon slot: 166 spinners and 417 icons placed by hand | low | |
| B13 | ~37 icon-only buttons with no spoken name (7 in the media viewer) | medium | |
| B14 | Three widths of Save on one admin page; status-coloured approve buttons | low | |
| B15 | Disabled = 50 % opacity: labels ~3.3:1 | low | |

Measurements, the proposed set and the old → new mapping: `buttons-branding-findings.md`
(section 3b), the Appearance proposal: section 3c.

## What is already good

- Fonts are local files with next/font's size-adjusted fallbacks: no layout shift on swap, no
  Google fetch at build.
- Web muted text was tuned to 5.3-5.5:1 and is guarded by a test.
- Phone: text scales everywhere (`allowFontScaling={false}` is used nowhere), 76 % of sizes
  already go through the shared scale, line heights are multiplied by size where used, and the
  anesthesia record (whole-point line heights, tabular figures, 16 pt reading text) is a model
  for the rest of the chart.
- `palette.ts` is one hex source with a TS-to-CSS generator already (PocketDev has none).
- Docs heading spacing (48 above, 24 below) and their mobile line length are right.
- Organization colours already compute readable text and a dark-mode shade in shared code.

## Sources

The full findings (measurements, per-page tables, proposed scales, questions) and 150+
screenshots are kept outside the repo in the lead's notes
(`~/.hermes/notes/typography-audit/`: `web-findings.md`, `phone-findings.md`,
`docs-findings.md`, `tokens-findings.md`, `buttons-branding-findings.md`, `shots/`). A few
pictures are in [shots/](shots/).
