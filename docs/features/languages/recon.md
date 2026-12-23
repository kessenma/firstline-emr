# Recon: the counts and how they were made

Taken on `origin/main` at 372df9cf, 2026-12-23. Every number here was printed by a script.
The scripts and their outputs are kept outside the repository, in the lead's notes folder
(`languages-spike/`); each section names its script. Rerun them after a merge of `main`: the
numbers move daily.

All counts are rough. Each section says what its count misses.

## R1. User-facing strings

Script: `count_strings.cjs` (reads every `.ts` / `.tsx` with the TypeScript parser, no tests).
Output: `strings.txt`, `strings.json`. Files scanned: 2,428; files holding UI text: 879.

A string counts when it has a letter and reads like words. Kinds:

| Kind | Meaning |
|---|---|
| jsxText | text between tags |
| jsxAttr | a read attribute (`placeholder`, `title`, `label`, `aria-label` ...) |
| jsxExpr | a literal inside JSX braces, also the two sides of `a ? "X" : "Y"` |
| call | an argument of an alert, toast, `setError`-like call |
| prop | a `label:` / `title:` / `description:` ... value in an object (lists of constants) |
| apiError | `error:` / `message:` in an API route's answer |
| otherProse | any other sentence-like literal (logs, comments in data, test data, patient tables) |

"UI" below is jsxText + jsxAttr + jsxExpr + call + prop.

| App | jsxText | jsxAttr | jsxExpr | call | prop | UI | apiError |
|---|---|---|---|---|---|---|---|
| Web `apps/web` | 2,926 | 510 | 918 | 607 | 1,008 | 5,969 | 1,449 |
| Phone `apps/mobile/src` | 1,402 | 569 | 616 | 671 | 457 | 3,715 | 0 |
| Shared `packages/shared/src` | 0 | 0 | 0 | 0 | 476 | 476 | 0 |

Web, largest areas (UI strings):

| Area | UI | | Area | UI |
|---|---|---|---|---|
| `components/adminDashboard` | 2,788 | | `components/ui` | 122 |
| `components/patient-chart` | 890 | | `lib/fhir` | 94 |
| `components/user-profile` | 383 | | `components/telegram-patient` | 73 |
| `components/auth` | 282 | | `lib/demo` | 69 |
| `components/patient-dashboard` | 209 | | `app/setup` | 61 |
| `components/messages` | 154 | | `components/notifications` | 53 |
| `components/create-patient` | 138 | | `app/oidc` | 42 |

Web route groups hold little text themselves (`app/setup` 61, `app/oidc` 42, `app/auth` 30,
`app/app` 10, `app/go` 8); the text is in the component folders.

Phone, largest areas (UI strings):

| Area | UI | | Area | UI |
|---|---|---|---|---|
| `components/patient-chart` | 1,078 | | `components/messages` | 83 |
| `components/admin` | 890 | | `services` + `utils` | 152 |
| `screens/user-profile` | 435 | | `screens/settings` | 75 |
| `components` (top level) | 179 | | `viewModels` + `hooks` | 106 |
| `screens` (top level) | 131 | | `screens/messages` | 49 |
| `screens/signup` | 101 | | `screens/admin` | 46 |
| `components/create-patient` | 95 | | `components/notification-sheets` | 40 |

Shared: anesthesia 133, server-config 113, admin 80, legal-content 43, medications 20, visits 20.

What the count misses: one-word values kept in variables, text built by helper functions,
enum values printed as stored (R3), text in the database (R10), text in `.go`, `.py`, `.json`.
What it over-counts: a `prop` that is never shown; a few test-like data files.
The phone's `data` folder (5,968 sentence-like literals) is the bundled emergency manual. It
is reference content in English and is not counted as UI (see `questions.md` Q13).

## R2. The patient side today

Scripts: `patient_tables.cjs` → `patient_tables.txt`; `patient_side.py` → `patient_side.txt`.

- 25 hand-kept tables, 208 English strings, in 8 languages (English, Arabic, Farsi, Pashto,
  Turkish, Urdu, Spanish, French). Three tables have 4 languages. No German.
- 54 non-test files hold Arabic-script text, 544 literals.

