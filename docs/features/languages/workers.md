# How workers build the languages feature

Read this before touching anything. Several workers build this; none remembers anything.
(Other plan folders call this file by another name; here it is `workers.md`.)

## Roles

- **Lead** (one for the whole run). Builds each phase's contract package itself, creates package
  branches, merges packages into `feat/languages`, merges `origin/main` into it (D18), edits
  every single-writer file, reruns every check after each merge, keeps `README.md` → Tracking,
  `testing.md`, `log.md` and `questions.md` current.
- **Worker** (one per package). Builds one package in its own worktree and branch, runs its
  checks, does its one browser look or one bundle, reports. Never edits a single-writer file:
  it writes the exact lines it needs under "Needs from lead".
- **Reviewer** (a person, later). Reads a review file, never the repository.

## Branches and worktrees

| What | Name | Notes |
|---|---|---|
| Integration branch | `feat/languages` | long-lived; the whole feature lives here |
| One package | `lang-p<phase>-<slug>` (README → Tracking) | branched from `origin/feat/languages` after `git fetch` |

- **Nothing from this feature goes to `main`.** Never commit to, merge into or push `main`; open
  no pull request against it. This is the owner's rule (Q1 asks whether one part may; until he
  answers, the answer is no).
- `main` comes **into** `feat/languages` by merge, never by rebase. Only the lead does it.
- Never force-push. Never delete a remote branch.
- Never `git stash pop` or `git stash apply` (the stash list is shared by every worktree). Park
  work with a commit.
- Stage explicit paths. Never `git add -A`.

## Single-writer files (lead only)

- Every `package.json`, `pnpm-lock.yaml`, `.gitattributes`.
- `apps/web/next.config.mjs`, `apps/web/postcss.config.js`, `apps/web/proxy.ts`.
- `apps/mobile/rspack.config.mjs`, `apps/mobile/jest.config.js`, `apps/mobile/babel.config.js`.
- `packages/shared/src/i18n/index.ts` and the facade's public signatures (`contract.md`).
- `packages/shared/i18n-tools/automark.cjs` (the marker's rules change what every string's key is).
- The generated files: `packages/shared/src/i18n/catalogs/`, `packages/shared/src/i18n/review/`.
  Workers change translations only through the tool, and only in their own package's rows
  when the package says so; otherwise the lead reruns the tool at merge.
- `packages/shared/src/org/types.ts` and `packages/shared/src/constants/languages.ts` (the
  language lists) outside package 1A.
- Database schema, migrations, baseline, sync rules (Phase 5 only, lead only).
- `README.md`, `contract.md`, `questions.md` of this folder. Workers append to `log.md` and add
  rows to `testing.md` and to README → Edge cases.
- Never anyone: the repository's agent guides, legal texts for staff, anything under
  `packages/shared/src/patient-portal/` (the portal thread owns it).

## Rules that are specific to this feature

1. English wording is not ours to change. If a string cannot be translated as written, report
   it; do not reword it.
2. English stays in the source. No keys, no macros, no moving text into JSON.
3. A hand mark (`t`, `msg`, `plural`, `<T>`, `<Clinical>`) goes in only where the marker
   reports a leftover or where a label lives in a list of constants. Fewer edits to shared
   files means fewer conflicts with `main` (F3).
4. Doses, numbers with decimals, dates, units, drug names and codes are passed into a message
   as values made by the clinical formatters. Never typed into a translation.
5. Never edit a generated catalog. Never set a row to `reviewed`: only a person's returned
   file does that.
6. Tests keep reading English. Do not change an existing test to make it pass; a failing
   English test means the change altered English output.
7. Machine-written Arabic or German is marked `machine` and follows the glossary. Where the
   glossary has no term, add a row to it (lead merges) rather than choosing twice.
8. Public repository: never write an unfixed weakness into a file or a commit message. It goes
   in the report under "Private findings".

## Checks every package runs

From the worktree root, with the PATH line of the run's environment file.

