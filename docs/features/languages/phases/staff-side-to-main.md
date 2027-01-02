# Staff and patient languages to main: the plan (not done yet)

Replaces [groundwork-to-main.md](groundwork-to-main.md). Kyle, 2027-01-01: "Can we prepare the
German and Arabic language variants of the clinical side for main?", then his answers on the
board languages-main (2027-01-01):

1. **Everything goes to `main`**: staff screens, translations, the picker, German patient pages
   and the German legal texts (marked "not checked", board Q15/Q18). Only this branch's docs
   history stays here.
2. **On by default** on every server: German and Arabic are offered with the draft label
   without anyone setting anything. An operator can turn languages off.
3. English dates show the month by name (approved, Q12) and land with the rest.
4. 8-10 small PRs, one area each.
5. The lead merges each PR once CI passes and the English check passes (below).
6. Phone builds from `main` include German and Arabic (the D24 build lines go to `main`).
7. Nobody else works on the repo while this lands; big chart and anesthesia changes wait. Clashes
   come only from what is already on `main`.

Written on `lang-sync-main-3` (this branch with `main` 4ad3adcf taken). File lists and sizes are
from that tree against `main` 4ad3adcf. PRs 1 and 2 are built as branches
(`lang-main/1-facade`, `lang-main/2-marker-tool`), not opened.

## The switch

`UI_LANGUAGES` names the languages offered to staff, as codes.

| Value | After PR 10 (default on) | Before PR 10 |
|---|---|---|
| unset | `en,ar,de`: German and Arabic offered, with the draft label (Q3) | English only |
| `en` | **English only**: no marker at build, no catalog, no picker, no right-to-left step | English only |
| `en,de` or `en,ar` | English and the one named | English and the one named |

Where it is read, and what an operator sets to turn languages off:

| Place | Read | To turn languages off |
|---|---|---|
| Web server | at run time: the offer, the picker, the catalog route (`lib/i18n/offered.ts`) | `UI_LANGUAGES=en` in the server's environment (Coolify: the web app's variables) |
| Web build | at build: the marker (`next.config.mjs`), the right-to-left CSS step (`postcss.config.js`) | `UI_LANGUAGES=en` in the build's environment (or leave the image as is: the server's `en` hides the picker) |
| Phone bundle | at build: the marker, the build constant `__FIRSTLINE_UI_LANGUAGES__` | `UI_LANGUAGES=en` in the bundle step's environment; the D24 lines (`ios/.xcode.env`, `android/gradle.properties`) give `en,ar,de` only when the environment sets nothing |

Rules the PRs must keep:

- The web offers only languages both the build and the server have: PR 10 records the build's
  languages (as the phone already does) and the offer is the overlap. A server set to `en` on a
  build with languages shows English only; a build made with `en` never offers more.
- The phone offers what its bundle has **and** the server offers (as today on the branch).
- The default is one line in one place (`packages/shared/i18n-tools/setting.cjs` and
  `offeredLanguages()` in `i18n/core.ts`, held equal by a test). PR 10 changes that line.
- Patient languages keep their own controls: the admin switches of D23 (each draft patient
  language, on by default) and `PATIENT_DRAFT_LANGUAGES`. `UI_LANGUAGES` does not touch them.
- The registry row (`server-config/registry.ts`, shown to admins) comes with PR 10 and says:
  on by default, `en` turns it off.

## The English check

What the lead checks before merging each PR, with the switch as that PR leaves it: an
English-speaking user's screens on `main + PR` equal `main`'s, apart from these approved changes:

| Approved change | Comes with |
|---|---|
| Dates show the month by name ("4 Mar 2026") on staff screens and in exports (Q12; `english-dates.md`) | PR 8 |
| The display formats card in the person's settings, web and phone (D21) | PR 8 |
| German in the patient language menus (D23) | PR 9 |
| The machine-translation line on draft patient languages (D23) | PR 9 |
| The language picker (web settings, phone Settings row) | PR 10 |

Anything else is a fault. Not visible and so allowed: `<bdi>` and `dir`/`lang` attributes,
`ml-`/`mr-` written as `ms-`/`me-`, extra script chunks. How it is checked:

1. Scratch database on 5621, migrated and seeded with made-up data.
2. `main` and `main + PR` built in the same folder; sha256 of every built file; module by module
   if chunks regroup.
3. Both served; the same 85 pages and answers fetched; text and tags compared.
4. The staff screens that fetch their data in the browser (chart, admin, profile) opened with the
   same session on both, `innerText` compared line by line.
5. Phone: `rock bundle --minify false` on both, modules compared by name; screens that change get
   a jest snapshot of their text.
6. Shared and web suites, web db tests, phone jest and types, web types.

## The PRs, in order

Each from `main`, one area, proven before the next. Sizes count generated files (the migration
snapshot, the list of texts, the catalogs). "Main since" counts files that `main` changed after
4ad3adcf (origin/main cf38a38b, 9 commits): the only source of clashes (answer 7).

| # | PR | Files | Lines | Main since | English on `main` |
|---|---|---|---|---|---|
| 1 | Facade, English only (built: `lang-main/1-facade`) | 17 | +1916 −2 | 0 | same (proven) |
| 2 | Marker, loader and tool, wired off (built: `lang-main/2-marker-tool`) | 22 | +4505 −1 | 0 | same (proven) |
| 3 | Shared package: readers, labels, record words | 37 | +2397 −348 | 0 | same |
| 4 | Web, clinical screens (chart, visits, anesthesia, my cases, messages) | 66 | +969 −414 | 0 | same |
| 5 | Web, the rest (admin, profile, sign-in, settings, layout) | 106 | +2144 −186 | 0 | same |
| 6 | Phone, clinical screens (chart, visits, anesthesia, my cases) | 69 | +1097 −462 | 15 | same |
| 7 | Phone, the rest (admin, settings, sign-up, profile) | 99 | +3396 −231 | 0 | same |
| 8 | Display formats and dates by month name (D21, Q12), migration | 29 | +26571 −9 | 0 | dates by month name, formats card |
| 9 | Patient side: German pages, German legal texts, draft line (D23) | 52 | +2189 −99 | 0 | German in patient menus, draft line |
| 10 | Translations, picker, right to left, phone build lines, guards; **default on** | 49 | +33335 −0 | 0 | the picker |

Notes per PR:

- **1.** The facade (`t`, `msg`, `plural`, `<T>`, `<Clinical>`), the printing helpers and the
  display formats. Nothing imports it. Month names come from main's `patient-utils/monthNames.ts`.
- **2.** The marker and the tool, no catalogs. The builds add the marker only when
  `UI_LANGUAGES` names more than English (off until PR 10). On main's tree the tool finds 5,665
  English texts (`extract --dry-run`) and writes nothing.
- **3.** Main's `readTypedNumber` (#68) stays the one reader; this adds `typedNumberHelp` (main's
  sentence in the reader's language, exactly `plainNumberHelp` without one), reading past
  direction marks, record words and label lists. English: a number pasted with invisible
  direction marks is read instead of refused (say it in the PR; not a screen change).