| Strings | Languages | File |
|---|---|---|
| 55 | 8 | `packages/shared/src/medications/patient-rx-translations.ts` |
| 40 | 8 | `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts` |
| 36 | 8 | `apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts` |
| 14 | 4 | `apps/web/components/telegram-patient/aboutPage/NewPatientTranslations.ts` |
| 10 | 8 | `packages/shared/src/legal-content/templates/patient.ts` |
| 8 | 8 | `apps/web/components/telegram-patient/container/intake-form/confirmation/confirmation-drawer-translations.ts` |
| 7 | 8 | `apps/web/components/telegram-patient/container/access-denied-translations.ts` |
| 6 | 8 | `packages/shared/src/medications/prescription-message.ts` |
| 5 | 8 | `apps/web/utils/telegram/linkCodeMessages.ts` |
| 5 | 8 | `packages/shared/src/medications/cancellation.ts` |
| 4 | 8 | `packages/shared/src/patient-portal/texts/notices.ts` |
| 2 | 8 | `apps/mobile/src/components/patient-chart/messaging/TelegramLinkCode.tsx` |
| 2 | 8 | `apps/web/components/adminDashboard/sections/patient-intake/default-telegram-prompts.ts` |
| 2 | 8 | `apps/web/components/org/legalTranslations.ts` |
| 2 | 8 | `apps/web/components/org/patientFooterTranslations.ts` |
| 1 | 8 | `apps/web/components/patient-chart/telegram-messages/TelegramLinkCodeCard.tsx` |
| 1 | 8 | `apps/web/components/rxQrCode/PatientRxView.tsx` |
| 1 | 4 | `apps/web/components/telegram-patient/aboutPage/LanguagePopover.tsx` |
| 1 | 8 | `apps/web/utils/telegram/postRegistrationConfirmation.ts` |
| 1 | 8 | `apps/web/utils/telegram/registrationLinkMessage.ts` |
| 1 | 4 | `apps/web/utils/telegram/sendPatientDeletionMessage.ts` |
| 1 | 8 | `packages/shared/src/video-call/invite-message.ts` |
| 1 | 8 | `packages/shared/src/constants/languages.ts` (language names) |
| 1 | 8 | `packages/shared/src/org/types.ts` (the list itself) |
| 1 | 2 | `apps/web/app/api/translate/route.ts` (message translation, not part of this plan) |

- Language lists: `PATIENT_LANGUAGES`, `RTL_LANGUAGES`, `LANGUAGE_TAGS` in
  `packages/shared/src/org/types.ts`; a second set in `packages/shared/src/constants/languages.ts`;
  a third right-to-left list inside `packages/shared/src/medications/patient-rx-translations.ts`;
  a second tag list in `apps/web/lib/fhir/patient.ts`.
- Direction is already set from the language on three patient pages
  (`apps/web/app/patient-privacy/page.tsx`, the legal documents view, the intake confirmation).

What the count misses: a table shaped in a way the script does not know; patient text written
straight into a component (the prescription page has 38 UI strings outside its table).

## R3. Text built in ways that resist translation

Scripts: `count_strings.cjs` (first three rows), `count_layout.py` → `layout.txt` (formatting
rows), `count_server_text.py` → `server_text.txt` (stored values).

| What | Web | Phone | Shared | Sum |
|---|---|---|---|---|
| Template literal with words and values | 974 | 511 | 129 | 1,614 |
| JSX text mixed with `{values}` | 365 | 173 | 0 | 538 |
| Sentence joined with `+` | 55 | 46 | 15 | 116 |
| Plural by hand (`n === 1 ? … : …`, adding "s") | 69 | 36 | 8 | 113 |
| `toLocaleDateString` / `TimeString` / `String` calls | 116 | 54 | 6 | 176 |
| of those pinned to an `en-…` locale | 16 | 24 | 3 | 43 |
| of those with no locale (device or server decides) | 100 | 30 | 2 | 132 |
| `.toFixed(` | 18 | 26 | 0 | 44 |
| `parseFloat` / `Number(` on typed input | 163 | 37 | 7 | 207 |
| Upper or lower casing of text, capitalizing | 276 | 149 | 62 | 487 |
| Lists joined with `', '` | 148 | 74 | 30 | 252 |
| Month or day names written out | 11 | 22 | 11 | 44 |

Stored values printed as they are (web and phone together): 228 lines in 144 files show
`{x.status}`, `{x.priority}`, `{x.type}` and the like; 9 lines turn `_` into a space; 19
capitalize a stored value by hand.

