# Design system: shared type, colour and buttons for phone, web and docs

Status: plan, written 2026-12-26 on branch `typography/audit` (from `main` at `a8003ae6`).
Kyle's questions are on the survey site, board **design-system**
(questions.testing.firstline.care). Work goes ahead on the recommended defaults until he answers.
The audit behind it: [audit.md](audit.md).

## Goal

One set of rules for type, colour, spacing, corner radius and buttons, kept in one shared place
and used by the phone app, the web app, the docs and the marketing site, so Firstline looks the
same and reads well everywhere. Organizations running their own server can then set their own
colours for every screen from one admin section, without breaking contrast or clinical colours.

## Why this is needed

- Each app picks its own fonts; the web app doesn't even apply the one it loads (W1, D12).
- No type scale in practice on any app (W8, M5, D9), sizes down to 7-10 px (W5, W16, M13, D9).
- Colours aren't shared: "primary" is navy, near-black or teal depending on the app (T1).
- Buttons: 17 web variants and hand-styled overrides; phone buttons drawn by hand in 203 files (B).
- Organization colours reach patient pages only (organization-identity plan D11: "Staff pages
  keep Firstline colors until Phase 7").
- An earlier web-only theme refactor (`docs/features/theming/`, Dec 2025) moved colours to CSS
  variables but has no shared tokens, type or phone part. This plan replaces it.

## Outcome we want

- `@firstline/shared/theme` holds every design token (PocketDev's structure, Firstline's values):
  palette, semantic light and dark colours, spacing, radius, type scale and roles, font roles.
- Web, site and docs get their CSS variables from one generator; nothing is copied by hand.
- The phone gets the same tokens as TypeScript and draws text through `typeStyles` / `ui/Text`.
- Inter (full build, with the I/l/1 variants) for UI text everywhere, Geist Mono for codes and
  numbers in columns, DM Serif Text for docs and site headings only.
- One button set (same intents and sizes) on web and phone.
- An admin **Appearance** section: the organization's colours (and logos) apply to staff web
  pages and the phone too, with contrast guaranteed by shared code.
- Guard tests stop the old patterns from coming back (ratchets that only count down).

## Non-goals

- Admins choosing fonts, type sizes, or the colours of clinical states (error, warning, allergy,
  success). Those stay fixed for legibility and safety (D9).
- A per-organization app icon or App Store name (organization-identity plan, unchanged).
- Redesigning screens. This plan changes how text, colour and buttons are drawn, not layouts,
  except where a finding needs it (M1 chart header at big text, W11 header overlap).
- Rewriting every screen file in one branch (see F1).

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | 656 files carry type styles (web 351, phone 262, site 34, docs 9); 372 changed on `main` in 14 days and 251 are touched by 87 active unmerged branches | lead's churn script | Change values centrally first (tokens, generated CSS, shared components). Screen sweeps go in small folder-sized branches that merge within a day, guarded by ratchets |
| F2 | Tailwind 4 everywhere; `@theme` variables (`--text-*`, `--radius-*`, `--color-*`) can be generated | `apps/*/styles`, `apps/docs/app/global.css` | Roles become Tailwind classes (`text-body`, `text-page-title`) without a config file |
| F3 | A TS-to-CSS generator already exists for the palette (`packages/shared/scripts/generate-css-palette.ts`, turbo `generate:css`) but writes web only; the site's copy is by hand and the turbo output path is wrong (T13) | | Extend it into `generate-theme-css.ts`, writing one file per web app |
| F4 | Docs may not depend on workspace packages ("Copy brand values in", `apps/docs/CLAUDE.md` Rules) | | The generator writes into `apps/docs` and a test checks it is current; the docs deploy then runs because `apps/docs` changed |
| F5 | The repo's Inter is a Google subset without `ss02`/`cv05`/`cv08`/`zero` (fontTools); it has `tnum` | `apps/web/app/fonts/inter.woff2` | Ship Inter 4.x from rsms/inter (OFL), subset with layout features kept |
| F6 | `* {margin:0;padding:0}` and `a {font-size:18px}` in `@layer utilities` | `apps/web/styles/globals.css:451,461`, site same | Remove first, on their own branch with before/after shots: every later screenshot depends on it |
| F7 | Organization colours: admin picks two, `brandVariables()`/`brandCss()` derive the rest with dark shades and readable text; applied by `OrgBrandStyle` on patient layouts; the phone parses `primaryColor`/`secondaryColor` and ignores them | `packages/shared/src/org/colors.ts`, `apps/web/components/org/OrgBrandStyle.tsx`, `apps/mobile/src/utils/orgProfile.ts` | The hub is mostly wiring, once buttons and colours read semantic tokens |
| F8 | PocketDev's pitfalls: hand-copied CSS drifted, sync never deletes fonts, variable fonts named so Android falls back, docs went stale, no guard | `tokens-findings.md` 3b | Generate everything; sync deletes strays; static Inter instances per weight on the phone; docs link to token files; ratchets from day one |
| F9 | `feat/languages` (not on `main`) touches no theme files but 270 UI files, and adds no Arabic font | | Central phases can land now; folder sweeps in overlapping folders wait for it; font stacks name an Arabic face |
| F10 | Phone fonts are native files: a new App Store / Play build | | The phone's font phase ships with the next app build (Kyle, K3); everything else on the phone is JS-only |

## Architecture decisions

**D1. PocketDev's structure, Firstline's values** (Kyle, K1). Copy: `semantic.ts`
(`lightTheme` / `darkTheme`, `SemanticTheme`), the type scale as size/line-height pairs,
semantic type roles, `font-roles.json` with PostScript names read from the files, the phone's
`typeStyles` layer, the migration rules and their exceptions. Don't copy: the Bauhaus palette,
hand-copied CSS, runtime `@font-face` injection, a `dist` build, regex edits of source files.

**D2. Layout of `@firstline/shared/theme`** (source-only TS, as today):

```
packages/shared/
  assets/fonts/            font files + font-roles.json (role -> web file, native files per weight)
  src/theme/
    palette.ts, roles.ts, role-icons.ts, status.ts   (kept)
    semantic.ts            NEW  lightTheme / darkTheme (+ legacyWeb until colours converge, D6)
    spacing.ts             spacing (4 px grid) + borderRadius (Tailwind names, D5)
    typography.ts          NEW  typographyScale pairs, typeRoles, fontWeights, fontFamilyTokens
    fonts.generated.ts     NEW  written by sync: PostScript names per role and weight
    buttons.ts             NEW  button intents and sizes (D8), as data both apps read
  scripts/
    generate-theme-css.ts  replaces generate-css-palette.ts; writes apps/web/styles/theme.generated.css,
                           apps/site/styles/theme.generated.css, apps/docs/app/theme.generated.css
    sync-fonts.ts          copies role files only to each app, deletes strays, patches the Xcode
                           project by group name, sets UIAppFonts, writes fonts.generated.ts
```

The phone imports TS. Web, site and docs import only their generated CSS plus `next/font/local`
files placed by the sync (next/font keeps its size-adjusted fallback, so no layout shift).

**D3. Fonts.** Inter for UI text on every app, from rsms/inter 4.x, subset to Latin + Latin
Extended with OpenType features kept; `cv05` (l with tail) and `cv08` (I with serif) on for all
UI text, `tnum` on for numbers in columns, `zero` in the code role (Q2). Geist Mono for codes,
record numbers, keys and commands everywhere, the phone included (Q3). One family plus mono
(Kyle, Q4): docs and site headings are Inter too; DM Serif Text, Aleo and Figtree are dropped,
and `fontSync.test.ts` fails if a serif or display face comes back. Arabic: Noto Sans Arabic
subset with `unicode-range` on web, so it downloads only when Arabic shows; the phone uses the
system Arabic face, which iOS and Android pick automatically for missing glyphs (Q14). Phone
files are static instances named by PostScript name (`Inter-Regular`, `-Medium`, `-SemiBold`,
`-Bold`, `GeistMono-Regular`, `-SemiBold`), and `typeStyles` maps weight to family, never
`fontWeight` on a custom face (F8). Android: `includeFontPadding: false` on text roles.

**D4. One role list, per-platform numbers only where the platform needs it.**

| Role | Web (px) | Phone (pt) | Docs (px) | Use |
| --- | --- | --- | --- | --- |
| display | 32/38 700 -0.02em | 32/36 700 | 32/38 600 -0.02em (28/34 < 640 px) | stats, hero, docs h1 |
| pageTitle | 24/30 600 -0.015em | 28/34 700 | (h1 = display) | one per screen |
| sectionTitle | 20/26 600 | 20/25 600 | 24/30 600 (h2) | sections, dialogs, sheets |
| cardTitle | 16/22 600 | 16/21 600 | 18/24 600 (h3) | cards, groups |
| body | 14/20 400 | 14/20 400 | 16/27 400 | default text and clinical values |
| bodyStrong | 14/20 600 | 14/20 600 | | names, drug names, emphasis |
| reading | 16/24 400 | 16/22 400 | (= body) | notes, legal, anesthesia record, long help |
| label | 14/20 500 | 13/18 500 | | form labels, list subtitles |
| caption | 12/16 400 | 12/16 400 | 14/21 | timestamps, hints, meta |
| overline | 11/16 600 caps +0.06em | 11/14 600 caps +0.06em | 12/16 | group labels, badges |
| value | 16/22 600 tnum | 16/22 600 tnum | | vitals, labs, doses |
| code | 13/20 mono | 14/20 mono | 0.875em mono | record no., ICD, keys |
| button | sm 13 / md 14 / lg 16, 500 | sm 13 / md 15 / lg 17, 600 | | button labels (D8; `typeRoles.button` follows in 5d) |

Scale steps: 11, 12, 13, 14, 16, 18, 20, 24, 28, 32 (the docs-only 36 went with the serif h1).
Site marketing headings (`text-3xl` and up) keep Tailwind's steps: Inter 600, -0.02em, and
-0.025em (`tracking-tight`) from `text-5xl`. Minimum sizes (Q5): content
≥ 12, clinical values ≥ 14, 11 only for uppercase labels and badges. Line heights are whole
pixels/points (RN reads points; the multiplier tokens go, T8). Headings get `text-wrap:
balance`, paragraphs `pretty`. Exact numbers are confirmed in Phase 0 against today's most used
combinations so the first phases change as little as possible.

**D5. Token names.** Tailwind's names for radius and text steps (web keeps rendering as it does;
the phone gets an invisible codemod), the phone's names for spacing (values already match
Tailwind's 4 px grid). Roles become `text-<role>` classes generated with Tailwind 4's
`--text-<role>--line-height`, `--letter-spacing` and `--font-weight` sub-properties.

**D6. Colours converge in one switch.** `semantic.ts` holds the target `lightTheme`/`darkTheme`
(today's phone values, navy primary, Q1) and `legacyWeb` (today's web values). Phase 0 generates
web, site and docs CSS from their current values, so nothing changes on screen. The colour phase
then points the generator at the target set: one reviewed change instead of a sweep. Status text
gets its own roles (`errorText`, `warningText`, `successText`) that reach 4.5:1. The generator
stops redefining `white`/`black` (T6). Role colours stay for icons and chips; dead role theming
goes (Q12).

**D7. Guards.** A ratchet test per pattern counts today's occurrences and fails if the count
rises: phone literal `fontSize`/`fontWeight`/`lineHeight`, `fontFamily` strings, hex colours;
web arbitrary `text-[Npx]`, raw `<button>`, `<Button className>` overrides that change colour or
size, hard-coded Tailwind palette colours in staff components. Each sweep lowers the number in
the same commit. Plus: generated CSS is current, synced fonts hash-equal, every text role reaches
4.5:1 on its surfaces in both themes (replaces `apps/web/styles/darkTheme.test.ts` string
parsing).

**D8. One button set** (B1-B6, Q15, Q21, Q22). `packages/shared/src/theme/buttons.ts` holds
the spec; web reads it through generated CSS variables and `cva`, the phone through `StyleSheet`.

| Intent | Use | Fill / border / label |
| --- | --- | --- |
| `primary` | the one main action in a region | `primary` / - / `primaryForeground` |
| `secondary` | second action, quiet fill | `secondary` / - / `secondaryForeground` |
| `outline` | neutral and toolbar actions | `background` / `borderStrong` (3:1) / `foreground` |
| `ghost` | row and inline actions | - / - / `foreground`, hover neutral `accent` |
| `destructive` | delete after confirm | `destructive` / - / `destructiveForeground` |
| `destructive-quiet` | row "Remove" | - / - / `errorText` (4.5:1) |
| `link` | inline action | - / - / `primaryText`, underline |

| Size | Web | Phone | Label web / phone |
| --- | --- | --- | --- |
| `sm` | 32 (40 under `pointer: coarse`) | 36 + `hitSlop` to 44 | 13 / 13 |
| `md` | 36 | 44 (48 Android) | 14 / 15 |
| `lg` | 44 | 52 | 16 / 17 |
| `icon-sm`, `icon`, `icon-lg` | 32 / 36 / 44 | 36 / 44 / 52 | |

