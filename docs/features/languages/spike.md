# Spike: what was run, what was only read

2026-12-23, on `origin/main` 372df9cf. All spike code lives outside the repository (scratch
folder, copied to the lead's notes folder `languages-spike/`). Nothing from it is committed.
No simulator, no Xcode build, no Gradle, no device.

"ran" = the command was run here and printed what is quoted. "read" = taken from the named
page or file, not run. Anything not listed is unverified.

## Summary

| # | Claim | How | Result |
|---|---|---|---|
| S1 | Current versions of the candidates | ran (`npm install`) | Lingui 6.13.0, i18next 27.2.16, next-intl 4.17.4, react-intl 13.0.0 installed |
| S2 | The phone's jest cannot load Lingui as configured; three config lines fix it | ran | fails, then 6 of 6 pass |
| S3 | Which `Intl` parts the app's Hermes has | ran (the engine itself, on the Mac) | no `PluralRules`, no `Locale`; numbers and dates exist |
| S4 | Macros need a compile step that `bun test` does not have | ran | macro import throws; plain functions work |
| S5 | Next 16: server pages, browser components, a server action, production build, mixed requests | ran | works after two fixes; 60 mixed requests, 0 wrong |
| S6 | Mixed direction needs isolation | ran (browser picture) | untranslated English reorders without it |
| S7 | Web can be mirrored in CSS | ran (on the real stylesheet, no page looked at) | 148 of 167 physical declarations rewritten |
| S8 | How React Native switches direction | read | restart needed; left and right swap by themselves |
| S9 | The marker runs in the real phone bundle | ran (`rock bundle`, JS only) | bundle builds; 2,935 lookup calls |
| S10 | What the native projects need | read | language lists in both projects; a store build |

## S1. Candidates

ran: `npm install` in a scratch folder, exact versions pinned in its `package.json`.

| Library | Version | Package format (ran: `formats.cjs`) |
|---|---|---|
| `@lingui/core`, `@lingui/react` | 6.13.0 | ESM only; `require()` fails |
| `@lingui/swc-plugin` | 6.8.0 | read: its README carries a beta badge |
| `i18next` / `react-i18next` | 27.2.16 / 18.0.4 | CommonJS and ESM |
| `next-intl` / `use-intl` | 4.17.4 / 4.16.2 | ESM (loads through `require` on Node 26) |
| `react-intl` / `intl-messageformat` | 13.0.0 / 13.0.0 | ESM (same) |

ran: `bun test alt.test.ts` (4 pass) and the same file under the phone's jest:

| Candidate | `bun test` | Phone jest as configured | Note |
|---|---|---|---|
| i18next 27 | English sentence as key works with the key and namespace separators off; six Arabic plural forms right | loads | plural forms are separate keys (`_zero`, `_one` ...), its own format |
| use-intl 4 (core of next-intl) | a key with a period gives `MISSING_MESSAGE`; without a period it works | "Cannot use import statement outside a module" | English sentences cannot be keys |
| intl-messageformat 13 (FormatJS) | six Arabic plural forms right | same failure | formatter only; needs ids and a lookup around it |
| Lingui core 6 | works with plain functions | same failure | fixed in S2 |

## S2. Phone jest

ran: `jest_spike.sh`. It copies two files into `apps/mobile/src/__langspike__/`, runs jest
twice, removes the copy; `git status` was clean after.

1. Config as on `main`: `FAIL … @lingui/core/dist/index.mjs:1 SyntaxError: Cannot use import
   statement outside a module`.
2. With three changes: `Tests: 6 passed, 6 total`.

The three changes, for `apps/mobile/jest.config.js`:

```js
transformIgnorePatterns: [
  "node_modules/(?!(\\.pnpm|react-native|@react-native|@react-native-community|@lingui|@messageformat|@noble)/)",
],
transform: { ...base.transform, "^.+\\.mjs$": "babel-jest" },
```

(the pattern gains three package names; `.mjs` files get a transform). The real pattern on
`main` is longer; the contract package adds the three names to it and reruns the whole suite.

What the six tests showed: no catalog gives the English text; values are filled; Arabic uses
all six plural forms (0 لا مرضى, 1 مريض واحد, 2 مريضان, 3 مرضى, 11 مريضًا, 100 مريض); a
three-language plural function agrees with `Intl.PluralRules` for 0 to 1200; a dose prints as
`1.5 mg` in all three.

## S3. Hermes and `Intl`

ran: a 30-line C++ host linked against the Mac Catalyst slice of the same
`hermesvm.xcframework` the app pins (`hermes-engine 250829098.0.7` in
`apps/mobile/ios/Podfile.lock`), taken read-only from another worktree's Pods. One `clang++`
call, no Xcode project. Then `./hermes_host intl_probe.js`.

| Part | Present |
|---|---|
| `Intl.NumberFormat`, `Intl.DateTimeFormat`, `Intl.Collator`, `Intl.getCanonicalLocales` | yes |
| `Intl.PluralRules`, `Intl.Locale`, `Intl.RelativeTimeFormat`, `Intl.ListFormat`, `Intl.DisplayNames`, `Intl.Segmenter` | no |
| `NumberFormat.prototype.formatToParts` | no |

| Asked for | Printed |
|---|---|
| number 1.5, `de` | `1,5` |
| number 1.5, `ar` | `1.5` (Latin digits) |
| number 1.5, `ar-EG` or `ar-SA` | `١٫٥` |
| date, `de` | `4. März 2026` |
| date, `ar` | `4 مارس، 2026` |
| date, `ar-SA` | Hijri calendar, Arabic digits |
| date, `ar-SA-u-ca-gregory-nu-latn` | Gregorian, but still Arabic digits |

ran: Lingui's runtime bundled into one file (56,684 bytes) in the same host. Without a
stand-in for `Intl.PluralRules`: `JS error: undefined cannot be used as a constructor`. With
a small stand-in installed first: all three languages print the same lines as in S2.

Limits: this is the iOS engine build running on a Mac. Android's Hermes was not run
(`testing.md` T2). The device's own region was not varied.

## S4. `bun test` and macros

ran: `bun test alt.test.ts`.

- `import { t } from "@lingui/core/macro"` → `ERR_MODULE_NOT_FOUND Cannot find package
  'babel-plugin-macros'`. A macro is replaced at compile time; with no compile step it throws.
- A plain function call (`msg` from `@lingui/core/runtime-macro`) → `{"id":"tfDRzk","message":"Save"}`.

So source files that tests import must hold plain functions only (D4).

## S5. Next.js 16

ran: a small app on Next.js 16.2.10 and React 19.2.3 with a server page, a browser component,
a server action, a language cookie, two catalogs, and the marker as a build loader.

| Check | Command | Printed |
|---|---|---|
| Production build, Turbopack | `next build` | `✓ Compiled successfully`, rc 0 |
| Production build, webpack | `next build --webpack` | `✓ Compiled successfully in 1639ms`, rc 0 |
| Dev server, both bundlers | `next dev`, `next dev --webpack` + `probe.py` | translated text in three languages |
| Three languages | `next start` + `probe.py` | `<html lang="ar" dir="rtl">`, h1 `لوحة المرضى`, button `حفظ`; German `Patientenübersicht`, `Speichern`; an untranslated line stays English |
| 60 requests at once, mixed languages | `probe2.py 3623 20` | `requests: 60; answered in another language: 0` |
| Browser (Arabic) | a real browser, picture kept | page mirrored; the card's coloured edge is on the right |

Two faults found and fixed on the way:

1. Production build printed `Welcome to {clinic}.` in English: Lingui compiles a source
   message at run time only in development. Fix: set the message compiler when the engine is
   made, and pass the source text with each call. After: `Welcome to Firstline Demo Clinic.`
2. The server action returned the raw message
   (`{count, plural, one {Saved a note of # word.} …}`) in Arabic: the per-request holder made
   with React's `cache()` was empty inside the action. Fix: the action awaits the language and
   gets its own `t`. After: `حُفظت ملاحظة من 5 كلمات.` (seen in the browser).

By design, not a fault: the catalog's keys are the English texts, so a browser that loads the
Arabic catalog also receives the English (F25).

Not run: the marker inside the real web app's build; `tsc` over marked output; streaming or
suspense pages; middleware (`apps/web/proxy.ts`).

## S6. Mixed direction

ran: the spike page in Arabic, in a browser, with one untranslated English sentence.

| Line | Shown as |
|---|---|
| plain, inside the Arabic page | `8 h Give Amoxicillin 500 mg every` (the last words jumped to the front) |
| same text with `dir="auto"` | `Give Amoxicillin 500 mg every 8 h` |
| fallback English wrapped in a left-to-right isolate | `This line has no translation yet, so it shows in English.` with the period at the end |
| a name inside an Arabic sentence, wrapped in isolates | `مرحبًا بك في Firstline Demo Clinic.` reads right |
| a dose in `<bdi translate="no">` | `1.5 mg/kg` |

## S7. Logical CSS

ran: `logical_css.cjs`. It builds `apps/web/styles/globals.css` with the app's own Tailwind
(4.1.17, 433 ms), then runs a small PostCSS step (39 ms).

- Before: 167 physical declarations, 17 logical. After: 19 physical, 165 logical.
- `.ml-2` → `margin-inline-start`, `.pr-4` → `padding-inline-end`, `.left-0` →
  `inset-inline-start`, `.text-left` → `text-align: start`, `.border-l` →
  `border-inline-start-*`.
- Kept physical: `left: 50%` centring (3), declarations inside keyframes (16).

Limit: no real app page was looked at in right-to-left yet. That is the first check of
package 0C (`testing.md` T4). Transforms (`translate-x`), slide-in animations and absolutely
placed pop-ups are the expected hand fixes (36 classes, `recon.md` R5).

## S8. React Native direction

read: https://reactnative.dev/docs/i18nmanager and
https://reactnative.dev/blog/2016/08/19/right-to-left-support-for-react-native-apps, and
the I18nManager source file of the installed React Native.

- `forceRTL()` "requires a full app restart to take effect"; the value "is persisted across
  app restarts". The docs call it "only meant for development and testing"; apps commonly use
  it for an in-app language choice all the same. This is the main open risk on the phone (T1).
- `isRTL` and `doLeftAndRightSwapInRTL` are constants read from native code at start.
- In right-to-left mode `left` / `right` style values are swapped by the framework when
  `doLeftAndRightSwapInRTL` is on ("left becomes right and right becomes left"). Whether it is
  on by default on both platforms was not confirmed (T1).
- Default text alignment differs: iOS follows the app's active language bundle, Android the
  text's own language (2016 post; old, recheck on a device).

Not run: nothing on a simulator or device tonight.

## S9. The marker in the real phone bundle

ran: `mobile_bundle.sh`: `rock bundle --platform ios --dev false` twice on the real app, once
as on `main`, once with the marker as an rspack `pre` loader (an uncommitted edit of
`apps/mobile/rspack.config.mjs`, put back after; `git status` clean).

- Both: rc 0, `JavaScript bundle created`. 18 s and 15 s.
- Bundle size 25,897,440 → 26,018,883 bytes (unminified).
- Lookup calls in the marked bundle: 2,935; in the plain one: 0. First ones:
  `"App Crashed"`, `"Restart App"`, `"Loading..."`, `"Session Expired"`.

Not run: the marked bundle inside an app.

## S10. Native projects

read: https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundlelocalizations
(an array of the languages the app supports; default `en`) and
https://developer.android.com/guide/topics/resources/app-languages (Android 13 and later show
a per-app language setting when the app ships a `LocaleConfig` list; `AppCompatDelegate.setApplicationLocales`
keeps an in-app picker and the system setting in step).

Read in the repo: iOS `knownRegions` = `en`, `Base`; no `CFBundleLocalizations`. Android
`supportsRtl="true"`, no locale list.

Consequence: JavaScript alone can translate every app screen. System dialogs (permission
prompts, date pickers, the share sheet) follow the declared languages and need a native change
and a store build (Phase 6).