What these miss: the patterns are regular expressions and the parser's simple shapes. A
sentence built across several lines or through a helper is not seen.

## R4. What pins English wording

Script: `count_tests.py` → `tests.txt`.

| Workspace | Test files | Files asserting English text | Find-by-text calls | `toContain('Sentence')` | `toBe/toEqual('Sentence')` |
|---|---|---|---|---|---|
| `apps/mobile` | 197 | 107 | 608 (in 36 files) | 33 | 252 |
| `apps/web` | 326 | 125 | 0 | 238 | 275 |
| `packages/shared` | 55 | 38 | 0 | 18 | 166 |
| `apps/cli` | 20 | 15 | 0 | 69 | 6 |
| Sum | 598 | 285 | 608 | 358 | 699 |

Web also renders components to HTML and reads the text in 15 test files (45 calls).

Guard tests that read the source or compare wording (17):

- Phone: `apps/mobile/src/config/__tests__/accountWords.guard.test.ts`,
  `apps/mobile/src/config/__tests__/accountWords.sent.test.tsx`,
  `apps/mobile/src/config/__tests__/clinicianWord.guard.test.ts`,
  `apps/mobile/src/config/__tests__/clinicianWord.stored.test.tsx`,
  `apps/mobile/src/db/__tests__/specialtySql.guard.test.ts`.
- Web: `apps/web/lib/accountWords.guard.test.ts`, `apps/web/lib/accountWords.writers.test.ts`,
  `apps/web/lib/clinicianWord.guard.test.ts`, `apps/web/lib/clinicianWord.stored.test.ts`,
  `apps/web/lib/patientWords.test.ts`, `apps/web/lib/providerKinds/label.guard.test.ts`,
  `apps/web/lib/specialties/readers.guard.test.ts`, `apps/web/lib/delivery/boundary.test.ts`,
  `apps/web/lib/demo/tryMediaBoundary.test.ts`, `apps/web/lib/portal/portalBoundary.test.ts`,
  `apps/web/lib/telegramBoundary.test.ts`,
  `apps/web/app/api/user/change-password/changePassword.test.ts`.
- Also: `apps/mobile/src/utils/__tests__/demoWizard.sameAsWeb.test.ts` (phone and web wording
  must be equal), `apps/web/app/api/clientRoutes.test.ts` (the api-scan: every route a client
  calls exists; it reads route strings from the source files).

Docs site: 178 pages, 195 `<Shot>` pictures (none with a quoted caption), 1,733 bold on-screen
labels (`**Save**`), 259 source references checked by `apps/docs/scripts/code-refs.mjs`.

Script `count_docs_mentions.sh` → `docs_mentions.txt`: 29 docs pages mention translation,
Arabic or right to left. The roadmap page lists three related items as "Being explored" (the
bot's welcome message per language, message translation beyond Arabic and English, legal
documents written in another language first). The marketing site has 2 files with Arabic
text in mock-ups.

Consequence for the design: English must stay in the source files and be what a test sees.
Any design that moves English into key files breaks most of the 285 files and all the guards.

## R5. Layout facts for right to left

Script: `count_layout.py` → `layout.txt`; `logical_css.cjs` → `logical_css.txt`.

Web (Tailwind 4, 1,610 files):

| Classes | Count | Files |
|---|---|---|
| `ml-` `mr-` `pl-` `pr-` | 755 | 197 |
| `left-` / `right-` position | 152 | 85 |
| `text-left` / `text-right` | 164 | 66 |
| `border-l` / `border-r` | 45 | 23 |
| rounded corners per side | 28 | 10 |
| `translate-x`, `origin-left/right` | 21 | 15 |
| slide in or out from a side | 15 | 5 |
| **physical, sum** | **1,180** | |
| `space-x-` / `divide-x-` (already logical in Tailwind 4) | 74 | 52 |
| logical classes (`ms-`, `pe-`, `text-start` ...) | 1 | 1 |
| `rtl:` / `ltr:` variants | 0 | 0 |
| inline `style` with left or right | 24 | 14 |
| `dir=` attributes | 42 | 16 |

By folder: adminDashboard 456, patient-chart 202, ui 156, user-profile 85, patient-dashboard 72.