Radius `radius.control` 6 px (round only for `Chip` and round icon buttons). Weight 500 on web,
600 on the phone until Inter ships there. 2 px focus ring with 2 px offset (B11); disabled through
muted tokens, not opacity (B15); `loading` and icon slots (B12); `nowrap` (B10); `IconButton`
requires a label (B13). Not variants but components: `IconButton`, `ToggleGroup`, `Chip`, `Tabs`,
`ListRow`, `BackLink`, `RoleChip`. Every button reads only semantic tokens, so a brand colour
reaches all of them. Old → new mapping: Phase 5a.

**D9. Organization theming builds on the existing colour code** (carries the
organization-identity plan's Phase 7: "Staff web colors, then mobile colors
(`createTheme(mode, brand)`)"). Admins pick primary and secondary and three logos (Q8). A new
`orgTheme(primary, secondary)` in `packages/shared/src/org/colors.ts` returns, per mode, only
the brandable keys (`primary`, `primaryHover`, `primaryForeground`, `primaryText`, `ring`,
`brandAccent`, `brandAccentForeground`) plus the list of values it adjusted. It stops writing
`--accent`, so hover and selected states stay neutral (B7), and keeps `primaryText` at 4.5:1 in
both modes (B8, Q17). Colours close to a status colour get a warning to confirm (Q18). Web turns
it into a server style tag on patient layouts (as today) and staff layouts; the phone feeds it to
`createTheme(mode, brand)` from the cached organization profile (offline-safe, no app release).
New columns `brand_staff_pages` (off by default, Q9) and `theme_version`. Colours and logos move
into an admin **Appearance** section with a live preview of real components in light and dark and
a reset (Q23). Status colours, fonts, sizes, contrast floors and tap sizes stay fixed. Printouts
get the logo and name only (Q19).

**D10. Order.** Value first through central changes and shared components; folder sweeps last.
Anything needing an app build (phone fonts) rides the next app build; everything else on the
phone is JS-only.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| A screen relied on the broken `space-*` / 18 px link rules | Before/after shots of ~15 screens; fix screens that get too loose in the same branch | 1 |
| Inter swap shifts layout | next/font fallback with size-adjust (already measured CLS 0) | 2 |
| Arabic text on web | Noto Sans Arabic in every stack via `unicode-range`; line height +2-4 for Arabic body roles, checked on `feat/languages` | 2 |
| Arabic caught by next/font's Arial fallback (Arial has Arabic glyphs) | Arabic face first in the stack, limited by `unicode-range` | 2 |
| Italic UI text (empty states, quotes) | No italic file; the browser slants Inter, as it did before | 2 |
| German long words in buttons and titles | `nowrap` on buttons, `hyphens: auto` with `lang`, check on `feat/languages` | 3, 5 |
| A role class beside a Tailwind size in one className | Tailwind sorts a role (four properties) before `text-sm` (two), so the size wins whatever the order; components merge with `cn()` so the caller's class replaces the role, and a `Button` (plain join, base `text-sm`) takes `text-xs`, not a role | 3 |
| Truncating parent and a balanced heading | Base rules use `text-wrap-style`, not the `text-wrap` shorthand, so an inherited `nowrap` stays | 3 |
| Status words on a 10% tint of their own colour (success boxes) | Status text tokens are checked on that tint too (4.5:1); no alpha on status text | 3 |
| A row of controls wider than a phone (320-430 px) | The row wraps; the page must never be wider than the screen (it widens the layout viewport and cuts the top bar) | 3 |
| A toggle drawn as a tinted button (auto-refresh, debug: blue / yellow `className`) | Pressed `secondary` with `aria-pressed` until a `ToggleGroup` is in `ui/` | 5c |
| A picture of a phone inside the app (Telegram example) drew inert `<button>`s | `aria-hidden` spans: nothing to press, nothing to announce | 5c |
| Big text on phones | Roles scale with Dynamic Type; fixed chrome capped at 1.35× and the chart header collapses on scroll (Q10) | 4 |
| Clinical text truncation | Never truncate allergy, drug, dose, diagnosis; names may truncate at default size only (Q11) | 4 |
| Text inside a fixed shape (avatar initials, count badges) at big text | `maxFontSizeMultiplier={1}` plus `adjustsFontSizeToFit`; the shape doesn't grow, so its text mustn't | 4 |
| A chart list too short to stay scrolled once the header closes | The header never closes then (it would bounce open again): the content must still be past 48 pt with the header closed | 4b |
| The header's own change moves the list (height change, offset clamped at the end) | Those scroll events only re-anchor, as does the first 350 ms after a change; overscroll counts as the end | 4b |
| The patient's allergy list cannot be read on the phone | The open header says so and the compact row shows "Allergies?": a missing marker never stands for a failed read | 4b |
| Android weights 500/600 | Static Inter instances per weight; no reliance on Roboto weights | 6 |
| A caller's `fontWeight` over a bundled face | `ui/Text` and `ui/Button` swap it for the file of that weight (`withBundledWeight`); iOS would otherwise pick the heaviest face, Android synthesise it | 6 |
| Italic text in a bundled face | No italic file: upright on iOS, slanted by Android; add an Inter Italic instance if italics must stay | 6 |
| Inter is wider than SF Pro | Line heights are fixed points, so heights stay; a title can wrap one line earlier at big text | 6 |
| Raw `<Text>` styles next to roles | They stay SF Pro / Roboto until the sweeps move them to roles, so a screen can mix faces | 6, 11 |
| A brand colour fails contrast | Warnings in the editor; shared code darkens/lightens and picks black/white text; buttons and links read the derived tokens | 9 |
| A brand colour close to a status colour (an org picks red) | Status colours stay fixed; the editor warns when primary is within a set distance of the error red | 9 |
| Dark mode with a brand colour | `orgTheme()` computes dark shades with the same floors; the web tag sets them on `.dark`, the phone picks its mode's set | 9 |
| Demo server | Demo keeps Firstline colours unless its seed sets an org colour; the Appearance section works there like any admin section (demo guards apply) | 9 |
| Printed output (prescriptions, anesthesia sheet, PDFs) | Firstline type in pt (min 7 pt), Inter; brand colour only where it already shows (logo), not on clinical tables | 10 |
| Emails | Inter-like system stack (`Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Arial`), sizes in px | 10 |
| A print frame (react-to-print) has none of the page's `<html>` classes, so `--font-sans` is undefined there and the PDF falls back to the system face | The printed element carries the font variable classes and `print-fonts`; printing waits for the frame to load Inter | 10 |
| A long anesthesia record drawn smaller to fit one sheet | Shrinks only as far as its smallest text (8 pt) stays at 7 pt; beyond that it runs on to a second page | 10 |
| Inter's tabular figures also widen the hyphen ("Surgeon - led") | `tabular-nums` only on columns of numbers (the grid), not on running text | 10 |
| Old docs screenshots after the font change | One shots pass in the docs phase (`apps/docs/CLAUDE.md` screenshot rules) | 8 |
| A teal brand colour (the demo's) is near Firstline's success colour, whose palette "green" is teal | Warning + confirm as for red; moving success to a real green is Phase 7's call | 5b, 7 |
| Pale brand colour: preview darkens it, patient pages show it as picked | Since Phase 9 patient pages use `orgTheme()` too, so both show the darkened shade | 5b, 9 |
| Org colours set but patient pages switched off | Staff pages use them (no switch, Q9); patient layouts write `orgThemeResetCss()` after the staff tag, putting Firstline's values back | 9 |
| A phone opens offline | The theme comes from the cached profile; a new `themeVersion` rebuilds it on the next profile read | 9 |
| The deployed demo has teal set | Its staff pages and phones turn teal once Phase 9 is deployed; clearing the demo's colours is a settings change for Kyle | 9 |
| A Button inside a form relies on the default submit type | New intents keep the native type, so the 5c rename changes nothing; dialog and row buttons get `type="button"` case by case | 5c |
| A role shown as a disabled role-coloured Button (user drawer) | `RoleChip`: not focusable, role colour kept for the chip only (Q12) | 5c |
| A test matches an icon button's exact markup (demo wizard info button: attribute order) | Keep a plain `Button` with `aria-label` there; `IconButton` renders its attributes in another order | 5c |
| A site phone mockup people can click (tabs, toggles) | `MobileFrame` hides mockups from screen readers and focus (`inert`) by default; clickable ones pass `decorative={false}` | 8 |
| Fumadocs changes its default Shiki themes | The docs comment rule matches github-light/dark's comment colour only; re-measure comment contrast after a Fumadocs upgrade | 8 |
| A docs component that should keep the full column (wide diagram, form) | Prose caps only `p`, lists, quotes and callouts; anything else, or `.not-prose`, keeps the column | 8 |
| Inter headings are wider than DM Serif was | Some site headings wrap one line more at 390 px (home "How patients get started"); headings are balanced, checked in the before/after shots | Q4 |
| Phone text while `nativeFontsBundled` is off | Roles and raw `<Text>` both draw SF Pro / Roboto (no mixed faces); the Inter files still ship in the build, so switching on is JS only | 6, Q33 |
| A disabled `ToggleGroup` option draws muted, so a disabled unit switch hid its unit | `UnitToggle` disables only the options not picked; the picked one stays drawn as picked | 11 |
| A raw button inside a `<form>` has type submit (profile timezone notice) | Every converted button sets `type="button"` unless it submits | 11 |

## Phases

Each phase is one branch off the then-current `main` (or off the previous phase while it waits),
small enough for one worker. Nothing merges to `main` without Kyle (Q16).

### Phase 0: tokens and generator, no visible change (built, waiting for Kyle)

- [x] `packages/shared/src/theme/semantic.ts`: `lightTheme`/`darkTheme` with the phone's current
      values; `legacyWeb` light/dark with web's current shadcn values; `SemanticTheme` type.
- [x] `packages/shared/src/theme/typography.ts`: scale pairs, `typeRoles` (D4), weights,
      `fontFamilyTokens` (stacks with Arabic fallback); `spacing.ts` radius names per D5 (values
      unchanged); `index.ts` exports.
- [x] `apps/mobile/src/utils/colors.ts` re-exports the shared light/dark values (plus phone-only
      keys); a jest test pins every key to its value before the change.
- [x] `packages/shared/scripts/generate-theme-css.ts` replaces `generate-css-palette.ts`: writes
      the palette and `:root`/`.dark` semantic variables for web (from `legacyWeb`, today's
      values), the site's palette file, and docs' `--color-fd-*` values (today's hand-copied
      values) into `apps/docs/app/theme.generated.css`; the type role variables are written but
      not used yet. Fix the turbo `generate:css` outputs (T13).
- [x] Tests: generated files are current; generated variables equal today's values (snapshot
      taken from `main`); the dark-theme contrast checks move onto `semantic.ts`.
- [x] Ratchet guard tests with today's counts (D7), in `packages/shared` (repo-wide scan).
- Done when: web, site and docs CSS variables computed in a browser are equal before and after
  on 6 pages; phone jest and type checks equal to the baseline; `bun test` in shared passes.

What was built (branch `typography/audit`):

- Tokens: `semantic.ts` (`lightTheme`/`darkTheme` = the phone's 51 colours per theme,
  `SemanticTheme`, `legacyWeb`, `legacyDocs`), `typography.ts` (`typeScale`,
  `tailwindTextScale`, `typeRoles`, `fontWeights`, `fontFamilyTokens`, `webFontStack`),
  `radii` in `spacing.ts`. `typographyScale` and `borderRadius` keep their names and values.
- Generator: `packages/shared/scripts/generate-theme-css.ts` (pure builder in
  `src/theme/themeCss.ts`) writes `apps/web/styles/generated-palette.css` (byte-equal),
  `apps/site/styles/generated-palette.css` (was a hand copy, already identical),
  `apps/web/styles/theme.generated.css` and `apps/docs/app/theme.generated.css`. turbo
  `generate:css` inputs and outputs point at the real files (T13).
- `globals.css` (web) and `global.css` (docs) import the generated files where the
  hand-written blocks were; `color-scheme: dark` moved into the generated `.dark`.
- Phone: `lightColors`/`darkColors` are the shared objects; `colors.pinned.test.ts` checks
  every key and value against a table written from `main`.
- Tests in `packages/shared/src/theme`: `semantic.test.ts` (contrast on the tokens; the web's
  `darkTheme.test.ts` keeps only its file checks), `typography.test.ts`, `themeCss.test.ts`,
  `designRatchets.test.ts` with `designRatchets.allow.json`.
- `packages/shared/scripts/compare-theme-css.mjs`: compiles web, site and docs CSS for a git
  ref and the working tree and compares every declaration per selector.

Proof (against `main` a8003ae6): compiled CSS, 0 removed or changed declarations (web 3487,
site 2328, docs 1765 compared, no cascade-order conflicts), web only adds the 42 unused
`--text-<role>` variables; site and docs output byte-identical. Computed in a browser
(Chromium, each app light and dark, 7 elements): 0 changed values (web 10,948, site 10,283,
docs 8,274). Phone types 0 errors and the same 2 failing jest suites as `main`; web types and
the web test failures equal to `main`; shared `bun test` green. Each guard was broken on
purpose (a token not regenerated, a phone colour, a new literal, the import removed) and failed.

Decided while building (say if you disagree):

- `typeScale` is keyed by size (`typeScale[14]`), not by name, so it can't collide with
  Tailwind's `text-base` (16) or the phone's `typographyScale.base` (14).
  `tailwindTextScale` holds Tailwind's names with today's web values.
- The text role variables sit in `:root`, not in `@theme`, until the web type phase: in
  `@theme` they would create `text-<role>` classes at once. No such class is used today.
- The site's own `:root`/`.dark` block (an old fork of web's, T3) is not generated yet; only
  its palette file is. Generating it from a `legacySite` set is invisible and can ride Phase 1
  or Phase 7.
