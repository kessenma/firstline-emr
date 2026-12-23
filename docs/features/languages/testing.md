# Testing

What was checked, what was not, and what each phase must show. The lead keeps this current.

## Not run yet

Facts the plan rests on that were read or reasoned, not run. The package named fills in the
result. A result against the "expected" column is a stop (see `workers.md` → Stop rules).

| # | Claim | Expected | Checked by | Result |
|---|---|---|---|---|
| T1 | Phone: `I18nManager.forceRTL` takes effect after the app is closed and reopened, on iOS and Android, and left and right style values swap | yes on both | Phase 2 phone package (first simulator pass) | open |
| T2 | Android's Hermes has the same `Intl` gaps as the iOS engine (S3) | same; the plural stand-in covers it | Phase 2 phone package | open |
| T3 | The marker runs inside the real web build (Turbopack and webpack) and the real phone bundle with types passing | yes | 0A | open (phone bundle ran, S9) |
| T4 | Real web pages mirror with the CSS step alone, except transforms, slide-ins and placed pop-ups | yes | 0C | open |
| T5 | With the setting unset, builds are equal to `main` (no lookup call, same HTML) | equal | 0A | open |
| T6 | The review CSV opens with Arabic intact in a spreadsheet and survives a save | yes | 0B | open |
| T7 | A browser's own page translation leaves `translate="no"` values alone | yes | 1B | open |
| T8 | An Arabic web font with an open licence covers the letters and marks the texts use | yes | Phase 2 web package | open |
| T9 | Print preview in Arabic keeps doses left to right | yes | 1B | open |
| T10 | iOS shows translated system dialogs once the languages are declared | yes | Phase 6 | open |
| T11 | The catalog script per language is cached and does not slow the first page | under 100 KB compressed for the staff catalog | 0C | open |

## Baselines

None taken by the plan worker (the repository's suites were not run for the plan). The lead
records, on the head the first wave starts from: failing suite names for shared, web and phone
tests, and the error counts of the two type checks.

## What every phase shows

| Proof | How |
|---|---|
| English unchanged | equal rendered text before and after, setting unset (HTML of named pages; text of rendered trees in tests; `grep` for lookup calls in bundles) |
| Tests as before | same failing suite names |
| The tool is happy | `check` passes; `status` printed in the log |
| Right to left | browser pictures of each touched screen in Arabic, with a decimal dose, an English drug name, a date and a typed English note on screen where the screen has them |
| Mixed requests | 60 requests in three languages at once, none in another language (web) |

## Safety checks that never get skipped

- A dose, a lab value and a vital sign show the same characters in all three languages.
- `1,5` typed in a German session saves 1.5 and shows `1.5`; `1.500` is refused.
- No Arabic or German sentence shows a reordered number, unit or code (compare with English
  side by side in the picture).
- A patient text in a draft language that is switched off is sent in English.
- An untranslated string shows as English, whole, left to right.

## Phase results

### Plan (2026-12-23)

- Recon scripts and spikes: see `recon.md` and `spike.md`. No app code changed.
- Not checked: anything on a simulator or device; the real web app with the marker; Android.

### Phase 0

(empty)

### Phase 1

(empty)