The built stylesheet (252,994 bytes, 3,496 declarations) has 167 physical and 17 logical
declarations. The spike's CSS step rewrote 148 (145 properties, 3 text-align), kept 3 centring
offsets and 16 inside keyframes: 19 physical left on purpose. Size after: 253,892 bytes.

Icons that point (lucide): web 110 uses in 80 files, phone 79 uses in 62 files. Most are
`ExternalLink`, `ChevronRight`, `Send`, `ChevronLeft`, `ArrowLeft`, `ArrowRight`, `LogOut`.

Phone (React Native styles, 695 files):

| Style | Count | Files |
|---|---|---|
| `marginLeft` / `marginRight` | 140 | 85 |
| `paddingLeft` / `paddingRight` | 47 | 33 |
| `left:` / `right:` position | 201 | 73 |
| border left or right | 17 | 7 |
| corner radius per corner | 35 | 17 |
| `textAlign: 'left'` | 2 | 1 |
| `textAlign: 'right'` | 9 | 9 |
| `flexDirection: 'row'` | 882 | 227 |
| `translateX` / `scaleX` | 28 | 7 |
| horizontal scroll views and lists | 41 | 25 |
| logical (`marginStart` ...) | 1 | 1 |
| uses of `I18nManager` / `writingDirection` | 3 | 1 |

Rows are not sorted by "order matters": the script cannot tell. In right-to-left mode React
Native reverses every row, which is right for most (label then value, icon then text) and
wrong for the never-mirror list in `contract.md`.

Native projects:

- iOS: the project's `knownRegions` are `en` and `Base`; `Info.plist` has
  `CFBundleDevelopmentRegion` `en` and no `CFBundleLocalizations`. No `.lproj` folders.
- Android: `android:supportsRtl="true"` is set in the manifest. No `localeConfig`, no
  `values-ar` / `values-de` resource folders.

## R6. Merge pressure

Script: `merge_pressure.py` → `merge.txt`.

- 49 worktrees; 19 remote branches with commits not on `main` (dependency bot left out); 13 of
  them change app code.
- Of the 879 files holding UI text, those branches touch 160 (18%); 127 are touched by two or more.
- `main`, last 14 days: 1,513 commits; 591 of the 879 files changed at least once (67%).

| Branch | Ahead | Files | UI-text files touched |
|---|---|---|---|
| `origin/patient-portal` | 22 | 128 | 11 |
| `origin/pp-p4-settings` | 8 | 52 | 6 |
| `origin/pp-p8-change-record` | 7 | 36 | 5 |
| `origin/feat/2fa-recovery-port` | 56 | 115 | 19 |
| `origin/fix/broken-api-calls` | 19 | 76 | 31 |
| `origin/feat/2fa-recovery` | 45 | 622 | 120 |
| `origin/main-next` | 14 | 535 | 108 |

| Area | UI-text files | Touched by unmerged branches | Strings |
|---|---|---|---|
| `apps/web/components/adminDashboard` | 126 | 19 (15%) | 2,788 |
| `apps/mobile/src/components/patient-chart` | 106 | 7 (6%) | 1,078 |
| `apps/web/components/patient-chart` | 75 | 14 (18%) | 890 |
| `apps/mobile/src/components/admin` | 38 | 9 (23%) | 890 |
| `apps/web/components/auth` | 21 | 6 (28%) | 282 |
| `apps/web/components/create-patient` | 3 | 2 | 138 |

Quiet areas (no unmerged branch touches them): phone `screens/settings` (75 strings),
`screens/messages` (49), `screens/admin` (46), `components/form` (35), `components/calls` (31),
`screens/anesthesia` (29), `screens/forgot-password` (28); web `components/start-here` (33),
`components/nav` (25); shared `legal-content` (43), `anesthesia` (133).

Churn on `main` in 14 days (file changes / distinct files): adminDashboard 264 / 96,
`apps/web/lib` 234 / 72, phone patient-chart 213 / 64, web patient-chart 141 / 53.

What it misses: local branches never pushed; work in other worktrees not yet committed.

## R7. Server and browser split on the web

Script: `count_rsc.py` → `rsc.txt`.

- 1,620 `.ts` / `.tsx` files; 437 start with `'use client'`; none has `'use server'`.
- 41 page or layout files: 26 run on the server, 15 in the browser.
- UI strings in files with `'use client'`: 4,040. In files without it: 918 (server files, or
  files pulled in by a browser file).