- Ratchet ceilings are the branch's counts: the phone hex count is 268 (287 on `main`; the
  19 in `colors.ts` moved into `semantic.ts`).

### Phase 1: global CSS fixes on web and site (visible)

- [ ] Remove `* {margin:0;padding:0}` and `a {font-size:18px; color}` from `@layer utilities`
      (preflight already resets margins); same in `apps/site/styles/globals.css` (W3, W4, D7).
- [ ] Remove dead legacy CSS (Roboto/Arial blocks, unused classes) after a usage scan (W22, D20).
- [ ] Before/after shots of ~15 web screens and 3 site pages on a local stack; fix screens that
      become too loose.
- Done when: `space-y-*` gaps measure as written; no link renders 18 px unless asked.

### Phase 2: fonts (web, site, docs) (built, waiting for Kyle)

- [x] Fonts move into `packages/shared/assets/fonts` with `font-roles.json`; `sync-fonts.ts`
      copies role files to each app's `app/fonts`, deletes strays; hash test.
- [x] Web applies Inter (W1) with `cv05 cv08`; drops DM Serif, Aleo, Figtree (W2, W20); toasts
      and legal pages use the UI face. Mono role = Geist Mono.
- [x] Docs: Geist to Inter; DM Serif stays for h1. Site: drops Aleo and Figtree, h-tags on DM
      Serif or Inter per the docs spec. (Superseded by Q4: DM Serif removed, see below.)
- [x] Noto Sans Arabic subset with `unicode-range` in every stack.
- [x] Inter only (Q4): docs h1 and site headings on Inter, DM Serif Text removed
      (branch `typography/inter-only`).
- Done when: each page downloads only the faces it uses; I/l/1 differ at 12 px (specimen shot).

Inter only (Q4, branch `typography/inter-only`, off `typography/all` 2a3a2284):

- DM Serif Text is gone: its file and OFL text (shared and the site and docs copies), the
  `display` role in `font-roles.json`, the `--font-display` stack (`fontFamilyTokens.web` is
  `sans` and `mono` only, `FontRole` too), the next/font calls and their preloads.
- Docs h1 and the nav wordmark: Inter 600, 32/38 (28/34 under 640 px), -0.02em
  (`typeRoles.display.docs`). Site headings `text-3xl` and up: Inter 600, -0.02em, -0.025em
  from `text-5xl`; the 404 title is no longer bold. `typeScale` drops the docs-only 36 step.
- Guard in `fontSync.test.ts`: the roles are exactly Inter, Geist Mono and Noto Sans Arabic,
  the stacks are sans and mono, and no web, site or docs code or CSS names `font-display`,
  `font-serif`, DM Serif, Georgia or `serif` (it was broken on purpose with a `font-display`
  class and failed, naming the line).
- Proof (static builds served locally; sheets in the notes `shots/typo-inter/sheets/`,
  numbers in `shots/typo-inter/computed.md`): rendered face (CDP platform fonts) of every docs
  h1, the docs wordmark and every site h1/h2 of 28 px and up: DM Serif Text → Inter Variable.
  Font files per page: docs 3 → 2 (111,792 → 94,368 B), site home 3 → 2 (177,696 → 160,272 B),
  install 3 → 2 (111,792 → 94,368 B); preloads 2 → 1 (Inter) on docs and site, in the built
  HTML too.

What was built (branch `typography/fonts`, off `typography/audit`):