| Check | Command | Expect |
|---|---|---|
| Shared tests | `cd packages/shared && bun test src` | same failing list as the base, plus the package's new tests |
| Web tests | `cd apps/web && bun test` | same |
| Web types | `cd apps/web && bun --bun tsc --noEmit` | same error count as the base |
| Phone tests | `cd apps/mobile && node_modules/.bin/jest` | same |
| Phone types | `cd apps/mobile && node_modules/.bin/tsc --noEmit` | same |
| The tool | `node packages/shared/i18n-tools/cli.cjs check` | passes (after package 0B) |
| Docs references | `node apps/docs/scripts/code-refs.mjs` | passes |
| Commits | `node_modules/.bin/commitlint --from origin/feat/languages --to HEAD` | passes; body lines at most 100 characters |
| Scope | `git diff --name-only origin/feat/languages...HEAD` | only the package's paths |

Record the base's failing suite names before starting ("same as before" means the same names,
not the same count). No baseline was taken by the plan worker: the lead records it on the
head the wave starts from.

The proof that matters most in Phases 0 to 4: **English output is unchanged.** Each package
that touches a screen brings a before and after of the rendered English text (HTML of the
page, or the text of the rendered tree in a test) that is equal.

No simulator, Gradle or Xcode builds unless the package says so. Never `adb` unless the brief
names the device.

## Stop rules

Stop, push what is done, and report instead of working around it when:

- English output changes anywhere with `UI_LANGUAGES` unset.
- A check in `testing.md` → "Not run yet" comes out against a finding (for example: the phone
  mirrors without a restart, or does not mirror with one).
- A package needs a single-writer file changed in a way its brief does not grant.
- The marker changes a file's behaviour (not only its text), or a marked file fails to compile.
- A translation would have to contain a number with a decimal, a unit or a drug name.
- Free disk is under 8 GB.

## Copy-paste package brief

```
Package: <name>, branch <lang-pN-slug> off origin/feat/languages, worktree <path>.
Read first, fully: docs/features/languages/workers.md, contract.md, phases/<file> section <X>,
and the run's environment file.
You own: <paths>. You must not touch: <paths>, any single-writer file in workers.md.
Nothing goes to main. No edits to the agent guides. No stash pop. No force-push.
Defaults in force: questions.md (Q…: …).
Do: <the package's steps>.
Bring: <numbered proofs: equal before/after English output, test counts with failing names,
pictures, the tool's status line>.
Stop and report if: <the stop rules that apply>.
Report under: What exists now / What I ran and what it printed / What I read but did not run /
Decisions I took on defaults / Needs from lead / Left running or on disk / Private findings.
```

## `log.md` entries

Newest at the bottom:

```
## <date> · <package> · <who>
Did:        …
State:      branch, pushed or not, what is running
Next:       …
Watch out:  …
```

## Note for the patient portal thread

The lead cannot message that thread; the owner carries this.

> 1. The languages feature lives on `feat/languages` and does not go to `main`. Nothing changes
>    for you on `main`.
> 2. On that branch `PATIENT_LANGUAGES` in `packages/shared/src/org/types.ts` gains `German`
>    (package 1A). Your test over every patient language will then ask for German in each
>    portal text, or for German in the area's "untranslated" list.
> 3. We do not edit anything under `packages/shared/src/patient-portal/` or `apps/web/lib/portal/`.
> 4. When the portal is on `main`, tell the languages lead: the merge of `main` into
>    `feat/languages` then needs German added to your text areas (our package, your review).
> 5. If you add a patient language or change `toPatientLanguage`, say so first: our
>    `uiLanguageOf()` maps patient languages to UI languages.
> 6. Portal pages already set direction from `RTL_LANGUAGES`. Please keep doses, codes and
>    dates in a left-to-right element inside right-to-left pages (see `contract.md` → Mixed
>    direction).

## Wording proposals for the agent guides

Not applied (nobody edits those files in this run). For the owner, once the feature exists:

- "User-facing text: write it in English in the code. On `feat/languages` it is picked up by
  `node packages/shared/i18n-tools/cli.cjs extract`. Do not build sentences with `+`; use one
  message with named values."
- "Never format a dose, a number with a decimal or a date with `toLocaleString`. Use
  `clinicalNumber` / `clinicalDate`."