- **4-7.** Value holders and hand marks, one app half each. In English text and layout stay the
  same. PR 6 meets 15 phone anesthesia files `main` changed after 4ad3adcf: rebase it on the
  newest `main` first (main's behaviour wins, marks on top).
- **8.** Number and date format settings (`time_format` is main's), English dates by month name,
  migration 0117 made with `drizzle-kit generate` and the baseline script; make it again if `main`
  adds a migration first.
- **9.** Every German entry of the patient text tables, the German legal texts marked "not
  checked" (Q15/Q18), the machine-translation line and the admin switches of D23, the consent's
  draft flag (`patient_consents.draft_text`; its column, like the other new columns, comes with PR 8's migration).
- **10.** `catalogs/source.jsonl`, `ar.json`, `de.json`, `review/*`; the picker and the offer
  (web provider, catalog route, profile field; phone Settings row); the phone's right-to-left
  start and the web's right-to-left CSS; the D24 phone build lines (`ios/.xcode.env`,
  `android/gradle.properties`, `android/app/build.gradle`, `deploy-ios.yml`; the Gradle part was
  never run here); the guards that need every mark in place; the registry row; then the one-line
  default change. Last, after 1-9 are on `main` and proven. If it reads too big, the default
  change can be its own two-line PR 11.

Every file, per PR, is listed at the end of this page.

## Risks

- **PR 10 turns it on everywhere.** Every server gets the picker and, for Arabic readers, a
  right-to-left layout on its next update. The release notes must say how to turn it off
  (`UI_LANGUAGES=en`).
- **Sizes of 5 and 7** (106 and 99 files, small changes each): split by folder if asked.
- **The root layout.** PR 10 adds the provider to the root layout, which adds to the root chunk
  even where a server sets `en`. Measure and state it in PR 10.
- **Migration number** (PR 8): 0117 today. An open PR (#144) also uses 0117; if it lands first,
  make PR 8's migration again.
- **Phone builds** (PR 10): the TestFlight build after PR 10 is the first from `main` with the
  languages; check it on a device before release (no device builds were run for this plan).

## Questions for Kyle (defaults taken)

1. Web image: built with the default (languages in), so a server turns them off only at run time
   (`UI_LANGUAGES=en` hides the picker; the marked bundle stays)? Default: yes.
2. PR 10 as one PR, or the default flip split off as PR 11? Default: one PR.

## Files per PR

### PR 1: Facade, English only (built: `lang-main/1-facade`)

- `packages/shared/package.json` (+20 −2)
- `packages/shared/src/i18n/auto.server.ts` (+36 −0)
- `packages/shared/src/i18n/auto.ts` (+49 −0)
- `packages/shared/src/i18n/core.ts` (+326 −0)
- `packages/shared/src/i18n/dates.ts` (+220 −0)
- `packages/shared/src/i18n/engine.test.ts` (+120 −0)
- `packages/shared/src/i18n/engine.ts` (+252 −0)
- `packages/shared/src/i18n/facade.test.ts` (+345 −0)
- `packages/shared/src/i18n/formatLabels.ts` (+29 −0)
- `packages/shared/src/i18n/formats.ts` (+121 −0)
- `packages/shared/src/i18n/index.ts` (+80 −0)
- `packages/shared/src/i18n/numbers.ts` (+75 −0)
- `packages/shared/src/i18n/pluralRules.ts` (+34 −0)
- `packages/shared/src/i18n/react.ts` (+68 −0)
- `packages/shared/src/i18n/rich.ts` (+118 −0)
- `packages/shared/src/i18n/shown.ts` (+14 −0)
- `pnpm-lock.yaml` (+9 −0)

### PR 2: Marker, loader and tool, wired off (built: `lang-main/2-marker-tool`)

- `apps/mobile/rspack.config.mjs` (+42 −0)
- `apps/web/lib/server-config/registry.test.ts` (+3 −0)
- `apps/web/next.config.mjs` (+23 −0)
- `packages/shared/i18n-tools/automark-loader.cjs` (+25 −0)
- `packages/shared/i18n-tools/automark.cjs` (+734 −0)
- `packages/shared/i18n-tools/checks.cjs` (+117 −0)
- `packages/shared/i18n-tools/classify.cjs` (+106 −0)
- `packages/shared/i18n-tools/cli.cjs` (+265 −0)
- `packages/shared/i18n-tools/csv.cjs` (+190 −0)
- `packages/shared/i18n-tools/english.cjs` (+130 −0)
- `packages/shared/i18n-tools/formatCalls.cjs` (+108 −0)
- `packages/shared/i18n-tools/glossary.cjs` (+196 −0)
- `packages/shared/i18n-tools/repo.cjs` (+145 −0)
- `packages/shared/i18n-tools/returned.cjs` (+277 −0)
- `packages/shared/i18n-tools/rows.cjs` (+429 −0)
- `packages/shared/i18n-tools/setting.cjs` (+28 −0)
- `packages/shared/i18n-tools/sources.cjs` (+253 −0)
- `packages/shared/i18n-tools/storedValues.cjs` (+561 −0)
- `packages/shared/i18n-tools/tables.cjs` (+137 −0)
- `packages/shared/package.json` (+4 −1)
- `packages/shared/src/i18n/automark.test.ts` (+451 −0)
- `packages/shared/src/i18n/glossary.csv` (+281 −0)

### PR 3: Shared package: readers, labels, record words

- `packages/shared/src/anesthesia/caseShape.ts` (+8 −6)
- `packages/shared/src/anesthesia/catalog.ts` (+9 −6)
- `packages/shared/src/anesthesia/checklist.ts` (+5 −2)
- `packages/shared/src/anesthesia/clock.duration.test.ts` (+30 −0)
- `packages/shared/src/anesthesia/clock.ts` (+22 −9)
- `packages/shared/src/anesthesia/forms.ts` (+22 −15)
- `packages/shared/src/anesthesia/grid.ts` (+16 −7)
- `packages/shared/src/anesthesia/index.ts` (+1 −0)
- `packages/shared/src/anesthesia/localAnestheticLimits.ts` (+50 −25)
- `packages/shared/src/anesthesia/missing.ts` (+32 −17)
- `packages/shared/src/anesthesia/reader.test.ts` (+202 −0)
- `packages/shared/src/anesthesia/reader.ts` (+198 −0)
- `packages/shared/src/anesthesia/reminders.ts` (+6 −3)
- `packages/shared/src/anesthesia/rounds.ts` (+26 −18)
- `packages/shared/src/anesthesia/setup.ts` (+13 −9)
- `packages/shared/src/anesthesia/summary.ts` (+74 −46)
- `packages/shared/src/anesthesia/typedNumbers.test.ts` (+77 −0)
- `packages/shared/src/anesthesia/webAssessment.ts` (+53 −26)
- `packages/shared/src/anesthesia/webRecord.ts` (+91 −55)
- `packages/shared/src/calls/utils.ts` (+18 −10)
- `packages/shared/src/constants/index.ts` (+1 −0)
- `packages/shared/src/constants/languages.ts` (+88 −9)
- `packages/shared/src/i18n/formats.test.ts` (+272 −0)
- `packages/shared/src/i18n/numbers.cases.ts` (+93 −0)
- `packages/shared/src/i18n/numbers.test.ts` (+206 −0)
- `packages/shared/src/medications/prescription-feedback.ts` (+55 −30)
- `packages/shared/src/medications/reader.test.ts` (+201 −0)
- `packages/shared/src/medications/utils.ts` (+57 −23)
- `packages/shared/src/messaging/channels.test.ts` (+59 −0)
- `packages/shared/src/messaging/channels.ts` (+45 −0)
- `packages/shared/src/messaging/index.ts` (+5 −0)
- `packages/shared/src/messaging/reader.ts` (+31 −0)
- `packages/shared/src/org/germanPatientLanguage.test.ts` (+190 −0)
- `packages/shared/src/org/types.ts` (+70 −6)
- `packages/shared/src/patient-utils/formatting.ts` (+28 −17)
- `packages/shared/src/visits/typedNumber.ts` (+17 −1)
- `packages/shared/src/visits/units.ts` (+26 −8)

### PR 4: Web, clinical screens (chart, visits, anesthesia, my cases, messages)

- `apps/web/app/patient-dashboard/page.tsx` (+2 −0)
- `apps/web/components/anesthesia-list/RequestLine.tsx` (+2 −1)
- `apps/web/components/create-patient/CreatePatientForm.tsx` (+7 −6)
- `apps/web/components/messages/CallSummaryMessage.tsx` (+3 −2)
- `apps/web/components/messages/InternalMessageList.tsx` (+2 −1)
- `apps/web/components/messages/MessagesView.tsx` (+7 −4)
- `apps/web/components/messages/PatientSearchDialog.tsx` (+2 −1)
- `apps/web/components/my-cases/PlannerTools.tsx` (+2 −1)
- `apps/web/components/patient-chart/Medications/MedicationsView.tsx` (+24 −15)
- `apps/web/components/patient-chart/Medications/med/MedOrderView.tsx` (+2 −1)
- `apps/web/components/patient-chart/Medications/med/MedOrderViewModel.ts` (+5 −1)
- `apps/web/components/patient-chart/Medications/previous/PreviousMedicationsView.tsx` (+25 −16)
- `apps/web/components/patient-chart/Medications/rx/CancelPrescriptionDialog.tsx` (+4 −4)
- `apps/web/components/patient-chart/Medications/rx/RXOrderView.tsx` (+2 −1)
- `apps/web/components/patient-chart/Medications/rx/RxOrderDrawerView.test.ts` (+2 −1)
- `apps/web/components/patient-chart/Medications/rx/RxOrderDrawerView.tsx` (+32 −18)
- `apps/web/components/patient-chart/Medications/rx/RxOrderDrawerViewModel.ts` (+18 −14)
- `apps/web/components/patient-chart/PatientNotes/CombinedNotesView.tsx` (+2 −1)
- `apps/web/components/patient-chart/PatientNotes/forms/BlankNoteView.tsx` (+2 −1)
- `apps/web/components/patient-chart/PatientNotes/forms/ProcedureNoteView.tsx` (+2 −1)
- `apps/web/components/patient-chart/PatientNotes/forms/SubjectiveNoteView.tsx` (+2 −1)
- `apps/web/components/patient-chart/PatientNotes/previous/PreviousNotesView.tsx` (+7 −6)
- `apps/web/components/patient-chart/PatientViewModel.tsx` (+17 −12)
- `apps/web/components/patient-chart/anesthesia/AnesthesiaCaseView.tsx` (+20 −6)
- `apps/web/components/patient-chart/anesthesia/AnesthesiaPageGrid.tsx` (+21 −9)
- `apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx` (+7 −0)
- `apps/web/components/patient-chart/anesthesia/AnesthesiaSectionView.tsx` (+8 −3)
- `apps/web/components/patient-chart/anesthesia/AssessmentCard.tsx` (+18 −5)
- `apps/web/components/patient-chart/anesthesia/AssessmentForm.tsx` (+18 −14)
- `apps/web/components/patient-chart/anesthesia/BetaBadge.tsx` (+9 −5)
- `apps/web/components/patient-chart/anesthesia/CaseRecordView.tsx` (+79 −34)
- `apps/web/components/patient-chart/anesthesia/ClearanceMarks.tsx` (+39 −13)
- `apps/web/components/patient-chart/care-team/CareTeamModal.tsx` (+5 −4)
- `apps/web/components/patient-chart/clinical-lists/ClinicalListSectionView.tsx` (+10 −4)
- `apps/web/components/patient-chart/clinical-lists/ClinicalListSectionViewModel.ts` (+2 −2)
- `apps/web/components/patient-chart/clinical-lists/ListItemFormView.tsx` (+4 −3)
- `apps/web/components/patient-chart/export/AdvancedExportOptions.tsx` (+4 −3)
- `apps/web/components/patient-chart/export/ExportChartDialog.tsx` (+5 −2)
- `apps/web/components/patient-chart/export/ExportPatientChartView.languages.test.ts` (+195 −0)
- `apps/web/components/patient-chart/export/ExportPatientChartView.test.ts` (+3 −2)
- `apps/web/components/patient-chart/export/ExportPatientChartView.tsx` (+60 −49)
- `apps/web/components/patient-chart/patient-info/PatientConsentLine.tsx` (+2 −1)
- `apps/web/components/patient-chart/patient-info/PatientInfoView.tsx` (+10 −7)
- `apps/web/components/patient-chart/telegram-messages/TelegramLinkCodeCard.tsx` (+3 −2)
- `apps/web/components/patient-chart/telegram-messages/view/MessageList.tsx` (+2 −1)
- `apps/web/components/patient-chart/videocall/CallHistoryList.tsx` (+3 −1)
- `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts` (+40 −0)
- `apps/web/components/patient-chart/visits/LatestVitalsCard.tsx` (+8 −5)
- `apps/web/components/patient-chart/visits/MeasureFormView.tsx` (+28 −22)
- `apps/web/components/patient-chart/visits/UndoBanner.tsx` (+2 −1)
- `apps/web/components/patient-chart/visits/VisitFormView.tsx` (+3 −2)
- `apps/web/components/patient-chart/visits/VisitLinks.tsx` (+6 −4)
- `apps/web/components/patient-chart/visits/VisitsSectionView.tsx` (+69 −31)
- `apps/web/components/patient-chart/visits/visitsHelpers.ts` (+66 −36)
- `apps/web/components/patient-dashboard/DashboardView.tsx` (+6 −5)
- `apps/web/components/patient-dashboard/FilterBar.tsx` (+2 −1)
- `apps/web/components/patient-dashboard/cells/FollowUpDateCell.tsx` (+2 −1)
- `apps/web/components/patient-dashboard/filters/CareTeamScopeToggle.tsx` (+2 −1)
- `apps/web/components/patient-dashboard/filters/FilterSheet.tsx` (+3 −2)
- `apps/web/components/patient-dashboard/filters/MobilePrioritySelect.tsx` (+2 −1)
- `apps/web/components/patient-dashboard/filters/MobileStatusSelect.tsx` (+2 −1)
- `apps/web/components/patient-dashboard/filters/PriorityDropdown.tsx` (+3 −2)
- `apps/web/components/patient-dashboard/filters/ResultCount.tsx` (+4 −2)
- `apps/web/components/patient-dashboard/filters/StatusDropdown.tsx` (+3 −2)
- `apps/web/components/patient-dashboard/filters/ViewModeTabs.tsx` (+2 −1)
- `apps/web/components/patient-dashboard/utils/column-definitions.tsx` (+16 −15)

### PR 5: Web, the rest (admin, profile, sign-in, settings, layout)

- `apps/web/app/ClientLayout.tsx` (+52 −2)
- `apps/web/app/api/admin/GET/org-profile/route.ts` (+3 −0)
- `apps/web/app/api/admin/GET/setup-checklist/route.ts` (+2 −1)
- `apps/web/app/api/admin/POST/setup-checklist/route.ts` (+2 −1)
- `apps/web/app/api/telegram-thread/new-thread/route.ts` (+3 −2)
- `apps/web/app/api/user/[id]/route.ts` (+3 −3)
- `apps/web/app/app/page.tsx` (+4 −1)
- `apps/web/app/auth/login/page.tsx` (+2 −1)
- `apps/web/app/auth/signup-success/page.tsx` (+2 −2)
- `apps/web/app/create-patient/page.jsx` (+4 −2)
- `apps/web/app/go/[id]/page.tsx` (+2 −0)
- `apps/web/app/layout.tsx` (+12 −1)
- `apps/web/app/messages/[id]/page.tsx` (+2 −0)
- `apps/web/app/not-found.tsx` (+5 −1)
- `apps/web/components/adminDashboard/AdminDashboardView.tsx` (+11 −6)
- `apps/web/components/adminDashboard/MedicalLicenseModal.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/admin-management/AdminManagementView.test.ts` (+4 −1)
- `apps/web/components/adminDashboard/sections/admin-management/AdminManagementView.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/beta-features/anesthesia/LimitTableCard.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/care-team-conflicts/CareTeamConflictsView.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/data-exchange/SendPanel.tsx` (+4 −1)
- `apps/web/components/adminDashboard/sections/denied-users/DeniedDoctorsTriageEvacView.tsx` (+4 −2)
- `apps/web/components/adminDashboard/sections/existing-users/ExistingDoctorsTriageEvacView.tsx` (+6 −3)
- `apps/web/components/adminDashboard/sections/existing-users/UserEditLogsViewModel.ts` (+2 −1)
- `apps/web/components/adminDashboard/sections/forgot-password/ForgotPasswordView.tsx` (+3 −2)
- `apps/web/components/adminDashboard/sections/image-storage/ImageStorageView.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/med-orders/MedOrdersView.tsx` (+16 −10)
- `apps/web/components/adminDashboard/sections/medgemma/MedGemmaAdminView.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/mission-requests/MissionRequestsView.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx` (+6 −4)
- `apps/web/components/adminDashboard/sections/new-signups/NewSignupsView.tsx` (+3 −2)
- `apps/web/components/adminDashboard/sections/notifications/PreviousNotificationsTable.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/organization/LegalDocumentsView.tsx` (+7 −6)
- `apps/web/components/adminDashboard/sections/organization/OrganizationProfileView.tsx` (+6 −1)
- `apps/web/components/adminDashboard/sections/patient-intake/PatientIntakeView.tsx` (+10 −2)
- `apps/web/components/adminDashboard/sections/powersync/ClientIssuesViewer.tsx` (+7 −4)
- `apps/web/components/adminDashboard/sections/powersync/ReplicationTab.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/profile-update-requests/ProfileUpdateRequestsView.tsx` (+3 −2)
- `apps/web/components/adminDashboard/sections/server-setup/VersionCard.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/staff-bot/StaffBotAdminView.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/translation-service/TranslationServiceView.tsx` (+2 −1)
- `apps/web/components/adminDashboard/sections/user-creation/AdminUserCreationView.tsx` (+4 −3)
- `apps/web/components/adminDashboard/sections/user-feedback/UserFeedbackView.tsx` (+3 −2)
- `apps/web/components/adminDashboard/setup-checklist/SetupChecklistView.tsx` (+10 −5)
- `apps/web/components/adminDashboard/shared/AdminSectionNav.tsx` (+4 −3)
- `apps/web/components/adminDashboard/shared/ExpandableSection.tsx` (+2 −1)
- `apps/web/components/adminDashboard/shared/PendingAdminCreatedUsers.tsx` (+6 −3)
- `apps/web/components/adminDashboard/shared/adminCreatedUsers.tsx` (+6 −3)
- `apps/web/components/auth/signup/1UserTypeForm.tsx` (+2 −1)
- `apps/web/components/auth/signup/policy-and-terms/TermsAgreementDrawer.tsx` (+2 −1)
- `apps/web/components/form/DatePickerFormField.tsx` (+2 −1)
- `apps/web/components/form/PhoneFormField.tsx` (+3 −1)
- `apps/web/components/home/Home.tsx` (+11 −9)
- `apps/web/components/hooks/useToast.tsx` (+7 −2)
- `apps/web/components/i18n/ClinicalRow.tsx` (+25 −0)
- `apps/web/components/i18n/FormatsProvider.tsx` (+33 −0)
- `apps/web/components/i18n/RecordText.test.ts` (+34 −0)
- `apps/web/components/i18n/RecordText.tsx` (+41 −0)
- `apps/web/components/notification-modals/AdminNotificationModal.tsx` (+2 −1)
- `apps/web/components/notifications/AdminNotificationsView.tsx` (+2 −1)
- `apps/web/components/notifications/NotificationToast.tsx` (+2 −1)
- `apps/web/components/notifications/NotificationsView.tsx` (+12 −11)
- `apps/web/components/notifications/UnassignedSpecialtyPatientModal.tsx` (+2 −2)
- `apps/web/components/ui/Table/DesktopTable.tsx` (+2 −1)
- `apps/web/components/ui/Table/MobilePatientDashboardTable.tsx` (+3 −2)
- `apps/web/components/ui/Table/TableHeader.tsx` (+4 −3)
- `apps/web/components/ui/bottom-menu.tsx` (+7 −6)
- `apps/web/components/ui/toast.tsx` (+7 −2)
- `apps/web/components/units/MeasureEntryField.tsx` (+3 −2)
- `apps/web/components/units/MeasureValue.tsx` (+17 −3)
- `apps/web/components/user-profile/MyFeedbackList.tsx` (+3 −1)
- `apps/web/components/user-profile/PasskeyManagement.tsx` (+3 −1)
- `apps/web/components/user-profile/PendingChangeIndicator.tsx` (+2 −1)
- `apps/web/components/user-profile/ProfileFields.tsx` (+2 −2)
- `apps/web/components/user-profile/settings/UserSettingsView.tsx` (+4 −0)
- `apps/web/components/user-profile/settings/UserSettingsViewModel.ts` (+3 −0)
- `apps/web/components/user-profile/settings/view/LanguageSetting.tsx` (+33 −0)
- `apps/web/data/languages.enum.ts` (+3 −0)
- `apps/web/lib/accountWords.allow.ts` (+1 −0)
- `apps/web/lib/admin/setupChecklist.languages.test.ts` (+62 −0)
- `apps/web/lib/admin/setupChecklist.ts` (+38 −27)
- `apps/web/lib/admin/setupChecklistReader.ts` (+19 −0)
- `apps/web/lib/auth.ts` (+3 −3)
- `apps/web/lib/browserProtection/responseHeaders.guard.test.ts` (+1 −0)
- `apps/web/lib/browserProtection/responseHeaders.ts` (+4 −1)
- `apps/web/lib/clinicianWord.allow.ts` (+1 −0)
- `apps/web/lib/i18n/facade.render.test.ts` (+123 −0)
- `apps/web/lib/i18n/labels.test.ts` (+166 −0)
- `apps/web/lib/i18n/labels.ts` (+372 −0)
- `apps/web/lib/i18n/languages.test.ts` (+189 −0)
- `apps/web/lib/i18n/languages.ts` (+140 −0)
- `apps/web/lib/i18n/removeTitles.test.ts` (+21 −0)
- `apps/web/lib/i18n/rtlCss.test.ts` (+96 −0)
- `apps/web/lib/i18n/rtlCss.ts` (+84 −0)
- `apps/web/lib/i18n/tableHeaders.ts` (+118 −0)
- `apps/web/lib/i18n/webDates.test.ts` (+65 −0)
- `apps/web/lib/i18n/webNumbers.test.ts` (+48 −0)
- `apps/web/lib/patients/dobDisplay.ts` (+12 −0)
- `apps/web/lib/routeCallers.allow.ts` (+1 −0)
- `apps/web/lib/storage/fileResponse.guard.test.ts` (+1 −0)
- `apps/web/package.json` (+1 −0)
- `apps/web/stores/useLanguageStore.ts` (+20 −1)
- `apps/web/utils/telegram/linkCodeMessages.ts` (+13 −0)
- `apps/web/utils/telegram/postRegistrationConfirmation.ts` (+7 −1)
- `apps/web/utils/telegram/registrationLinkMessage.ts` (+4 −0)
- `apps/web/utils/telegram/sendPatientDeletionMessage.ts` (+9 −2)

### PR 6: Phone, clinical screens (chart, visits, anesthesia, my cases)

- `apps/mobile/src/components/patient-chart/PatientChartBottomBar.tsx` (+3 −2)
- `apps/mobile/src/components/patient-chart/PatientChartDashboardView.tsx` (+19 −13)
- `apps/mobile/src/components/patient-chart/PatientChartView.tsx` (+35 −13)
- `apps/mobile/src/components/patient-chart/__tests__/missingDateOfBirth.test.tsx` (+2 −1)
- `apps/mobile/src/components/patient-chart/anesthesia/AfterView.tsx` (+10 −7)
- `apps/mobile/src/components/patient-chart/anesthesia/AnesthesiaChartEntry.tsx` (+2 −1)
- `apps/mobile/src/components/patient-chart/anesthesia/CaseHeader.tsx` (+8 −4)
- `apps/mobile/src/components/patient-chart/anesthesia/ChartingParts.tsx` (+2 −1)
- `apps/mobile/src/components/patient-chart/anesthesia/ChecklistPanel.tsx` (+13 −10)
- `apps/mobile/src/components/patient-chart/anesthesia/ControlledDrugPanel.tsx` (+8 −5)
- `apps/mobile/src/components/patient-chart/anesthesia/DosePanel.tsx` (+36 −15)
- `apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx` (+3 −2)
- `apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualViewer.tsx` (+10 −9)
- `apps/mobile/src/components/patient-chart/anesthesia/FluidNotePanels.tsx` (+20 −6)
- `apps/mobile/src/components/patient-chart/anesthesia/KeyboardForm.tsx` (+8 −4)
- `apps/mobile/src/components/patient-chart/anesthesia/LimitCheck.tsx` (+13 −11)
- `apps/mobile/src/components/patient-chart/anesthesia/LimitsView.tsx` (+14 −16)
- `apps/mobile/src/components/patient-chart/anesthesia/NowView.tsx` (+34 −14)
- `apps/mobile/src/components/patient-chart/anesthesia/PageView.tsx` (+51 −10)
- `apps/mobile/src/components/patient-chart/anesthesia/RoundPanel.tsx` (+31 −7)
- `apps/mobile/src/components/patient-chart/anesthesia/StartCaseView.tsx` (+36 −22)
- `apps/mobile/src/components/patient-chart/anesthesia/SummaryView.tsx` (+40 −21)
- `apps/mobile/src/components/patient-chart/anesthesia/WatcherView.tsx` (+27 −7)
- `apps/mobile/src/components/patient-chart/anesthesia/parts.tsx` (+11 −7)
- `apps/mobile/src/components/patient-chart/clinical-lists/ClinicalListSectionView.tsx` (+7 −5)
- `apps/mobile/src/components/patient-chart/clinical-lists/ClinicalListsView.tsx` (+3 −2)
- `apps/mobile/src/components/patient-chart/clinical-lists/ListItemFormSheet.tsx` (+10 −7)
- `apps/mobile/src/components/patient-chart/clinical-lists/ListItemRowView.tsx` (+2 −1)
- `apps/mobile/src/components/patient-chart/clinical-lists/__tests__/clinicalListsLogic.test.ts` (+5 −0)
- `apps/mobile/src/components/patient-chart/clinical-lists/clinicalListsLogic.ts` (+6 −4)
- `apps/mobile/src/components/patient-chart/clinical-lists/listWords.ts` (+51 −0)
- `apps/mobile/src/components/patient-chart/clinical-lists/useClinicalListsViewModel.ts` (+14 −8)
- `apps/mobile/src/components/patient-chart/medications/MedOrderCreationSheet.tsx` (+6 −2)
- `apps/mobile/src/components/patient-chart/medications/MedicationCard.tsx` (+5 −3)
- `apps/mobile/src/components/patient-chart/medications/RxOrderCreationSheet.tsx` (+12 −3)
- `apps/mobile/src/components/patient-chart/messaging/TelegramLinkCode.tsx` (+3 −0)
- `apps/mobile/src/components/patient-chart/messaging/TelegramMessagingView.tsx` (+4 −4)
- `apps/mobile/src/components/patient-chart/messaging/components/MessageBubble.tsx` (+2 −1)
- `apps/mobile/src/components/patient-chart/messaging/components/TelegramMessageInput.tsx` (+4 −2)
- `apps/mobile/src/components/patient-chart/notes/EditHistoryAccordion.tsx` (+3 −2)
- `apps/mobile/src/components/patient-chart/notes/NoteCreationSheet.tsx` (+2 −1)
- `apps/mobile/src/components/patient-chart/patient-info/PatientInfoView.tsx` (+15 −13)
- `apps/mobile/src/components/patient-chart/visits/VisitCard.tsx` (+10 −8)
- `apps/mobile/src/components/patient-chart/visits/VisitsView.tsx` (+3 −2)
- `apps/mobile/src/components/patient-chart/visits/VitalsFormSheet.tsx` (+15 −8)
- `apps/mobile/src/components/patient-chart/visits/__tests__/useVisitsViewModel.test.tsx` (+3 −1)
- `apps/mobile/src/components/patient-chart/visits/__tests__/visitPicker.test.ts` (+3 −2)
- `apps/mobile/src/components/patient-chart/visits/__tests__/visitsLogic.test.ts` (+2 −1)
- `apps/mobile/src/components/patient-chart/visits/useVisitsViewModel.ts` (+27 −19)
- `apps/mobile/src/components/patient-chart/visits/visitPicker.ts` (+8 −6)
- `apps/mobile/src/components/patient-chart/visits/visitsLogic.ts` (+45 −21)
- `apps/mobile/src/components/units/MeasureEntryField.tsx` (+3 −1)
- `apps/mobile/src/screens/anesthesia/AnesthesiaCaseScreen.tsx` (+18 −13)
- `apps/mobile/src/screens/anesthesia/AnesthesiaCasesScreen.tsx` (+8 −5)
- `apps/mobile/src/screens/anesthesia/AnesthesiaLimitsScreen.tsx` (+2 −1)
- `apps/mobile/src/screens/anesthesia/anesthesiaScreen.tsx` (+2 −1)
- `apps/mobile/src/screens/patient-dashboard/PatientDashboardScreenView.tsx` (+10 −6)
- `apps/mobile/src/utils/anesthesia/after.ts` (+38 −14)
- `apps/mobile/src/utils/anesthesia/chartFacts.ts` (+24 −7)
- `apps/mobile/src/utils/anesthesia/charting.ts` (+18 −10)
- `apps/mobile/src/utils/anesthesia/controlledDrugs.ts` (+24 −18)
- `apps/mobile/src/utils/anesthesia/limitChoice.ts` (+8 −4)
- `apps/mobile/src/utils/anesthesia/limitGaps.ts` (+12 −7)
- `apps/mobile/src/utils/anesthesia/reader.ts` (+103 −0)
- `apps/mobile/src/utils/anesthesia/recordView.ts` (+42 −12)
- `apps/mobile/src/utils/anesthesia/running.ts` (+19 −11)
- `apps/mobile/src/utils/anesthesia/stepsLeft.ts` (+9 −7)
- `apps/mobile/src/utils/anesthesia/strictLimits.ts` (+38 −0)
- `apps/mobile/src/utils/anesthesia/unsent.ts` (+13 −11)

### PR 7: Phone, the rest (admin, settings, sign-up, profile)

- `apps/mobile/App.tsx` (+18 −0)
- `apps/mobile/src/components/BottomSheet.tsx` (+21 −6)
- `apps/mobile/src/components/DataSettingsOnboardingSheet.tsx` (+5 −4)
- `apps/mobile/src/components/MobilePatientDashboardTable.tsx` (+3 −2)
- `apps/mobile/src/components/PatientMobileActions.tsx` (+3 −2)
- `apps/mobile/src/components/admin/sections/adminManagement/AdminCard.tsx` (+3 −2)
- `apps/mobile/src/components/admin/sections/adminManagement/AdminManagementView.tsx` (+2 −1)
- `apps/mobile/src/components/admin/sections/backup/BackupView.tsx` (+3 −2)
- `apps/mobile/src/components/admin/sections/betaFeatures/BetaFeaturesView.tsx` (+6 −1)
- `apps/mobile/src/components/admin/sections/dataExchange/parts.tsx` (+6 −4)
- `apps/mobile/src/components/admin/sections/deniedUsers/DeniedUserCard.tsx` (+3 −2)
- `apps/mobile/src/components/admin/sections/deniedUsers/DeniedUsersView.tsx` (+9 −6)
- `apps/mobile/src/components/admin/sections/existingUsers/UserActionPages.tsx` (+2 −1)
- `apps/mobile/src/components/admin/sections/existingUsers/UserSummaryPage.tsx` (+3 −2)
- `apps/mobile/src/components/admin/sections/existingUsers/__tests__/UserDetailsModal.test.tsx` (+1 −1)
- `apps/mobile/src/components/admin/sections/imageStorage/ImageStorageView.tsx` (+2 −1)
- `apps/mobile/src/components/admin/sections/missions/MissionsView.tsx` (+2 −1)
- `apps/mobile/src/components/admin/sections/passwordReset/PasswordResetView.tsx` (+5 −4)
- `apps/mobile/src/components/admin/sections/patientIntake/PatientIntakeView.tsx` (+2 −1)
- `apps/mobile/src/components/admin/sections/patientMedia/PatientMediaView.tsx` (+3 −2)
- `apps/mobile/src/components/admin/sections/powerSyncService/PowerSyncServiceView.tsx` (+3 −2)
- `apps/mobile/src/components/admin/sections/profileUpdateRequests/ProfileUpdateRequestsView.tsx` (+2 −1)
- `apps/mobile/src/components/admin/sections/userFeedback/UserFeedbackView.tsx` (+4 −3)
- `apps/mobile/src/components/admin/shared/UserCard.tsx` (+3 −2)
- `apps/mobile/src/components/create-patient/BulkPatientCard.tsx` (+2 −1)
- `apps/mobile/src/components/create-patient/BulkPatientUpload.tsx` (+2 −1)
- `apps/mobile/src/components/create-patient/ListEntriesField.tsx` (+5 −2)
- `apps/mobile/src/components/create-patient/SinglePatientForm.tsx` (+15 −8)
- `apps/mobile/src/components/form/FormLayout.tsx` (+16 −5)
- `apps/mobile/src/components/messages/CallSummaryMessage.tsx` (+3 −2)
- `apps/mobile/src/components/messages/PatientDetailBottomSheet.tsx` (+8 −6)
- `apps/mobile/src/components/messages/PatientSearchModal.tsx` (+7 −2)
- `apps/mobile/src/components/notification-sheets/AdminNotificationSheet.tsx` (+3 −2)
- `apps/mobile/src/components/notification-sheets/NewSignupsSheet.tsx` (+2 −1)
- `apps/mobile/src/components/start-here/StartHereView.tsx` (+2 −1)
- `apps/mobile/src/components/ui/Tabs.tsx` (+54 −3)
- `apps/mobile/src/components/ui/__tests__/tabScrollTarget.test.ts` (+32 −0)
- `apps/mobile/src/i18n/__tests__/catalogs.test.ts` (+46 −0)
- `apps/mobile/src/i18n/__tests__/dates.test.ts` (+76 −0)
- `apps/mobile/src/i18n/__tests__/device.test.ts` (+61 −0)
- `apps/mobile/src/i18n/__tests__/direction.test.ts` (+265 −0)
- `apps/mobile/src/i18n/__tests__/facade.test.tsx` (+116 −0)
- `apps/mobile/src/i18n/__tests__/firstScreen.test.tsx` (+102 −0)
- `apps/mobile/src/i18n/__tests__/keepsChoice.test.ts` (+61 −0)
- `apps/mobile/src/i18n/__tests__/language.test.ts` (+128 −0)
- `apps/mobile/src/i18n/__tests__/neverMirrors.test.ts` (+87 −0)
- `apps/mobile/src/i18n/__tests__/offeredFromServer.test.ts` (+425 −0)
- `apps/mobile/src/i18n/__tests__/startAligned.test.tsx` (+53 −0)
- `apps/mobile/src/i18n/__tests__/store.test.ts` (+423 −0)
- `apps/mobile/src/i18n/__tests__/typedDigits.test.ts` (+40 −0)
- `apps/mobile/src/i18n/__tests__/typedNumbers.test.ts` (+92 −0)
- `apps/mobile/src/i18n/__tests__/wordContexts.test.ts` (+51 −0)
- `apps/mobile/src/i18n/__tests__/words.test.ts` (+103 −0)
- `apps/mobile/src/i18n/index.ts` (+151 −0)
- `apps/mobile/src/i18n/language.ts` (+127 −0)
- `apps/mobile/src/i18n/typedDigits.ts` (+20 −0)
- `apps/mobile/src/i18n/typedNumbers.ts` (+99 −0)
- `apps/mobile/src/i18n/words.ts` (+174 −0)
- `apps/mobile/src/navigation/AdminStackNavigator.tsx` (+2 −1)
- `apps/mobile/src/screens/CreatePatientScreen.tsx` (+5 −3)
- `apps/mobile/src/screens/HomeScreen.tsx` (+17 −15)
- `apps/mobile/src/screens/LoginScreen.tsx` (+17 −13)
- `apps/mobile/src/screens/NotificationsScreen.tsx` (+2 −1)
- `apps/mobile/src/screens/admin/PowerSyncTestScreen.tsx` (+4 −3)
- `apps/mobile/src/screens/messages/threads/ThreadDetailScreenView.tsx` (+7 −5)
- `apps/mobile/src/screens/messages/threads/useThreadDetailViewModel.ts` (+7 −6)
- `apps/mobile/src/screens/settings/FormatsFields.tsx` (+80 −0)
- `apps/mobile/src/screens/settings/SettingsSheet.tsx` (+20 −12)
- `apps/mobile/src/screens/settings/__tests__/SettingsSheet.startHere.test.tsx` (+3 −0)
- `apps/mobile/src/screens/signup/SignupScreen.tsx` (+2 −1)
- `apps/mobile/src/screens/signup/components/StepNavigationBar.tsx` (+2 −1)
- `apps/mobile/src/screens/signup/steps/LicenseUploadStep.tsx` (+3 −4)
- `apps/mobile/src/screens/signup/steps/MissionSelectStep.tsx` (+5 −2)
- `apps/mobile/src/screens/user-profile/ProfileScreenView.tsx` (+21 −14)
- `apps/mobile/src/screens/user-profile/components/MedicalLicenseSheet.tsx` (+3 −2)
- `apps/mobile/src/screens/user-profile/components/MyFeedbackSheet.tsx` (+3 −2)
- `apps/mobile/src/screens/user-profile/components/PasskeyManagementSheet.tsx` (+3 −2)
- `apps/mobile/src/screens/user-profile/components/SyncStatusSheet.tsx` (+36 −32)
- `apps/mobile/src/screens/user-profile/components/TranslationModelSection.tsx` (+3 −2)
- `apps/mobile/src/services/OrgProfileService.ts` (+21 −0)
- `apps/mobile/src/testing/accountWords.allow.ts` (+1 −0)
- `apps/mobile/src/utils/__tests__/anesthesiaCharting.test.ts` (+12 −0)
- `apps/mobile/src/utils/__tests__/dobDisplay.test.ts` (+3 −2)
- `apps/mobile/src/utils/__tests__/numberFormat.test.ts` (+40 −0)
- `apps/mobile/src/utils/__tests__/patientIntakeMessages.test.ts` (+3 −2)
- `apps/mobile/src/utils/__tests__/strictLimits.test.ts` (+36 −0)
- `apps/mobile/src/utils/__tests__/typedMeasures.test.ts` (+27 −0)
- `apps/mobile/src/utils/admin/__tests__/missionRequests.test.ts` (+1 −1)
- `apps/mobile/src/utils/admin/careTeamConflicts.ts` (+2 −1)
- `apps/mobile/src/utils/admin/denyConfirm.ts` (+2 −1)
- `apps/mobile/src/utils/admin/medOrders.ts` (+2 −1)
- `apps/mobile/src/utils/admin/missionRequests.ts` (+2 −1)
- `apps/mobile/src/utils/dobDisplay.ts` (+6 −2)
- `apps/mobile/src/utils/localDataDecision.ts` (+2 −1)
- `apps/mobile/src/utils/setupChecklist.ts` (+3 −2)
- `apps/mobile/src/utils/staffBotAdmin.ts` (+9 −5)
- `apps/mobile/src/utils/visitUndo.ts` (+9 −1)
- `apps/mobile/src/viewModels/admin/useMissionsManagementViewModel.ts` (+3 −2)
- `apps/mobile/src/viewModels/admin/useStatisticsViewModel.ts` (+2 −1)

### PR 8: Display formats and dates by month name (D21, Q12), migration

- `apps/mobile/src/db/powerSyncSchema.ts` (+6 −0)
- `apps/mobile/src/hooks/useDisplayFormats.ts` (+104 −0)
- `apps/mobile/src/utils/__tests__/displayFormatsStore.test.ts` (+128 −0)
- `apps/mobile/src/utils/__tests__/orgProfile.languages.test.ts` (+184 −0)
- `apps/mobile/src/utils/__tests__/orgProfile.switches.test.ts` (+38 −0)
- `apps/mobile/src/utils/displayFormatsStore.ts` (+220 −0)
- `apps/mobile/src/utils/orgProfile.ts` (+75 −0)
- `apps/powersync-server/config/sync-rules.yaml` (+5 −5)
- `apps/web/app/api/user-settings/[id]/route.ts` (+14 −0)
- `apps/web/components/user-profile/settings/view/FormatsSetting.tsx` (+169 −0)
- `apps/web/db/baseline/schema.sql` (+6 −1)
- `apps/web/db/migrations/0117_display_formats_and_draft_languages.sql` (+5 −0)
- `apps/web/db/migrations/meta/0117_snapshot.json` (+25124 −0)
- `apps/web/db/migrations/meta/_journal.json` (+7 −0)
- `apps/web/db/schema/organization.ts` (+12 −0)
- `apps/web/db/schema/userSettings.ts` (+7 −0)
- `apps/web/hooks/useDisplayFormats.ts` (+76 −0)
- `apps/web/lib/backup/columnMaps.ts` (+5 −0)
- `apps/web/lib/displayFormats.db.test.ts` (+111 −0)
- `apps/web/lib/i18n/formatsCookie.test.ts` (+43 −0)
- `apps/web/lib/i18n/formatsCookie.ts` (+45 −0)
- `apps/web/lib/org/index.ts` (+9 −0)
- `apps/web/lib/org/languageSwitches.test.ts` (+72 −0)
- `apps/web/lib/org/legal.ts` (+44 −2)
- `apps/web/lib/org/profile.ts` (+17 −0)
- `apps/web/lib/org/profileWrite.ts` (+2 −0)
- `apps/web/lib/org/validate.ts` (+19 −0)
- `apps/web/lib/userSettingsFields.test.ts` (+20 −1)
- `apps/web/lib/userSettingsFields.ts` (+4 −0)

### PR 9: Patient side: German pages, German legal texts, draft line (D23)

- `apps/mobile/src/components/patient-chart/video-call/components/CallHistoryList.tsx` (+3 −2)
- `apps/mobile/src/components/patient-chart/video-call/components/CapturedPhotoStrip.tsx` (+2 −2)
- `apps/mobile/src/components/patient-chart/video-call/components/PreviousTranscriptsList.tsx` (+4 −3)
- `apps/web/app/call/page.tsx` (+3 −1)
- `apps/web/app/new-patient/page.tsx` (+3 −1)
- `apps/web/components/adminDashboard/sections/organization/LanguageSwitches.tsx` (+182 −0)
- `apps/web/components/org/OrgProvider.tsx` (+7 −0)
- `apps/web/components/org/PatientFooter.tsx` (+5 −2)
- `apps/web/components/org/legalTranslations.ts` (+2 −0)
- `apps/web/components/org/patientFooterTranslations.ts` (+1 −0)
- `apps/web/components/patient-chart/videocall/PatientVideoCall.tsx` (+13 −9)
- `apps/web/components/rxQrCode/AccessCodeGate.tsx` (+11 −4)
- `apps/web/components/rxQrCode/ClinicalValue.test.ts` (+17 −3)
- `apps/web/components/rxQrCode/PatientCancelSection.tsx` (+3 −1)
- `apps/web/components/rxQrCode/PatientRxView.tsx` (+35 −12)
- `apps/web/components/rxQrCode/PharmacyIdentityGate.tsx` (+5 −1)
- `apps/web/components/rxQrCode/PharmacyView.tsx` (+4 −2)
- `apps/web/components/rxQrCode/prescriptionTable.ts` (+18 −4)
- `apps/web/components/telegram-patient/MachineTranslationLine.test.ts` (+35 −0)
- `apps/web/components/telegram-patient/MachineTranslationLine.tsx` (+29 −0)
- `apps/web/components/telegram-patient/TelegramPatientFormContainer.tsx` (+13 −2)
- `apps/web/components/telegram-patient/aboutPage/LanguagePopover.tsx` (+16 −4)
- `apps/web/components/telegram-patient/aboutPage/NewPatientTimeline.tsx` (+15 −5)
- `apps/web/components/telegram-patient/aboutPage/NewPatientTranslations.ts` (+28 −0)
- `apps/web/components/telegram-patient/aboutPage/StepItem.tsx` (+3 −1)
- `apps/web/components/telegram-patient/container/access-denied-translations.ts` (+7 −0)
- `apps/web/components/telegram-patient/container/access-denied.tsx` (+9 −3)
- `apps/web/components/telegram-patient/container/existing-patient/SubmittedPatientView.tsx` (+9 −5)
- `apps/web/components/telegram-patient/container/intake-form/confirmation/confirmation-content.tsx` (+18 −7)
- `apps/web/components/telegram-patient/container/intake-form/confirmation/confirmation-drawer-translations.ts` (+16 −8)
- `apps/web/components/telegram-patient/container/intake-form/patient-form-translations.test.ts` (+2 −0)
- `apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts` (+67 −1)
- `apps/web/components/telegram-patient/container/intake-form/view/LanguageSelector.tsx` (+6 −3)
- `apps/web/components/telegram-patient/container/intake-form/view/LoadinerSpinner.tsx` (+2 −1)
- `apps/web/components/telegram-patient/container/intake-form/view/form-ui/PatientIdAccordion.tsx` (+4 −2)
- `apps/web/components/telegram-patient/patientDirection.test.ts` (+49 −0)
- `apps/web/components/telegram-patient/patientDirection.ts` (+40 −0)
- `apps/web/components/telegram-patient/patientLanguageMenus.test.ts` (+22 −0)
- `apps/web/lib/org/consentDraftText.db.test.ts` (+56 −0)
- `apps/web/lib/patientDraftLanguages.test.ts` (+487 −0)
- `apps/web/lib/patientDraftLanguages.ts` (+30 −0)
- `packages/shared/src/admin/intakePrompts.ts` (+2 −0)
- `packages/shared/src/constants/patientDraftLanguages.test.ts` (+116 −0)
- `packages/shared/src/constants/patientDraftLanguages.ts` (+181 −0)
- `packages/shared/src/constants/patientMachineLanguages.test.ts` (+105 −0)
- `packages/shared/src/constants/patientMachineLine.ts` (+61 −0)
- `packages/shared/src/legal-content/templates/patient.ts` (+57 −0)
- `packages/shared/src/medications/cancellation.ts` (+52 −8)
- `packages/shared/src/medications/germanPatientTexts.test.ts` (+252 −0)
- `packages/shared/src/medications/patient-rx-translations.ts` (+64 −1)
- `packages/shared/src/medications/prescription-message.ts` (+13 −0)
- `packages/shared/src/video-call/invite-message.ts` (+5 −1)

### PR 10: Translations, picker, right to left, phone build lines, guards; default on

- `.gitattributes` (+7 −0)
- `.github/workflows/deploy-ios.yml` (+7 −0)
- `apps/mobile/android/app/build.gradle` (+23 −0)
- `apps/mobile/android/gradle.properties` (+5 −0)
- `apps/mobile/ios/.xcode.env` (+10 −0)
- `apps/mobile/src/i18n/LanguagePicker.tsx` (+26 −0)
- `apps/mobile/src/i18n/LanguageRow.tsx` (+54 −0)
- `apps/mobile/src/i18n/__tests__/LanguagePicker.test.tsx` (+197 −0)
- `apps/mobile/src/i18n/__tests__/buildLanguages.test.ts` (+245 −0)
- `apps/mobile/src/i18n/__tests__/buildMark.test.tsx` (+70 −0)
- `apps/mobile/src/i18n/__tests__/formatCalls.known.json` (+40 −0)
- `apps/mobile/src/i18n/__tests__/formatCalls.test.ts` (+33 −0)
- `apps/mobile/src/i18n/buildLanguages.ts` (+24 −0)
- `apps/mobile/src/i18n/buildMark.tsx` (+58 −0)
- `apps/mobile/src/i18n/catalogs.ts` (+85 −0)
- `apps/mobile/src/i18n/device.ts` (+21 −0)
- `apps/mobile/src/i18n/direction.ts` (+78 −0)
- `apps/mobile/src/i18n/directionEffect.ts` (+42 −0)
- `apps/mobile/src/i18n/neverMirrors.ts` (+62 −0)
- `apps/mobile/src/i18n/startAligned.tsx` (+73 −0)
- `apps/mobile/src/screens/settings/__tests__/SettingsSheet.languages.test.tsx` (+267 −0)
- `apps/web/app/api/i18n/[file]/route.ts` (+36 −0)
- `apps/web/components/i18n/I18nProvider.tsx` (+72 −0)
- `apps/web/components/i18n/LanguagePicker.tsx` (+51 −0)
- `apps/web/lib/i18n/catalogStore.ts` (+30 −0)
- `apps/web/lib/i18n/catalogs.ts` (+74 −0)
- `apps/web/lib/i18n/clinicalValues.test.ts` (+192 −0)
- `apps/web/lib/i18n/formatCalls.known.json` (+65 −0)
- `apps/web/lib/i18n/formatCalls.test.ts` (+50 −0)
- `apps/web/lib/i18n/logicalCss.cjs` (+70 −0)
- `apps/web/lib/i18n/logicalCss.test.ts` (+110 −0)
- `apps/web/lib/i18n/offered.test.ts` (+101 −0)
- `apps/web/lib/i18n/offered.ts` (+24 −0)
- `apps/web/lib/i18n/server.ts` (+126 −0)
- `apps/web/lib/i18n/tableHeaders.test.ts` (+50 −0)
- `apps/web/postcss.config.js` (+17 −0)
- `packages/shared/src/i18n/catalogs/ar.json` (+4552 −0)
- `packages/shared/src/i18n/catalogs/de.json` (+4552 −0)
- `packages/shared/src/i18n/catalogs/source.jsonl` (+6557 −0)
- `packages/shared/src/i18n/catalogs/source.test.ts` (+75 −0)
- `packages/shared/src/i18n/review/README.md` (+91 −0)
- `packages/shared/src/i18n/review/ar.csv` (+6785 −0)
- `packages/shared/src/i18n/review/ar.gone.csv` (+322 −0)
- `packages/shared/src/i18n/review/de.csv` (+6581 −0)
- `packages/shared/src/i18n/review/de.gone.csv` (+319 −0)
- `packages/shared/src/i18n/review/status.json` (+102 −0)
- `packages/shared/src/i18n/review/tool.test.ts` (+700 −0)
- `packages/shared/src/i18n/storedValues.guard.test.ts` (+202 −0)
- `packages/shared/src/server-config/registry.ts` (+2 −0)

### Stays on the branch (its docs history)

- `docs/features/languages/README.md`
- `docs/features/languages/contract.md`
- `docs/features/languages/drafts-ar.md`
- `docs/features/languages/drafts-de.md`
- `docs/features/languages/drafts-patient-line.md`
- `docs/features/languages/english-dates.md`
- `docs/features/languages/glossary.md`
- `docs/features/languages/log.md`
- `docs/features/languages/phases/0-groundwork.md`
- `docs/features/languages/phases/1-patient-side.md`
- `docs/features/languages/phases/groundwork-to-main.md`
- `docs/features/languages/phases/later.md`
- `docs/features/languages/questions.md`
- `docs/features/languages/recon.md`
- `docs/features/languages/seen-patient.md`
- `docs/features/languages/seen-phone.md`
- `docs/features/languages/seen-web.md`
- `docs/features/languages/spike.md`
- `docs/features/languages/testing.md`
- `docs/features/languages/workers.md`