- `packages/shared/assets/fonts`: `inter.woff2` (rsms/inter 4.1 `InterVariable.ttf`, wght axis,
  opsz pinned at 14, Latin + Latin-1 + Latin Extended-A + punctuation, all layout features:
  71 KB, was 48 KB without `cv05 cv08 ss02 zero case`), `geist-mono.woff2` (the docs' file),
  `dm-serif-text.woff2` (regular only; the italic was never used), `noto-sans-arabic.woff2`
  (Arabic blocks, 89 KB), each with its OFL text; `font-roles.json`; README with the
  `pyftsubset` commands.
- `scripts/sync-fonts.ts` (`pnpm --filter @firstline/shared sync:fonts`, `--check`): copies
  role files and licences to `apps/{web,site,docs}/app/fonts`, deletes font files no role
  names. Phone: TODO for Phase 6.
- Generator: `src/theme/fontCss.ts` writes `fonts.generated.css` per app (`--font-sans`,
  `--font-mono`, site/docs `--font-display`, `--font-sans--font-feature-settings: "cv05",
  "cv08"`), keeping only the next/font variables the app sets.
- Each `app/fonts/index.ts` loads its roles with `fallback: []` (the shared stack owns the
  fallbacks); Inter keeps next/font's size-adjusted fallback. Preloaded: Inter everywhere,
  DM Serif on site and docs. Not preloaded: Geist Mono, Noto Sans Arabic.
- Web: Inter on `<html>` at last, mono = Geist Mono, toasts and legal pages without Aleo and
  Figtree, unused Icomoon face removed. Site: headings `text-3xl` and up on `font-display`
  (weight 400, no `tracking-tight`), the rest Inter. Docs: Geist → Inter.
- Guards: `fontSync.test.ts` (copies hash-equal, no strays, each `index.ts` matches its roles,
  global CSS imports the generated file, Inter keeps `cv05 cv08 tnum zero`); ratchet
  `web-font-aleo-figtree` 7 → 0.

Proof (local stack, before = `typography/audit`; sheets in the notes `shots/typo-p2/`):

- Font files fetched per page: web sign-in, legal, home, chart, admin 5 files / 140 KB (only
  Aleo, on legal headings, rendered anything) → 1 file / 71 KB (Inter, rendering all text);
  site home 5 → 3 (Inter, DM Serif, Noto Sans Arabic for the Arabic intake mockup); docs page
  4 → 3 (Inter, DM Serif, Geist Mono). Preloads 5 (web, site) and 4 (docs) → 1 (web) and 2
  (site, docs); the production builds of site and docs preload the same 2.
- Rendered faces (CDP platform fonts): web text SF Pro → Inter Variable; site/install h1 and
  h2 Aleo → DM Serif Text; docs body Geist → Inter; record numbers and codes system mono →
  Geist Mono; Arabic → Noto Sans Arabic with Inter digits. CLS 0 on every page before and after.
- Glyph specimen: before, I and l are the same stroke in SF Pro, the old Inter and Geist; after,
  I has serifs and l a tail at 12 and 14 px.

Decided while building (say if you disagree):

- The Arabic face comes first in every stack, limited by `unicode-range`. After Inter it would
  never show: next/font's size-adjusted `local("Arial")` fallback sits right behind Inter and
  Arial has Arabic glyphs (macOS and Windows). Latin text never reaches it, and space is
  outside the range, so line metrics still come from Inter.
- Inter's opsz axis is pinned at the text design (71 KB instead of 110 KB with both axes).
- No Inter italic file: italic UI text (empty states, quotes, docs emphasis) stays
  browser-slanted as before; a real italic would cost ~120 KB more, and next/font cannot
  preload one file of a family without the other.
- The site gets Geist Mono too (install commands), per Q3.

### Phase 3: type roles on web (built, not merged)

- [x] Generated `text-<role>` classes in use; `PageHeader`, `SectionHeader`, `ui/text.tsx`
      rewritten as `Text` with a `role` prop, `CardTitle`/`DialogTitle`/`SheetTitle`, `Label`,
      `Badge`, new `Value` (label + value + unit, tabular) and `Code`/`RecordId` (W8, W7).
- [x] Minimum sizes: the 52 arbitrary sizes and 10 px chips (W5, W19); Patient ID chip shows the
      record number (W6); header overlap (W11); headings levels (W9-W10); amber/green text to
      status text roles (W14). Partly: see "Not done" below.
- Done when: ratchets for arbitrary sizes and `CardTitle` overrides at 0; page titles one style.
  Arbitrary sizes are at 0; `CardTitle` overrides at 53 (the rest is Phase 11's sweep).

What was built (branch `typography/web-type`, off `typography/all`):

- Generator: `src/theme/typeRolesCss.ts` (own section of `theme.generated.css`) writes the web
  roles into `@theme` as `--text-<role>` with `--line-height`, `--letter-spacing` and
  `--font-weight`, so `text-display`, `text-page-title`, `text-section-title`,
  `text-card-title`, `text-body`, `text-body-strong`, `text-reading`, `text-label`,
  `text-caption`, `text-overline`, `text-value`, `text-code` exist. Base-layer rules carry the
  rest: uppercase (overline), tabular figures (value, code), Geist Mono + `zero` (code),
  `text-wrap-style: balance` on h1-h4 and heading roles, `pretty` on paragraphs. The `button`
  role stays a plain variable (5d). No role name is a Tailwind size or a colour token (test).
- `legacyWeb` gains `warning-text` / `success-text` (amber/green 700 light, 400 dark, 4.6:1 or
  more on page, card, muted) with `text-warning-text` / `text-success-text`.
- `cn()` (`lib/utils`) knows the roles are font sizes (tailwind-merge would read them as
  colours and drop them next to a colour class).
- Components: `ui/text.tsx` (`Text` with `role`/`as`/`tone`/`tabular`, `ariaRole` for the ARIA
  role; `Heading` with level and role apart), `ui/page-header.tsx` (`PageHeader` = the only
  h1, `SectionHeader`), `ui/value.tsx`, `ui/code.tsx` (`Code`, `RecordId`, `shortId`).
- Defaults: `CardTitle` 24/24 600 tight -> 16/22 600; `DialogTitle` 18/18 600 tight, `SheetTitle`
  and `DrawerTitle` 18/28 -> 20/26 600; `Label` 14/14 -> 14/20 500; `Badge`, `CardDescription`
  unchanged in size (now on caption/body); `FormDescription`/`FormMessage` 12.8 -> 12.
- Screens (named, small): page titles on dashboard, admin, the open admin section, messages,
  notifications, my profile; Missions' duplicate title removed; Home greeting on `display` and
  clear of the fixed header, my profile clear of it below `sm` (W11); admin group spacing
  (`first:mt-0` on the group wrapper); the 52 arbitrary sizes in 26 files to roles; phone patient
  cards 10 -> 12 px without `opacity-75`; dashboard ID chip `2744b5b2…` in the code role (the
  list has no record number: `mrn` is chart-only); tabular figures in latest vitals, visit
  rows, ranges, visit dates, doses; chart header record number via `RecordId`; amber 500/600
  status words to `text-warning-text`.
- Ratchets: `web-arbitrary-text-size` 52 -> 0; new `web-cardtitle-size-override` 65 -> 53.

Proof (local stack, before = `origin/typography/all`; sheets in the notes `shots/typo-p3/sheets/`):
page titles measured on 8 views go from 7 styles (22/33 700 span, 30/36 700, 20/28 600 h2,
24/24 600 h3, 24/32 700, 24/32 500 div) to one: h1 24/30 600 -0.015em; Home 36/40 -> 32/38.
Compiled CSS against the base: 0 changed declarations, 0 order conflicts; removed only the 9
arbitrary-size utilities, `.leading-4`, `.max-w-[80px]`, `sm:text-xs` and the 39 `:root`
role variables (now theme variables); added the role utilities, their base rules, the two
status colours, `.max-w-prose`, `.tracking-normal`, `.overline` (a Tailwind utility picked up
from the word in source; no element uses it). Site and docs CSS identical. Web types: the one
known error. Web tests 4092 pass, 0 fail (base 4076); shared `bun test` 1177 pass (base 1154).

Decided while building (say if you disagree):

- `CardTitle` follows the plan to 16 px, so the 53 admin and settings cards that used the 24 px
  default get smaller; their section title above (now the page h1, 24 px) is again the larger.
- The open admin section's title is the page h1 (the dashboard h1 isn't shown then).
- Patient ID: start of the id plus "…", not the record number, because list queries carry no
  `mrn` on purpose (`lib/patient/listFields.test.ts`). Adding `mrn` to the list is Kyle's call.
- Count badges, initials in 20-24 px circles, caps tags use `overline` (11 px, allowed for
  badges); every other chip `caption` (12 px).
- Status words get new colours; the 41 existing `text-success`/`text-warning` uses render no
  colour today (no such token) and were left alone: lighting them up changes 11 files.

Not done: CardTitle overrides to 0 (53 left, Phase 11); the 390 px overflow on the patient
dashboard header row (W11 second half, a layout fix); dashboard timestamps tabular; the other
light palette text colours (W14) outside the named screens; the stray ";" under the Messages card
(was there before).

Follow-ups (built, not merged, branch `typography/web-type-fixes`, off `typography/all`):

- [x] Phone patient cards: below `sm` the status, priority and hospital chips get their own row
      under the name (lined up with it); the name wraps instead of truncating at every width
      (Phase 3's 12 px chips had cut "Patient Yasin" to "Patient Y…" at 390).
- [x] The 41 `text-success` / `text-warning` uses in 11 files (and 19 `bg-`/`border-` tints)
      had no token; `globals.css` maps `--color-success` / `--color-warning` onto `success-text` /
      `warning-text`, and the Appearance preview re-declares them. Light `success-text` /
      `warning-text` lowered 3 and 4 points in lightness so they also reach 4.5:1 on their own 10%
      tint (4.0:1 before); the seven `text-success/80` lines lose the alpha.
- [x] Patient dashboard header at phone width: the filter row wraps (scope toggle, then tools and
      "+"), so the page is no longer 415 px wide at 320-390 and the avatar and "+" show; "+"
      buttons named "Create patient".
- [x] Dashboard timestamps (Created At, follow-up date) in tabular figures.

Proof (local stack, before = `origin/typography/all` bd86c2bf; sheets in the notes
`shots/typo-p3fix/sheets/`): names truncated at 320/360/390 before (short and long), none after
at 320, 360, 390, 430, 640 (long name 2-3 lines); document width 415 -> equal to the screen at
320-390; status colours measured on the exact classes: light 4.94:1 or more for text (was plain
foreground), dark 9.7:1 or more, icons and borders 4.7:1 or more. Web types: the one known
error. Web tests 4098 pass, 0 fail (base 4097); shared `bun test` 1208 pass (base 1192);
ratchet counts unchanged.

### Phase 4: type roles on the phone (JS only) (built, waiting for Kyle)

- [x] `apps/mobile/src/theme/typography.ts` `typeStyles` (PocketDev shape) with the system font
      for now; `ui/Text` and `ui/Heading`. Not done: `ui/Button` label sizes per size (M6), left
      for Phase 5d, which redraws the phone Button anyway (`typeStyles.buttonSm/Md/Lg` exist).
- [x] Tertiary text: readable text moves to `textSecondary`, placeholders to a 4.5:1 grey (M2);
      Rx card hierarchy (M3); truncation policy (M4); chrome cap (M1); mono (M11, as
      `typeStyles.code` / `SYSTEM_MONO_FAMILY`); tabular figures in vitals, doses, counters
      (M12); mid-word breaks and avatar initials (M9, M10). Not done: the chart header
      collapsing on scroll (see below).
- [ ] PocketDev's migration rules as ratchets (no literal fontSize/fontWeight/lineHeight in
      `StyleSheet` outside the exceptions list). The count ratchets went down; a guard that
      forbids literals outside `ui/Text` waits until the folder sweeps (Phase 11) bring the
      counts near zero.

What was built (branch `typography/phone-type`):

- `theme/typography.ts`: `typeStyles` from the shared `typeRoles` (native column), whole-point
  line heights, tracking converted from em, `includeFontPadding: false` (Android only),
  `fontForWeight()` as the one place Phase 6 swaps to bundled files per weight,
  `SYSTEM_MONO_FAMILY` from the new shared `fontFamilyTokens.nativeSystem.mono`.
  `ui/Text` (`role`, `color` role, `tabular`; RN's ARIA `role` prop is replaced, use
  `accessibilityRole`), `ui/Heading` (levels 1-3, header role, text-scale cap from
  `wordFitFontScale` so the longest word stays on one line).
- Shared `semantic.ts`: new `placeholder` colour (#6b6b6b light, #8f8f8f dark); the pinned phone
  colour table and the shared contrast test carry it. 65 text sites moved from `textTertiary`
  to `textSecondary`, 43 placeholders to `placeholder`; icons and disabled states kept tertiary.
- Rx card and Rx detail sheet share `RxDetailField`: caption labels, body values, drug and dose in
  `bodyStrong` (dose tabular), label column 84 pt growing with the text, stacked from
  `STACK_FONT_SCALE`.
- `nameLines(fontScale)` (one line at default size only) for names in the patient card and chat
  card; no line limit on allergies, chief complaint and order details.
- `CHROME_MAX_FONT_SCALE` 2 -> 1.35; the demo banner, patient-list counters, the anesthesia row
  (`ui/Button` gained `maxFontSizeMultiplier`), the chat thread header and every `BottomSheet`
  title use it.
- Mono: 23 sites, 5 spellings -> `SYSTEM_MONO_FAMILY`. Tabular figures: Visits values (`value`
  role), patient-list counters, sync counts, note dates. Page titles (Home, Messages,
  Notifications, Profile) and the Meds/Notes tab titles through `ui/Heading`; Profile initials
  capped inside their circle.

Proof (iOS simulator, iPhone 18 Pro, demo as clinician with admin rights; sheets in the lead's
notes, `shots/typo-p4/`): at the largest text size the chart's content starts at 411 pt instead
of 687 pt (of 874; Accessibility Large 613 -> 411); "Welco / me", "Pro / file",
"Medicatio / ns", "Diagn / osis" and "Setti…" gone. Contrast measured on the shots: Rx meta
2.73 -> 5.50 (light), 4.04 -> 7.60 (dark); search placeholder 2.70 -> 5.06 (light),
3.67 -> 5.38 (dark). Ratchets: literal fontSize 418 -> 387, fontWeight 269 -> 256, lineHeight
116 -> 114, fontFamily 33 -> 0. Phone types 0 errors; jest the same 2 failing suites as the
base (App, SharedComponents), 35 new tests; shared `bun test` green; lint errors in the changed
files equal to the base (19, all old).

Decided while building (say if you disagree):

- Drug name and dose use `bodyStrong` (14/600), not `value` (16/600): a 16 pt dose under a
  14 pt drug name read as the more important line.
- Chief complaint counts as a diagnosis for Q11: never cut off.
- The chart header does not collapse on scroll: tab content scrolls in five separate views
  (Info, Notes, Meds, Media, Messages), so it needs a shared scroll container first. With the
  1.35 cap the chart keeps about half the screen for content at every size. (Phase 4b builds it
  without a shared scroll container: each tab list reports its scrolling to the chart.)
- The message composer stays uncapped (the person typing needs the size); the thread header is
  capped.
- Tab titles in the chart are section titles (20 pt), not page titles: the patient's name in
  the header is the page title.

- Done when: simulator shots at default, Accessibility Large and the largest size show the chart
  with room for content; ratchets lower.

### Phase 4b: phone chart header collapses on scroll (Q25) (built, not merged)

- [x] Scrolling the chart down shrinks the header to one compact row (name, age/sex, allergy
      marker); scrolling up or reaching the top restores it. Allergies stay visible when
      collapsed. Reduce Motion switches the animation off; VoiceOver reads the same content.

What was built (branch `typography/chart-collapse`):

- The open header gains age/sex beside the record number and an allergy line under the name:
  every active allergy with its severity, never cut off (Q11); "No known allergies" /
  "Allergies not recorded" in the quiet grey; "couldn't read the list on this phone" when the
  list failed. Allergy words use the existing `errorText` role (4.5:1 in both themes).
- Scrolled down, everything above the tabs (header, anesthesia row, banners, care team) becomes
  one row: back, name (one line), age/sex ("34 y · M"), an allergy marker ("1 allergy", or
  "Allergies?" when the list could not be read) and the demo mark. Tapping the name or the
  marker opens the header again. The chart tabs stay.
- Rules (`utils/chartHeaderCollapse.ts`): closes once the content is 48 pt down with a 24 pt
  downward run, opens after a 48 pt upward run, at the top, on a tab or view change; never
  closes when the content would then fit (it would bounce open again). While a finger is on
  the content the change waits for the lift, so the content never moves under the finger.
- `chart-header/`: `CollapsingChartHeader` (both forms drawn, frame height moved between their
  measured heights on the UI thread with Reanimated, 220 ms, cross-fade; Reduce Motion
  switches at once), `chartScroll.tsx` (`useChartScrollHandlers()` spread into each tab's main
  list: Info, Notes, Meds, both Media grids, Messages, link code, Video, dashboard; nothing
  outside a chart or inside sheets). The state sits in a small store, so a change re-renders
  only the header, not the chart.
- VoiceOver: the hidden form is hidden from screen readers; the compact row reads "M.Q., 34
  years, Male" (header) and "Allergies: Penicillin" (button), or the allergy answer in the
  header label when there is no marker.

Proof (iOS simulators, demo as clinician with admin rights, patient M.Q. with one allergy;
sheets in the notes, `shots/typo-p4b/sheets/`). Content height = chart tab row to the chart's
bottom bar, demo banner shown:

| Phone, text size | Before (fixed header) | After, open | After, collapsed |
| --- | --- | --- | --- |
| iPhone 18 Pro (874 pt), default | 449 pt (51 %) | 421 pt (48 %) | 594 pt (68 %) |
| iPhone 18 Pro, AX Large | 397 pt (45 %) | 360 pt (41 %) | 551 pt (63 %) |
| iPhone 18 Pro, largest | 397 pt (45 %) | 360 pt (41 %) | 551 pt (63 %) |
| iPhone SE (667 pt), default | 306 pt (46 %) | 278 pt (42 %) | 450 pt (67 %) |
| iPhone SE, AX Large / largest | 254 pt (38 %) | 215 pt (32 %) | 407 pt (61 %) |
| iPhone 17 Pro Max (956 pt), default | 531 pt (56 %) | 503 pt (53 %) | 676 pt (71 %) |
| iPhone 17 Pro Max, AX Large / largest | 501 pt (52 %) | 463 pt (48 %) | 654 pt (68 %) |

AX Large and the largest size measure the same because chrome is capped at 1.35x. The open
header is 28-39 pt taller than before (the allergy line); collapsed gives 173-191 pt back.
Allergy words: the plain error red measured 3.1:1 (marker) and 4.2:1 (line) on the light shots,
so they moved to `errorText` (tokens 6.5:1 light, 7.2:1 dark; shots 5.7-6.7:1, the light
marker 4.0:1 under the app's teal sync-status tint over the top of the screen).
Frame strips (`strip-motion.png`, `strip-rm.png`, recordings in `rec/`): the switch starts
within one frame (50 ms) of the finger lifting and takes 3 frames; with Reduce Motion it is one
frame. Mobile types 0 errors (every commit equal to the base); jest 2379 pass, the same 3
failures in the same 2 suites as the base (App, SharedComponents), 49 new tests; shared
`bun test` 1320 pass; ratchet counts unchanged; lint in the changed files equal to the base.

Decided while building (say if you disagree):

- The header stays in the layout and the list below grows when it closes (instead of an
  overlay over each list): no tab had to move its own title, sub-tabs or empty states into
  its list. The price: once the finger lifts, the content glides up by the freed height with
  the header (in the direction it was already moving).
- The banners (24-hour look, transcription, lead conflict, anesthesia row, care team) collapse
  with the header and come back when it opens.
- Messages (newest at the bottom): reading back collapses the header; returning to the newest
  message opens it.

Not done: Android not run; a long name was not seen on a device (one line, unit test only);
the SE "before" shot at the largest size (the patient card does not fit the list there).

### Phase 5a: web Button set, old names kept as aliases (built, not merged)

- [x] `packages/shared/src/theme/buttons.ts` (D8) and generated button variables.
- [x] `apps/web/components/ui/button.tsx`: D8 intents and sizes; old names stay as aliases that
      draw exactly what they draw today; `IconButton` (label required), `loading` and icon slots.
- [x] Contrast test for every intent in both themes.
- [x] Ratchet for the old variant and size names (counts only go down).

| Old | Uses | New | Visible change when the alias goes |
| --- | --- | --- | --- |
| default | 165 | `primary` | no |
| orange | 10 | `primary` | no |
| outline | 327 | `outline` | yes: darker edge (`borderStrong`) |
| ghost / destructive / secondary | 140 / 30 / 10 | same | no |
| link | 7 | `link` | no until `primaryText` differs |
| ghost/outline + `text-destructive` | ~20 | `destructive-quiet` | no |
| submit | 15 | `primary` or `outline` + icon | yes: one icon, border |
| orangeOutline, darkBlueOutline | 17 | `outline` | yes: 1 px neutral edge |
| lightOrangeOutline | 0 | removed | no |
| role Background/Outline | 3 | `RoleChip` | small |
| `selected ? default : outline` | 18 | `ToggleGroup` | small |
| size default / icon / sm / lg | 335 / 72 / 344 / 1 | md / icon / sm / lg | sm label 12 → 13; lg 40 → 44 |

What was built (branch `typography/buttons`):

- `packages/shared/src/theme/buttons.ts`: `buttonIntents` + `buttonIntentSpecs` (colour roles
  and the web variables that paint them), `buttonSizes` + `buttonSizeSpecs` (web and phone
  heights, label sizes, icons, hitSlop, Android heights), `radius.control` 6,
  `buttonFocusRing`, `buttonLabelWeight`, `touchTarget`; exported from the theme index.
- Generator: `src/theme/buttonsCss.ts` appends a `--button-*` section (components layer) to
  `apps/web/styles/theme.generated.css`; `legacyWeb` gains `--border-strong` (neutral 500).
- `button.tsx`: `intent` prop with the new sizes, `shape` (round icon buttons), `loading`,
  `leftIcon`/`rightIcon`, `asChild` that works with an icon; `IconButton` with a required
  `label`. Without `intent`, `variant`/`size` run the old code path unchanged (JSDoc
  `@deprecated` per name with its new name). The old `ui/iconButton` is marked deprecated.
- Tests: `apps/web/components/ui/button.test.ts` (old names against a fixture rendered from
  the base branch; new intents, loading, icons, asChild, IconButton),
  `packages/shared/src/theme/buttons.test.ts` (sizes, touch targets, contrast),
  `buttonRatchets.test.ts` + `buttonRatchets.allow.json` (old names per name).

Proof (against `origin/typography/audit` 557114d7):

- Old names: 180 `buttonVariants` class strings and 184 rendered markups (every old variant x
  size, with a className, disabled + `type="submit"`, `asChild`) equal the base branch's,
  byte for byte. Changing one old class string turns 20 of them red.
- Compiled CSS (`compare-theme-css.mjs`): web 3529 declarations compared, 0 removed, 0
  changed, 0 order conflicts; added: 35 utility rules used only by the new intents, the
  `--button-*` block and `--border-strong` (light, dark). Site and docs identical.
- Screenshots (local stack, 1440, light and dark): patient dashboard, chart, admin
  Organization Profile, Export dialog. Before vs after: 0 changed pixels on all 8; two base
  runs also 0 (noise). New intents drawn with the branch CSS: heights 32/36/44, labels
  13/18, 14/20, 16/22 px, radius 6, nowrap, ring visible on the primary fill.
- Contrast (from the tokens): outline edge 4.54/4.74/4.35 on page/card/muted light,
  4.18/4.18/3.19 dark; destructive-quiet 4.63 light, 7.03 dark; disabled labels 5.27 on muted
  light, 6.00 dark; every filled intent's label 4.6 or more.
- Web types: the 1 known error (`migrate-license-keys`), as before. Web tests 4077 pass,
  0 fail (base 3657 pass, 0 fail; +420 new). Shared `bun test` 1130 pass (base 1052; +78).
- Old-name counts today: outline 355, ghost 143, no variant 142, default 49, destructive 35,
  submit 15, orangeOutline 14, orange 10, secondary 10, link 7, darkBlueOutline 3, role names 8,
  expressions 6; sizes sm 354, no size 339, icon 72, lg 1. No old Button passes `loading`,
  `leftIcon`, `rightIcon` or `shape`.

Decided while building (say if you disagree):

- New names go in a new `intent` prop, not `variant`: five names (`outline`, `ghost`,
  `secondary`, `destructive`, `link`) and three sizes (`sm`, `lg`, `icon`) exist in both sets
  with different looks, so one prop can't hold both. 5c renames `variant=` to `intent=` and
  removes `variant`.
- Outline and ghost inherit the label colour (as the old ones do), so moving a call site
  changes only what the mapping table says.
- `destructive-quiet` underlines on hover instead of a grey fill: red 600 on the accent grey is
  4.4:1, and `styles/darkTheme.test.ts` forbids see-through reds in `button.tsx`.
- The new intents keep the button's native type (submit inside a form), like the old one, so
  5c's rename changes no behaviour. `asChild` on the old path still throws as it did.
- `loading`, icons and `shape` work only with `intent`; on an old Button a dev warning, and a
  ratchet at 0.
- `typeRoles.button.native.sizes` (14/16/17, D4) differs from D8's phone labels (13/15/17);
  `buttons.ts` follows D8. Settle it in 5d.

### Phase 5b: Appearance preview (first visible piece of the hub) (built, not merged)

- [x] Admin › Organization › **Appearance** with the colour and logo fields moved from
      Organization Profile, and a preview of the real Button set, a filter row, a chart header,
      a link and a focused input with `orgTheme()` applied, light and dark side by side. Nothing
      outside the preview changes yet.

What was built (branch `typography/appearance`):

- `packages/shared/src/org/colors.ts`: `orgTheme(primary, secondary)` → per mode `primary`,
  `primaryHover`, `primaryForeground`, `primaryText`, `ring`, `brandAccent`,
  `brandAccentForeground` (keys of an unpicked colour are left out), `adjusted` (`key`, `mode`,
  `from`, `to`, `ratio`, `fromRatio`, `floor`) and `warnings`. Floors on every surface of the
  mode (web page and card, phone dark card): fills, ring, brandAccent 3:1; primaryText 4.5:1;
  labels black or white; hover moves away from its label. Nothing written to `accent` (B7).
  Status check: CIEDE2000 under 10 to the error reds and success greens of the shared tokens plus
  a common green (#16a34a / #4ade80), for the pick and for what each mode draws from it.
  `orgThemeCssVariables()` gives the web triplets. `brandVariables()`/`brandCss()` unchanged.
- Web: `sections/organization/Appearance{View,ViewModel,Preview}.tsx`, `previewScope.ts`
  (registered after Organization Profile; same `org-profile` / `org-logo` routes and demo rules).
  Each preview panel sets its mode's full Firstline colours, the brand keys and the
  `--color-*` Tailwind variables on itself, so nothing outside it changes. The intake-form mock
  stays beside the "patient pages" switch, drawn with `brandVariables()` as patient pages are.
  Organization Profile keeps details, "Powered by Firstline", Phones, Mission files and
  Two-factor resets, plus an "Open Appearance" link.
- `button.tsx`: `intent="link"` reads `--color-primary-text`, falling back to `--color-primary`
  (no page sets it yet), per D8's `primaryText`.
- Docs: `admin/organization.mdx` gets an Appearance section (shot placeholder `org-03-appearance`),
  admin index row, history line.

Proof (local stack, against `origin/typography/all` 16127405):

- Preview panels are self-contained: each panel captured in the light app and in the dark app,
  three colour sets: 0 changed pixels in 5 of 6 pairs, 3 pixels (max 1/255) in one, corners
  excluded.
- Org colours #0f766e/#b45309 saved with patient pages on: patient dashboard, chart and
  `/new-patient`, light and dark, base vs branch: 0 changed pixels on all 6 (one earlier base run
  of the chart showed 45 px on one icon; a second base run matched the branch exactly).
- Save → reload keeps both colours and the switch; a near-red and a teal ask to confirm.
- Web types: the 1 known error. Web tests 4081 pass, 0 fail (base 4076). Shared 1169 pass
  (base 1154). Compiled CSS: 0 changed or removed declarations, 7 added utilities used only by the
  new section. code-refs 2014 OK; docs build OK.

Decided while building (say if you disagree):

- Firstline's "green" palette is teal (#00696C), so teal brands (the demo's #0f766e, Firstline's
  own #359d98) get the success warning. Kept, since that is what staff would see; Phase 7 can move
  success to a real green.
- Patient pages keep `brandVariables()`, so for a pale colour the preview (darkened by
  `orgTheme`) and the patient pages (as picked) differ. The page shows both previews and says so.
- The confirm appears only when the warnings differ from the saved colours' warnings.
- "Powered by Firstline" stays in Organization Profile (the brief moved only colours, logo and
  the patient-page colour switch).

### Phase 5c: web button sweep (visible)

- [x] Admin dashboard folders (43 files, none on the `feat/languages` list): built on
      `typography/buttons-admin`, one commit per folder group, ratchets lowered in each.

What was built on `typography/buttons-admin` (off `typography/all` 49e889fe):

- Every `Button` in the admin files passes `intent` (old names 185 → 0, `buttonVariants`
  without intent 3 → 0). Visual `className` overrides on buttons 11 → 0; hand-coloured button
  states 3 → 0 (auto-refresh and debug toggles were blue / yellow tints: now a pressed
  `secondary` with `aria-pressed`). Send Notification was the `submit` variant with a red border
  override: now `primary`.
- Icon-only buttons without a spoken name 21 → 0: `IconButton` with an English label (search,
  refresh, remove link / image, view message, test, delete, close search); table spinners move
  to the `loading` prop, so a busy button keeps its name.
- Raw `<button>` 16 → 5. Converted: back link, checklist link, settings filter pills (round
  `sm` Buttons, still `role="tab"`), close search, view message. The Telegram mockup's five inert
  icons are `aria-hidden` spans. Kept raw, not buttons in the set's sense: two in-table name
  links that filter (chart access record), the auto-send count tiles, the logo colour
  swatches (Appearance) and the server setup disclosure rows.
- Role colours: the account type switcher shows the current role as a `secondary` row with the
  role colour on its icon only (Q12), instead of a role-coloured button.
- `text-primary` on bold labels 3 → 1: tooltip field names → `text-foreground`; the
  patient-page preview keeps the org name in `text-primary` on purpose (it previews patient
  pages). Links keep `text-primary`. The send success line is `text-success`.
- Header rows with a title and buttons wrap at phone width (the set's labels don't wrap);
  PowerSync processed queue and push devices were already wider than a 390 px screen.
- `md` buttons stay 36 px under a coarse pointer (D8 lifts only `sm`); the same question the
  other-folders branch raised.

- [ ] Codemod old names to new, remove the aliases; visual `className` overrides removed
      (B3); raw `<button>`s to `Button`, `IconButton`, `ToggleGroup`, `Chip`, `Tabs`; chart
      header and Export dialog onto the set (B1); spoken names (B13). Folder by folder if
      churn requires (F1).
- [x] Other folders (106 files outside admin, not touched by `feat/languages`): built on
      `typography/buttons-rest`, one commit per folder, ratchets lowered in each.
- [ ] Chart header and Export dialog (B1), aliases removed: their files are on the
      `feat/languages` list, so they wait for it.

What was built on `typography/buttons-rest` (off `typography/all` 49e889fe):

- New `ui/RoleChip` (a role on its role colour, Q12) and `ui/ToggleGroup` (pick one, radio
  group with arrow keys, drawn with the Button set). The admin branch can use both after merge.
- Call sites in auth, OIDC sign-in, calls, create patient, demo, forms, messages, nav,
  patient chart (media, Telegram, video call), patient dashboard, user profile and `ui/`:
  `variant` → `intent`, icon-only buttons → `IconButton` with a name, visual overrides gone,
  hand-coloured buttons (green, red, blue, slate) on intents, bold `text-primary` labels →
  `text-foreground`. `ConfirmModal` takes `confirmIntent`, `CopyButton` takes `intent` (old
  names still accepted). The unnamed `ui/iconButton` is deleted.
- Counts in those files (before → after): old names 294 → 3 (2 inside `button.tsx`'s legacy
  block, 1 `getRoleButtonVariant`), visual overrides 105 → 5, raw buttons 58 → 15 (list
  rows, chip ×, disclosure rows, avatar: not buttons in the set's sense), icon buttons
  without a name 60 → 0, `text-primary` headings 10 → 0 (one tinted chip kept), colour
  classes on buttons 16 → 0. Ratchets: `web-raw-button` 208 → 165, old-name ceilings down.
- Raised by the shots: `md` stays 36 px under a coarse pointer (D8 lifts only `sm`), so
  phone-width web still has 36 px buttons; see Kyle's question in the branch report.

### Phase 5d: phone Button set (built, not merged)

- [x] `ui/Button` gets the same intents and sizes (B4), `BUTTON_FILLS` read theme roles (B5);
      hand-drawn buttons move onto it (chart, Rx/orders, settings, sign-in here; the rest
      folder by folder in Phase 11).
- Done when (5a-5d): raw-button and override ratchets at their targets; a button contact sheet
  per theme and app looks the same.

What was built (branch `typography/phone-buttons`):

- `ui/Button` (Pressable): intents primary, secondary, outline, ghost, destructive,
  destructive-quiet, link; sizes sm 36 (hitSlop to 44 pt / 48 dp), md 44 (48 on Android), lg 52,
  icon-sm / icon / icon-lg squares. Labels `typeStyles.buttonSm/Md/Lg` 13/15/17, weight 600;
  radius 6; label sizes are a min height (big text grows the button). `leftIcon`, `rightIcon`,
  `icon`, `loading` (spinner beside the label, busy, presses ignored), `surface="dark"` for the
  fixed dark sign-in ground. Icon sizes need `accessibilityLabel` (type). Disabled draws muted
  roles, not opacity. Android: ripple, 48 dp md.
- Colours: `buttonIntentSpecs[intent].phone` names the theme keys; `utils/buttonColors.ts` only
  looks them up. New roles in both phone themes: `primaryForeground`, `primaryText`,
  `destructive`, `destructiveForeground`, `errorText` (contrast tests, pinned). Phone secondary
  is the quiet `surfaceTertiary` fill: the theme's `secondary` is a strong blue.
- Old names: `default` stays an alias of primary (ratchet 9); `teal` → primary, `tealOutline` →
  outline; the twelve unused colour variants, `submit` and `BUTTON_FILLS` are gone.
- `typeRoles.button.native` is 13/15/17 (D8), the same as the spec (test).
- 46 hand-drawn touchables moved, plus the Rx share icon (chart header, retry, Emergency manual, Edit, lists, visits,
  vitals, care team, send, notes, video; Meds Add, Rx sheet send/share/cancel, Cancel Rx
  confirm, admin order export; quiet hours, Logout; server screen back; admin confirm dialog).
  BigButton is `size="lg"` (56 pt kept for theatre; compact md at 48).
- Ratchets: `phoneButtonRatchets` (hand-drawn buttons 212, from 253; `variant="default"` 9);
  design ratchets lowered (fontSize 368, fontWeight 237, hex 256).

Proof (iPhone 18 Pro simulator, release build, before = `typography/all` bd86c2bf):

- Contact sheet of every intent x size, light and dark, default and AX Large: every visible
  label 4.72:1 or more on its fill (primary 4.72, destructive 4.85, secondary 16.0 / 14.5,
  outline and ghost 17.9+); disabled labels 4.9-7.9:1.
- sm hitSlop on the device: a tap 3 pt below or beside the 36 pt button presses it, 7 pt away
  does not.
- Demo sign-in Continue: cream on teal 3.13:1 before, 4.72:1 after. Cancel Rx confirm: its two
  buttons were not buttons to VoiceOver before; now `Keep it` / `Cancel Rx`, 44 pt, 17.9 / 4.85:1.
- Mobile types 0 errors (base 0); jest 2323 pass, the same 3 known failures in App and
  SharedComponents (base 2290); shared 1240 pass (base 1192).

Decided while building (say if you disagree):

- Primary is the theme primary (navy 600 light, cream dark), so "Start a case" goes from
  #2A3867 (10.4:1) to navy 600 (4.7:1) in light and to a cream fill in dark (B5).
- `loading` keeps the label and puts the spinner beside it, so the width stays.
- The Rx card's share icon is a named Button but still inside the card's toggle row, which
  VoiceOver reads as one element; splitting the row is left for the chart sweep.

### Phase 6: phone fonts (native, next app build) (built, not merged)

- [x] `sync-fonts.ts` adds the static Inter and Geist Mono instances to iOS (Resources group,
      `UIAppFonts`) and Android (`assets/fonts`); `typeStyles` switch families by weight.
- [x] Android shots: on a real Pixel 9a (Android 16), release APK, see "Android check" below.
- Done when: simulator and emulator shots show Inter on both; app size growth recorded.

What was built (branch `typography/phone-fonts`, off `typography/all` bf4947c9):

- `packages/shared/assets/fonts/native/`: `Inter-Regular/-Medium/-SemiBold/-Bold.ttf`,
  `GeistMono-Regular/-SemiBold.ttf` (file name = PostScript name), OFL texts. Made by
  `scripts/make-native-fonts.py` from rsms/inter 4.1 `InterVariable.ttf` (opsz 14) and
  google/fonts `GeistMono[wght].ttf`: instanced per weight, Inter's `cv05`/`cv08` baked into
  the cmap (RN can't turn on character variants: iOS `fontVariant` has only numeric and
  stylistic-set values), names rewritten, subset to the web Latin ranges with every layout
  feature kept (`tnum` still works through `fontVariant`). Byte-for-byte reproducible.
- `font-roles.json`: `native` files per weight on sans and mono, a `phone` block (folders,
  Xcode project/group/target, plists). `scripts/nativeFontSync.ts` + `sync-fonts.ts`: copies
  by hash to `ios/FajrEMR/Fonts` and `android/app/src/main/assets/fonts`, deletes strays there,
  keeps the Xcode `Fonts` group and the target's Resources phase in step (found by name; IDs
  derived from the file name; inserted in ID order, so `pod install` left the project as is),
  sets `UIAppFonts` in both Info plists, writes `src/theme/fonts.generated.ts` (PostScript names
  read from the files) which `fontFamilyTokens.native` uses. `--check` reports all of it.
- `nativeFontsBundled` true: `fontForWeight()` returns the file of a weight and no
  `fontWeight`, so every role, `ui/Text`, `ui/Heading` and the 5d `ui/Button` labels draw in
  Inter; setting it to false returns everything to SF Pro / Roboto. `withBundledWeight()` turns a
  caller's weight over a role (Text `style`, Button `textStyle`) into the file of that weight:
  iOS, given a font name plus any weight, picks the family's heaviest face. The 22 mono sites
  move from `SYSTEM_MONO_FAMILY` to `fontForWeight('mono', w)` (Geist Mono).
- Tests: `nativeFontSync.test.ts` (names from the files, hash-equal copies, no strays, plists
  and Xcode list exactly the role files, project/plist edits only add lines, idempotent, remove a
  stray), phone typography/Button/Text/RxDetailField tests for the family per weight.

Proof (iOS simulator, iPhone 18 Pro, Release build of the branch with `CODE_SIGN_IDENTITY=-`;
before = the same native build with `typography/all`'s JS; demo as clinician with admin rights;
sheets in the notes `shots/typo-p6/`):

- iOS registers the files: `[UIFont fontNamesForFamilyName:@"Inter"]` in the running app returns
  Inter-Regular, -Medium, -SemiBold, -Bold; "Geist Mono" returns both faces (`probe-after.txt`).
- Specimen screen (temporary, every role + a plain RN Text): roles draw Inter, `code` Geist
  Mono, the plain Text stays SF Pro. At 12 pt, I and l were two identical bars and are now I with
  serifs and l with a tail (`crop-specimen-caption-il1.png`); the Rx card's "Valid Till" shows the
  same on a real screen. No glyph clipped, display 32/36 included.
- App bundle +510,209 bytes: fonts 490,300, JS +994, Info.plist +160 (`appsize.txt`); the
  executable is the same size.
- Heights of every labelled text on Home, chart, Rx and list are unchanged (role line heights
  are fixed points); Inter is wider, so the Rx card title wraps at Accessibility Large.
- Line heights: Inter's natural height is 1.21 em against SF Pro's 1.18 (`metrics.txt`); every
  role keeps room except display 32/36 (-2.7 pt, SF was -1.7), which draws unclipped. No line
  height changed.
- Mobile types 0 errors (base 0); jest 2330 pass, the same 3 failures in App and
  SharedComponents (base 2323 pass); shared `bun test` 1290 pass (base 1277).

Decided while building (say if you disagree):

- Only role-based text changes face. 8 files use `ui/Text`/`Heading`, 45 `ui/Button`, 36
  `typeStyles` uses, against about 1,680 `fontSize` sites in 261 files that draw raw `<Text>`:
  those keep SF Pro / Roboto until the Phase 11 sweeps, so screens mix the two (Home: title,
  subtitle and buttons Inter; chips, tiles, sign-in SF Pro). Open for Kyle: ship the switch on
  with the next app build (mixed faces until the sweeps), or ship the files with the switch off
  and turn it on, JS only, once the sweeps have moved the main screens to roles.
- No italic file. On iOS italic text in a bundled face comes out upright (Rx card's specialty);
  Android slants it. Raw-text italics (most of the 39 sites) are untouched for now.
- Android not built: the disk was at the 15 GB stop line after the iOS build. The Android half
  is the same files under the names RN looks up (`assets/fonts/<fontFamily>.ttf`), checked by
  the sync test, not on a device.

Switch off for now (Q33, branch `typography/inter-only`): `nativeFontsBundled` is false, so the
next app build ships the Inter and Geist Mono files (the sync, `UIAppFonts` and Android assets
are unchanged; `nativeFontSync.test.ts` still holds them) but every role draws SF Pro / Roboto
with `fontWeight` and Menlo / monospace, like raw `<Text>`. `createTypeStyles(bundled)` builds
the roles for either face; tests that check Inter pass the flag (`createTypeStyles(true)`,
`fontForWeight(f, w, true)`, the Text and Button suites mock it on) and
`TextSystemFaces.test.tsx` checks the default. To switch Inter on once the sweeps cover the main
screens: set `nativeFontsBundled` to `true` in `packages/shared/src/theme/typography.ts`, flip
the two `toBe(false)` checks (`nativeFontSync.test.ts`, `TextSystemFaces.test.tsx`, plus the
default test in the phone `typography.test.ts`), run the mobile jest and look at Home, chart and
Rx on a simulator. JS only: no app build, as long as the installed build has the files.

Android check (branch `typography/sweep-phone`, Pixel 9a, Android 16; release APK of
`typography/all` a6d935cc, then JS-only copies with `nativeFontsBundled` true and false; demo
as clinician with admin rights; shots in the notes `shots/typo-p11m/`, `p6-*`):

- The APK carries `assets/fonts/Inter-Regular/-Medium/-SemiBold/-Bold.ttf` and
  `GeistMono-Regular/-SemiBold.ttf` (`unzip -l`). Android finds them by file name: with the
  flag on, every role draws Inter with `cv05`/`cv08` (I with serifs, l with a tail, also at
  12 pt), `code` draws Geist Mono (slashed zero), and raw `<Text>` stays Roboto, where I and l
  are two identical bars (temporary specimen screen, never committed).
- Weights 400 / 500 / 600 / 700 are four distinct files, no faux bold. Roboto with `fontWeight`
  (the shipped default) draws 600 and 700 almost alike.
- Font scale 1.3 (Android 16 scales large text less than small, non-linearly): no clipped
  glyph in the specimen (display 32/36 included), Home, list, chart or notes.
- Nothing Android-specific needed fixing: `includeFontPadding: false` was already on every
  role, the file names match the PostScript names, line heights are whole points.
- With the flag on before the sweep only `ui/Button` labels and `ui/Heading` titles changed face
  on Home and the chart (the rest was raw `<Text>`), so the plan's "mixed faces" note holds.

### Phase 7: greyscale base, colours converge (built, not merged; needs Kyle's eye)

- [x] One greyscale theme in `semantic.ts` for web, docs and the phone (Q1, Kyle's direction):
      near-black primary (near-white in dark), neutral greys for surfaces, secondary, hover and
      selected; no navy, teal or cream in the default UI. Status: green success, amber warning,
      red error (Q29, Q30). Generator points web, site and docs at it; the phone themes too.
- [x] Status text roles; stop overriding `white`/`black`; dead role theming removed (T1, T2, T3,
      T6, T7, T11). Contrast test gating.
- Done when: before/after shots of each app in both themes on the board, Kyle approves.

What was built (branch `typography/greyscale`, off `typography/all` 2a3a2284):

- `semantic.ts`: Tailwind's neutral greys (R = G = B). Light: page `#fafafa`, cards white,
  text `#0a0a0a`, secondary text `#666666`, primary `#171717`, quiet grey secondary/hover
  `#f5f5f5`. Dark: page `#0a0a0a`, cards `#0f0f0f`, primary `#fafafa`, secondary `#262626`.
  Each status colour has a fill, a label on it and a colour for words (`successText`...):
  light green `#15803d`, amber `#b45309`, red `#dc2626`, blue `#2563eb` under white labels;
  dark fills one step brighter under near-black labels. `white`/`black` no longer flip.
- `webTheme.ts` derives the web/site HSL variables and the docs hex variables from that one
  set; `legacyWeb` and `legacyDocs` are gone. The site's hand-made `:root`/`.dark` is now a
  generated `apps/site/styles/theme.generated.css`; `--chart-*`/`--sidebar-*` (unused) and the
  `--color-white`/`--color-black` overrides are no longer written.
- `palette.green` is a real green (was teal), one to two steps darker than Tailwind's names so
  each `text-green-*`/`bg-green-*` step reads at least as well as the teal it replaces
  (tested). Navy, teal, cello and cream stay in `palette.ts` for presets, role chips and the logo.
- Org colours: the "close to success" warning compares against the new green (a teal brand no
  longer warns, a green one does); patient pages fall back to a grey glow instead of teal.
- Web: `role-*`/`brand-*` classes gone (ThemeProvider, user drawer, Home, globals.css); the
  sign-up progress bar and the last teal classes use theme roles.
- Phone: `createTheme(mode)` only (role tinting removed); Home tiles, tab bar, chart dashboard
  icons and pills, Badge, patients screen, list rows, sheets and the sign-in/sign-up screens on
  roles (`theme/signInGround.ts` for the fixed dark ground). Role button variants untouched (5c).
- Guards: `semantic.test.ts` checks every text, label and edge pair in both modes, on every
  surface and on each status colour's own 10% tint; ratchets `mobile-hex-colour` 256 → 206,
  new `mobile-brand-palette` and `web-brand-colour-class` at 0.

Proof (notes `shots/typo-p7/`: `before/`, `after/`, `sheets/`, `contrast-table.md`,
`measured-pixels.txt`, `grep-proof.txt`):

- Measured: web and phone light page `#fff9f5`/`#fff9f4` → `#fafafa`; phone primary
  `#476cc9` → `#171717`; phone success `#00696c` → `#15803d`; Home tiles blue/orange → near-black
  and `#f5f5f5`. Dark web page unchanged (`#0a0a0a`).
- CSS compare against `typography/all`: web 3220, site 1850, docs 1825 declarations; every
  change, removal and addition is a colour (classified by script), none in layout or type.
- Checks: shared 1320 → 1508 pass; web 4136 pass; mobile types 0 errors; jest 2330 pass with
  the same 2 old failing suites; docs and site build.

Decided while building (say if you disagree):

- Light secondary text is `#666666` (5.5:1), not `#737373` (4.54:1, failed on grey surfaces).
- The red fill is `#dc2626` in both modes (white label 4.83:1); dark red words are `#f87171`.
- Role icon colours (the teal triage icon, the avatar's role button variant) stay: the brief
  keeps role colours for icons and chips, and 5c removes the role button variants.
- The site is light only (it never sets `.dark`); its dark shots were not compared.
- The deployed demo's org colour is teal (`#0f766e`), so phone shots there show it on the
  header wash and tabs: that is the org colour on top of the grey base, as intended.

### Phase 8: docs and site reading (built, not merged)

- [x] Docs prose spec (measure 38rem, heading scale and spacing, code and caption styles,
      `text-wrap`), code comment contrast (D1), shot badges (D2), one inline-code style (D6).
- [x] Site: install page measure (D8), mockups `aria-hidden` with scaled frames (D9), heading
      balance (D10), sentence case headings. (Frames not scaled: see "Decided" below.)
- [ ] Docs screenshots retaken where the app's look changed (Phases 1-7).

What was built (branch `typography/docs-reading`, off `typography/all`):

- Generator: `src/theme/docsReadingCss.ts` appends the docs roles (`typeRoles[role].docs`) to
  `apps/docs/app/theme.generated.css` as `--docs-<role>-size/-line-height/-weight/-tracking`,
  plus `--docs-measure` (38rem), `--docs-caption-measure` (36rem), `--docs-code-min` (12px) and
  the narrow page title (28/34). Docs display keeps -0.01em; docs overline gets +0.06em.
  (Q4, `typography/inter-only`: the h1 is now Inter 600, 32/38, -0.02em, 28/34 under 640 px.)
- Docs `global.css`: paragraphs, lists, quotes and callouts capped at the measure (tables, code,
  figures full width); h1 36/41 (28/34 under 640 px), h2 24/30 with 48 above / 12 below, h3
  18/24 with 32 / 8; body 16/27; balanced headings, pretty paragraphs; inline `code` and
  `<Source>` paths one style (Geist Mono, 0.875em, min 12 px); code blocks 1.6 line height;
  tabular figures in tables; Shiki comments (`#6a737d`, used only by comment scopes in
  github-light/dark) recoloured to the muted text colour; `.fl-caption` for illustration, shot,
  upload and timeline captions; `.fl-overline` for code map labels. Shot note numbers use
  `primary-foreground`.
- Site: install notes, intro list and setting descriptions `max-w-xl` and 16 px; `MobileFrame`
  is `aria-hidden` + `inert` by default (`decorative={false}` on the four mockups with real
  tabs and toggles); base `text-wrap-style` balance/pretty; headings in sentence case; scroller
  step titles 600; hero text start-aligned on desktop.
- Guard: `docsReadingCss.test.ts` (variables follow `typeRoles`, docs CSS reads them, comment and
  badge colours reach 4.5:1 in both modes, no `text-white` on primary badges).

Proof (before = `typography/all` bd86c2bf, both built and served statically; sheets in the
notes `shots/typo-p8/sheets/`, numbers from computed styles):

- Docs characters per line at 1440: 102-110 → 77-81 (390 px unchanged, 41-48).
- Code comment contrast: light 4.61 → 5.8, dark 3.61 → 7.29. Shot badge dark 2.49 → 6.39
  (light 5.07 unchanged). Smallest file path 11.9 → 12.25 px; inline code 13 → 14 px.
- Install page running text 125-145 → 67-81 characters per line, 14 → 16 px.
- Site home: text nodes exposed to screen readers 422 → 154 (mockup text under 11 px exposed
  119 → 20, the 20 in the clickable mockups). Lone last words on multi-line headings: home 1440
  2 → 0, install 1 → 0, home 390 10 → 6 (two- and three-word card titles that must break).
- Docs and site build, docs code-refs, docs and site types (0 errors) and shared `bun test`
  (1192 → 1213 pass) green before and after.

Decided while building (say if you disagree):

- Callout boxes stop at the measure too, so their right edge lines up with the text column.
- The site measure is 36rem (`max-w-xl`, ~78 characters of Inter at 16 px) rather than 65ch:
  Inter's `0` is wide, so 65ch came out at 82-93 characters.
- Mockup text stays at its sizes: scaling the frames would mean redrawing every mockup (all
  sizes inside are fixed pixels). Hidden from screen readers instead; a real fix is screenshots.
- Comment colour by CSS on Shiki's colour value instead of new Shiki themes: one rule, no MDX
  config, and every other token keeps its colour. If Fumadocs changes its default themes the
  rule stops matching and comments fall back to the theme colour (the test still passes, so
  check the comment contrast after a Fumadocs upgrade).
- Docs screenshots not retaken here (as planned); the list of 165 images to retake (120 web, 7
  web at phone width, 38 iPhone) is in the notes `shots/typo-p8/retake-list.md`.

### Phase 9: organization colours on staff screens (web, then phone) (built, not merged)

Before: 5c done, headings off `text-primary` (~88), status palette classes on status roles.

- [x] `orgTheme()` (D9) replaces `brandVariables()` for both scopes; stop writing `--accent`.
- [x] Staff web: the style tag in the staff root layout whenever the org has colours set (Q9:
      automatic, no switch); Appearance gets logos wide and dark, and reset.
- [x] Phone (after 5d): `createTheme(mode, orgTheme(...)[mode])` from the cached profile;
      `/api/org/profile` adds `themeVersion` (Q20).
- [x] User docs: `apps/docs/content/docs/admin/organization.mdx` "Colors on patient pages" becomes
      "Appearance"; history line.
- Done when: an org colour set on a test server shows on staff web pages and the phone in both
  themes, contrast warnings work, status colours unchanged.

What was built (branch `typography/org-staff`, off `typography/all` 49e889fe):

- Shared (`org/colors.ts`): `orgThemeCss()` (light on `:root`, dark on `.dark`; `--primary`,
  `--primary-foreground`, `--primary-hover`, `--primary-text`, `--ring`, `--brand-accent(-foreground)`,
  `--org-primary/-secondary`; never `--accent`), `orgThemeResetCss()`, `orgThemeVersion()`
  (FNV-1a of the colours, logo hashes and an algorithm number). `brandVariables()`/`brandCss()`
  removed. `PublicOrgProfile` gains optional `themeVersion` and `logoVariants`.
- Web: the root layout passes the CSS to `ClientLayout`, which writes `<style data-org-theme>`
  into `<head>` (server-rendered, no flash; none without colours). Built once per theme version
  (`lib/org/theme.ts`). Patient layouts (`OrgBrandStyle`) write the colours again with their
  switch on and the reset with it off, so patient pages behave as before. `globals.css` maps
  `--color-primary-text`, `-primary-hover`, `-brand-accent(-foreground)` with Firstline
  fallbacks; the underline tab's active label reads `primary-text`.
- Appearance: logo slots square, wide, dark (`/api/admin/POST/org-logo?variant=`, same demo
  gate and admin check; stored under `wide`/`dark` in `logo_keys`, no migration; served as
  `/api/org/logo/wide` and `dark-<size>`), "Reset to Firstline defaults" (Save applies), wording
  that saved colours reach staff pages and phones, patient-page preview on `orgTheme()`. The
  signed-out header shows the wide logo; `OrgLogo` shows the dark logo in the dark theme.
- Phone: `useOrgTheme()` (App.tsx) reads `orgProfileStore` (MMKV cache per server) and
  `ThemeProvider` builds `createTheme(mode, brand)`; memoised on `themeVersion` (colours for older
  servers). `PHONE_BRAND_KEYS`: primary, primaryLight, primaryDark, primaryForeground, primaryText,
  ring. 66 white/textInverse labels on primary fills -> `primaryForeground` (script
  `white_on_primary.py`: 70 candidates, 4 left in the dev-only PowerSync test screen whose label
  also sits on red). The chart's active tab used the role colour (blue/teal): now `primaryText`.
  The coloured wash at the top of screens is the sync status (green/red/orange): kept fixed.
- Docs: `admin/organization.mdx` Appearance (what can change, where, what can't and why);
  organization identity plan Non-goals/D11/Phase 7 lines and testing list; history line.

Proof (notes `shots/typo-p9/`: `before/`, `after/`, `sheets/`, `logos/`, `appearance/`,
`phone/`, `contrast-table.md`, `pixel-diff.md`):

- No colours: staff pages (dashboard, chart, admin, sign-in; 1440 and 390; light and dark)
  0 changed pixels in 16 of 16 shots; patient page 0-645 px (its animated glow).
- Teal, dark red, pale yellow on every staff page in both themes; labels on the primary fill
  5.47 / 8.31 / 6.56:1 light and 5.47 / 6.22 / 15.93:1 dark; links 4.5:1 or more everywhere.
  The pale yellow is darkened to #a98e02 on light pages (patient-page labels were #fde047 at
  about 1.3:1 before; now the darkened gold).
- Phone (demo server, teal, light): Home tiles, dashboard actions, chart tab, Rx "Add", profile
  avatar follow the colour; allergy red, Logout red and the sync wash unchanged. Dark on the
  simulator was not captured (simctl stopped answering); dark is covered by jest.
- Checks: see the branch's final report (shared, web tests, web types 1 known, mobile types and
  jest, docs build, code-refs).

Decided while building (say if you disagree):

- Headings that use `text-primary` (chart section titles) turn brand-coloured until 5c moves
  them to `foreground`; they read at 4.5:1 (primaryText floors) but look loud with strong colours.
- The wide logo shows only in the signed-out header for now (the signed-in bar keeps square logo
  + short name: that file is on the 5c list).
- A logo change also changes `themeVersion` (phones re-read the logo with the colours).

### Phase 10: print and email (built, not merged)

- [x] Print styles in pt with Inter (min 7 pt) for the anesthesia sheet and other PDFs; email
      font stack (W16).

What was built (branch `typography/print-email`, off `typography/all` bf4947c9):

- Print paths found: the anesthesia record and the chart PDF (Full/Anonymous), both HTML
  printed through react-to-print; no PDF library on the server, no prescription PDF of its
  own (prescriptions print inside the chart PDF), no `@media print` rules in `globals.css`.
  So Inter is embedded by the browser; no static instances needed for a PDF library.
- `packages/shared/src/theme/printType.ts` (own file, so Phase 6's `typography.ts` edits
  merge): `printRoles` in pt (title 14/17, section 11/14, body 10/13, bodyDense 9.5/12,
  label 8/10, fine 7/9), `PRINT_MIN_PT` 7, `printRoleStyle`, `ptToPx`, `smallestScaleFor`,
  `printPaper` colours (Q19); email `EMAIL_FONT_STACK`, a mono stack for codes, `emailRoles`
  (px, from the web roles: body 16/24, headings 20/26 and 16/22, minimum 13).
- Generator: `apps/web/styles/print.generated.css`: `print-<role>` classes under
  `@media print` (unlayered, so they beat Tailwind sizes on paper; screen unchanged),
  `print-paper` (white, #111) and `print-fonts` (the sans and mono stacks resolved on the
  printed element).
- Anesthesia sheet: print roles in pt, boxes avoid page breaks, tabular figures in the grid
  only; a long record shrinks to 7/8 at most (was 0.72), so nothing goes under 7 pt.
- Chart PDF: a print role beside every text size class, white paper, blocks avoid page
  breaks, headings stay with what follows.
- Both print roots carry the next/font variable classes plus `print-fonts`, and
  `lib/print/printWithFonts.ts` waits (max 4 s) until the print frame has loaded Inter.
- Emails (`utils/emails/emailStyle.ts`): shared stack, 16/24 body, role sizes, codes in mono,
  colours checked for 4.5:1; the new-account email's white-on-white text fixed.
- Guards: `printType.test.ts`, sheet sizes in pt and >= 8 pt, screen grid keeps px, shrink
  floor, `printWithFonts.test.ts`, `emailType.test.ts`; ratchet `web-inline-fontSize` 12 -> 2.

Proof (local stack, demo data, `Page.printToPDF` of the captured print frame; PDFs, page
PNGs and sheets in the notes `shots/typo-p10/`; sizes from the PDF text, faces from Chrome's
`CSS.getPlatformFontsForNode`):

| Document | Before | After |
| --- | --- | --- |
| Anesthesia record | Helvetica; 6.75 pt body, 6 pt labels; smallest 6 pt | Inter; 9.5 pt body, 8 pt labels, drawn at 0.95: smallest 7.6 pt; still one A4 page |
| Chart PDF (Full) | system face (.SF), not Inter; 10.5 / 9 pt; cream fill; 4 pages | Inter; 14 / 11 / 10 / 8 pt; white; 3 pages |
| Emails (4) | Times (2) or Arial (2); 12-18.7 px, line height normal or 1.6-1.8; #ff5722 on white 3.2:1 | shared stack; 13-20 px text and 24 px codes, whole-px line heights (body 16/24); accent #c2410c 5.2:1 |

Checks: web types 1 error before and after (`migrate-license-keys`), web tests 4098 -> 4136
pass, 0 fail; shared `bun test` 1277 -> 1307 pass, 0 fail; docs code-refs resolve.

Decided while building (say if you disagree):

- Section headings on paper are 11 pt next to 10 pt body, as the plan's scale says; the rule
  under each heading and the weight carry the step. 12-13 pt is the alternative.
- The chart PDF's body went from 10.5 to 10 pt and its meta lines from 9 to 8 pt (one page
  shorter). The screen view of the export keeps its sizes.
- The anesthesia footer uses the label size (8 pt), not `fine` (7 pt), so the sheet may still
  shrink a little to stay on one page.
- Emails keep their layout and orange; only type, the invisible text and colours that failed
  4.5:1 changed. `BlinkMacSystemFont` was added to the stack (Chrome ignores `-apple-system`).
- Chrome embeds variable web fonts as Type 3 in PDFs (no font name in the file); it prints
  and copies fine. Static Inter instances (after Phase 6) would give named fonts if needed.

### Phase 11: folder sweeps

- [ ] One branch per folder (patient-chart, adminDashboard, user-profile, ...), each lowering the
      ratchets, merged within a day. Folders `feat/languages` touches wait for it to merge.

#### Phase 11, phone (branch `typography/sweep-phone`)

Files `feat/languages` doesn't touch (23 commits, one per folder, off `typography/all` a6d935cc):

- 83 of the 84 listed files: literal and token `fontSize` / `fontWeight` / `lineHeight` became
  `typeStyles` roles; nested bold words and selected states take `fontForWeight`, so all of it
  follows `nativeFontsBundled`. Off-scale pairs went to the nearest role (18/600 titles ->
  sectionTitle, 15 pt text -> body / bodyStrong, 24-26 pt screen titles -> pageTitle, 12 pt
  running text with a 19-20 pt line -> body, legal text -> reading, statistic values -> value).
  Text under 11 pt (9-10 pt badges, the network switch) went up to overline 11 / caption 12.
- Hex: shadows read `SHADOW_COLOR` (the theme's black, new in `utils/theme.ts`); labels and
  icons on the primary or destructive fill read `primaryForeground` / `destructiveForeground`
  (several were '#fff' on the near-white dark-mode primary: invisible); the sign-in ground
  screens read `signInGround`; status dots and admin status colours read success / warning /
  error; iOS-blue defaults (progress ring, start-up spinner) read `primary`.
- Kept on purpose, through the theme's fixed `white` / `black` / `destructive`: the video call
  stage and captions, the media viewer (black in both modes), QR codes (black on white). Kept as
  data, hex unchanged: the statistics chart series (blue, green, amber, red, purple), the
  Telegram logo blue. Kept as literal sizes: chart-kit axis labels (SVG props), two 64 pt
  emoji icons (compose success, messages empty state).
- Ratchets (`mobile-*`): fontSize 368 -> 197, fontWeight 234 -> 116, lineHeight 114 -> 26,
  hex 204 -> 111. Every commit passes the ratchet tests and the mobile type check.
- Proof on the Pixel 9a (release APK, JS-only copies; before = `typography/all`): chart notes,
  meds, care team and send sheets, messages, admin, sign-in, demo card and wizard, light and
  dark, default and 1.3 font scale (`shots/typo-p11m/sweep1-*`, `sweep2-*`). No clipping.
- Still raw type on the main screens, almost all in `feat/languages` files: Home
  (`HomeScreen`), patient list (`PatientDashboardScreenView`, filter sheet), chart
  (`PatientChartView`, `PatientChartDashboardView`), Rx and med order sheets, thread detail,
  Profile and Settings, `LoginScreen`, most admin sections. None of the eight main screens is
  fully on roles yet, so `nativeFontsBundled` stays off.
- Edge case met: a `TextInput` given a role gets its fixed line height; single-line fields on
  Android still centre their text (sign-in address field checked at 1.0 and 1.3).

#### Phase 11, web (branch `typography/sweep-web`, off `typography/all` a6d935cc)

Kyle approved the sweep for the 59 web files `feat/languages` doesn't touch
(`p11-files-web.txt` in the notes): 65 raw `<button>`s and 42 `<CardTitle className>` size
or weight overrides.

- [x] Raw buttons 65 → 34 in those files (`web-raw-button` 154 → 123), CardTitle overrides
      42 → 0 (`web-cardtitle-size-override` 53 → 11; the 11 left are in `feat/languages`
      files). One commit per folder: adminDashboard, patient-chart, user-profile, app/setup,
      then the small folders.
- [x] Admin › Notifications › User Notifications showed "This page couldn't load" whenever it
      had a row (it read `methods`, `_id`, `userId`; the route sends none of them). Row type
      and mapping now live in `lib/notifications/adminUserNotificationRow.ts` (route and table
      share it, tested); the table shows the recipient's name and email; the Method column and
      filter are gone (the delivery method isn't stored per user notification). Its always-on
      tooltips became native titles, and on phones it keeps its columns (the shared phone cards
      are patient cards).

How the CardTitle overrides went:

| Kind | Now | Count |
| --- | --- | --- |
| Small grey label over a stat number | `Heading level={3} role="label" tone="muted"` (14/20 500, as before) | 21 |
| Card inside an accordion item, a tab or a side panel | cardTitle default (16/22 600) | 13 |
| Card that is the section (admin user profile, demo entry card, unused breakdown) | `text-section-title` | 3 |
| Legal document title | `text-page-title`, foreground (was the primary colour) | 1 |
| Telegram header (a patient name) | `text-body-strong` | 1 |
| Debug panels | cardTitle default | 3 |

Raw buttons kept, with the reason (34): whole-row or whole-card hit areas (picker and list rows,
setup choice cards, disclosure rows, the file drop zone, count tiles), the × inside chips, in-table
name links that filter, colour swatches, the nav avatar, the demo header chip, the multi-select
trigger, a message's translation badge pinned to the bubble corner, and video-call controls drawn
on the video (fit toggle, thumbnails, the 56 px capture button). `ui/` has no `Tab` or `Chip` yet;
toggles use `ToggleGroup` (UnitToggle) or Buttons with `aria-pressed` (dashboard filter options,
which can be cleared by a second click).

Proof: notes `shots/typo-p11w/` (`before/`, `after/`, `before-teal/`, `after-teal/`, `sheets/`,
`pixel-diff.md`); before = `origin/typography/all`, same seeded database. Screens without a local
path (video call, Telegram parts, intake error dialog, look banner, ICD-10 picks) were captured
on a temporary page that rendered the real components and was never committed. Every converted
button measures 40 px under a touch pointer at 390 px (the old ones 16-38 px, from their classes); the focus ring is
the set's 2 px ring with 2 px offset. Pixel diffs: screens whose only change is a stat label
(push monitor, push devices, PowerSync) differ only in the header's save button (2449 px).

Decided while building (say if you disagree):

- A card inside an accordion item takes the cardTitle default: the accordion trigger already names
  the section (notifications cards, statistics charts).
- Stat labels stay 14/20 500 on the label role rather than the 16 px cardTitle, which would compete
  with the number under them.
- A disabled UnitToggle keeps its picked unit drawn as picked; on the ToggleGroup a disabled option
  draws muted, which hid the unit.
- The intake form's error dialog Close is `primary`, not `destructive`: closing isn't destructive.
- The three timezone buttons in Notification Settings got `type="button"`: they sat inside the
  profile form and also submitted it.

Not done: Central Notifications shows the same patient-shaped phone cards (shared
`ui/Table/MobileTable`); `RealtimeStatus`, `SelectedUserBadges`, `CacheDebugPanel` and
`UserBreakdownView` are not used anywhere (swept, not deleted); demo-only screens (banner close,
entry card) and the sign-up password field were not captured.

## Docs pages this touches

| Page | Change | Phase |
| --- | --- | --- |
| `admin/organization.mdx` | Colours section becomes Appearance | 9 |
| Pages with app screenshots | Retake after visible phases | 8 |
| Developer docs | A design-system page (tokens, roles, how to add a font) would help; not written unasked | after 3 |

## Coordinating with

- **Organization identity plan** (`docs/features/organization-identity-plan.md`): Phase 9 here
  is its Phase 7. Its Non-goals line "Changing the colors of the staff-facing web app or the
  iPhone app in the first pass (Phase 7)" and D11 "Staff pages keep Firstline colors until
  Phase 7" stay true until Phase 9 lands; that phase updates them.
- **`feat/languages`**: central phases can land any time; Phase 11 sweeps in shared folders wait
  for it; Arabic line heights and German wrapping get checked there.
- **`docs/features/theming/`** (old web theme refactor): superseded; Phase 7 adds a note.

## Kyle's answers

Answered on the survey board **design-system** (34 questions). Direction, in Kyle's words: the app
should be "more mono greyscale + black and white so orgs can set their own colors and the defaults
won't overstyle the orgs they represent".

Answers that change the plan:

| Q | Answer | What changes |
| --- | --- | --- |
| Q1 | Near-black primary everywhere; the phone changes to match the web | Phase 7 is a greyscale base: near-black primary, quiet grey secondary and hover, no navy or teal in the default UI. Orgs add colour (Phase 9). |
| Q4 | No serif: Inter everywhere, Geist Mono for mono | DM Serif Text leaves docs h1 and site headings; its files go. |
| Q9 | Staff screens and the phone follow the org colours automatically | No "Staff pages" switch in Appearance. |
| Q16 | Merge everything once the whole run is checked | One merge of `typography/all` when Kyle says go (the board says nothing merges until then). |
| Q25 | Collapse the phone chart header on scroll: build it next | New Phase 4b. |
| Q29, Q30 | Drop the teal (it came from a former client); conventional colours | Status colours: green success, amber warning, red error. |
| Q31 | Quiet grey secondary | As built in 5d; web the same. |

Kept as the plan's defaults: Q2, Q3, Q5-Q8, Q10-Q15, Q17-Q24, Q26-Q28, Q32-Q34. Q33 means the
phone's `nativeFontsBundled` stays off on `main` until the sweeps (off on
`typography/inter-only`; how to switch it on: Phase 6).

## Rules for agents working on this

- Read root `CLAUDE.md`, `AGENTS.md`, `apps/docs/CLAUDE.md` and the area guide you touch. Never
  edit `AGENTS.md` or a `CLAUDE.md`; put wording in your report.
- One phase per branch; check `git status`, `git log` and other worktrees first (F1).
- pnpm 8 only. Conventional Commits; commitlint before every push.
- Tokens are changed in `packages/shared/src/theme` only, then regenerated; never edit a
  `*.generated.*` file by hand.
- Every phase that changes looks brings before/after shots (light and dark) for Kyle.
- A sweep lowers the ratchet numbers in the same commit.
- Add new edge cases to the table in the same branch.

## Tracking

| Phase | Status | Branch |
| --- | --- | --- |
| Audit + plan | done | `typography/audit` |
| 0 shared tokens, generator, guards | done | `typography/audit` |
| 1 global CSS fixes (web, site) | done | `fix/web-css-resets` |
| 2 fonts (web, site, docs) | done | `typography/fonts` |
| 3 type roles on web | done | `typography/web-type` |
| 3 follow-ups | done | `typography/web-type-fixes` |
| 4 type roles on the phone | done | `typography/phone-type` |
| 5a web Button set (aliases) | done | `typography/buttons` |
| 5b Appearance preview | done | `typography/appearance` |
| 5d phone Button set | done | `typography/phone-buttons` |
| 6 phone fonts | done (iOS simulator; Android not built) | `typography/phone-fonts` |
| 8 docs and site reading | done | `typography/docs-reading` |
| 10 print and email | done | `typography/print-email` |
| 4b phone chart header collapse | done | `typography/chart-collapse` |
| 7 greyscale base | done | `typography/greyscale` |
| Inter only (Q4), phone Inter off (Q33) | done | `typography/inter-only` |
| 5c web buttons, admin folders | done | `typography/buttons-admin` |
| 5c web buttons, other folders | done | `typography/buttons-rest` |
| 5c files `feat/languages` changes (77), alias removal | after `feat/languages` merges | |
| 9 org colours on staff web and phone | done | `typography/org-staff` |
| 11 folder sweeps | after `feat/languages` merges | |

## Reviewing and merging (for Kyle)

- Kyle asked for the whole run on `main` (2026-12-27). Every phase above merged into
  `typography/all`, then `typography/all` into `main` in one pull request.
- Checks on `typography/all` before the merge: shared 1527 pass / 0 fail, web tests 4151 / 0, web
  types 1 error (`migrate-license-keys`, also on `main`), mobile types 0, mobile jest 2394 pass with
  the same 3 failures as `main` (App, SharedComponents), docs code-refs 2016 resolve, generated
  CSS current, every ratchet at its count.
- Phone changes ship with the next app build; Inter stays off there until the sweeps
  (`nativeFontsBundled`, Phase 6 notes).
- Left for later: the 77 web files `feat/languages` also changes (5c sweep and alias removal),
  and the Phase 11 folder sweeps. Both wait for `feat/languages` to merge.
- Before/after screenshots: `~/.hermes/notes/typography-audit/shots/<phase id>/` on the Mac mini
  (not committed).