- Ten server pages hold text themselves, 76 strings: `apps/web/app/oidc/login/page.tsx` 42,
  `apps/web/app/app/page.tsx` 10, `apps/web/app/auth/login/page.tsx` 8,
  `apps/web/app/go/[id]/page.tsx` 8, `apps/web/app/not-found.tsx` 3, and five with 1 each.

## R8. What the build-time marker finds

Script: `automark_repo.cjs` → `automark_repo.txt`. It runs the spike's marker over every real
source file in memory and writes nothing to the repository.

| App | Files | Files with marks | Marked | Unique messages | Words | Left for a hand mark | Parse failures |
|---|---|---|---|---|---|---|---|
| Web | 1,152 | 359 | 3,852 | 2,780 | 12,466 | 793 | 0 |
| Phone | 696 | 262 | 2,936 | 2,119 | 8,885 | 204 | 0 |
| Shared | 192 | 0 | 0 | 0 | 0 | 0 | 0 |

Left for a hand mark, by reason:

| Reason | Web | Phone |
|---|---|---|
| Words around an element (a link or bold inside a sentence) | 429 | 13 |
| Text next to a computed value | 186 | 81 |
| Template with a call or a sum inside | 170 | 96 |
| Plural by hand | 7 | 7 |
| Sentence joined with `+` | 1 | 7 |

Against R1: the marker covers 3,852 of 4,961 web strings in rendered places (about 78%) and
2,936 of 3,258 on the phone (about 90%). The `prop` kind (1,941 labels in lists of constants,
all of shared) is outside its reach by design and needs `msg()` by hand.

About 21,000 words in about 4,900 unique messages is the size of the first translation pass
for the staff screens, before the hand-marked rest.

What it misses: this ran as a parse check over the real files, in a small Next.js test app,
and in a bundle of the real phone app (`spike.md` S5, S9). It has not run inside the real web
app's build.

## R9. Server-made text

Script: `count_server_text.py` → `server_text.txt`.

| What | Count |
|---|---|
| API route files with text | 332 |
| `error:` / `message:` strings in answers | 1,449 |
| Answers that already carry a machine code | 0 |
| Client lines that read `.error` / `.message` off an answer | 519 in 245 files |
| Notification call sites on the server | 39 (24 + 10 + 1 + 4 by helper) |
| Literal `title:` / `message:` / `body:` in API routes | 439 |
| E-mail templates | 3 (`apps/web/utils/emails/`: forgot password, new user to admin, sign-up), 36 lines of HTML with text |
| Go bot (`apps/notifications-server`) sentence-like literals | 18 in 5 files |
| Staff bot texts in shared | 67 |
| Print call sites | 7 in 3 files (chart export, two anesthesia views) |
| Chart export view | 105 strings in 5 files |
| Prescription link page | 38 UI strings in 3 files |
| Demo and seed content (`apps/web/lib/demo`) | 69 labels, 173 other sentences in 18 files |

Largest API groups: admin 395, patient 250, auth 141, video-call 70, telegram-thread 70.

What it misses: which of the 519 client lines show the text to a person as it is, and which
only log it. That needs reading each one; Phase 5 starts with that list.

## R10. Where a language lives today

Read from the code, not counted.

| Who | Where | Notes |
|---|---|---|
| Patient | `patients.language`, free text up to 100 characters | set by the intake form; read through `toPatientLanguage()`, unknown means English |
| Staff | nothing | `users.languages` is the list of languages a person speaks (shown on profiles), not a UI choice |
| Staff settings | `user_settings` | reaches phones through four explicit column lists in `apps/powersync-server/config/sync-rules.yaml`; a new column there means a sync-rule change and a redeploy of the sync service |
| Organization | `organization_profile` | not synced; clients read it over `/api/org/profile`. No language field |
| Device | not read anywhere | |
| Message translation | its own map of English and Arabic | `apps/web/app/api/translate/route.ts`. The caller names the target (English for a patient's message, Arabic for a reply); the translation service detects the source from the text. It does not read `patients.language`. Separate from all of the above |

Text in the database that people read: specialty names (admin can edit), mission and hospital
names, legal documents per language with a "translation checked" mark, intake prompts per
language, note templates, anesthesia lists, everything typed into a chart.
