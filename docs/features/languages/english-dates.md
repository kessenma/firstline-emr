# English dates and numbers after Kyle's answer to Q12

Kyle's answer (2026-12-24): the month by name is the default in every language, English too;
each person can pick another date format, a 12-hour clock or another number format in their
settings (README D21). So English screens change. This page lists what changes. Nothing
stored changes, only what is shown.

## What changes in English, by default

| What | Before | Now |
|---|---|---|
| A date | `Dec 22, 2026` / `12/22/2026` / `December 22, 2026` | `22 Dec 2026` |
| A date and time | `Dec 22, 2026 at 7:23 AM` / `12/22/2026, 7:23:00 AM` | `22 Dec 2026, 07:23` |
| A time | `03:05 PM` | `15:05` |
| A date of birth | `January 10th, 1992` (chart, staff chat card) | `10 Jan 1992` |
| A date of birth in the prescription drawer | `2/11/1974` | `11 Feb 1974` |
| A visit in the printed chart | `Visit: Nov 3, 2026 · In person` | `Visit: 3 Nov 2026 · In person` |
| The phone's visit picker | `Dec 14, 2026 · In person · Cough` | `14 Dec 2026 · In person · Cough` |
| The phone's medication dates | `Dec 23, 2026, 10:01 PM` | `23 Dec 2026, 22:01` |
| The pharmacy page's prescribed and valid-till dates | the browser's own form (`3/4/2026` in a US browser) | `4 Mar 2026` |
| An admin page's "last saved" time | `12/24/2026, 3:27:21 AM` (seconds shown) | `24 Dec 2026, 03:27` (no seconds) |
| A clinical number (vital, dose, lab value) | `36.8` | `36.8` (no change: decimal point is the default) |

Not changed:

- Patient pages and patient forms: they keep the month by name and take no setting.
- The patient's prescription page (`PatientRxView.tsx`) keeps main's own dates
  (`toLocaleDateString` inside `ClinicalValue`), because main's behaviour wins at the merge.
  Pinned in the format guard; a later change.
- What is typed: the strict reader reads the same input as before whatever the setting.
  `2,500` stays refused (Q18).
- Server and IT pages that print their own log times (pinned in the format guard, see below).

Seen in the English production build compare (`testing.md` → package 6): the chart's last
visit and BMI visit, and two admin times. Everything else in that compare was equal.

## In Arabic

Arabic dates now take the month from the organization's set (README D22, admin switch):
`12 أبريل 1990`, not `12 Apr 1990`. Digits stay Latin unless the person picks Arabic-Indic digits.

## How it is held

- Every screen that wrote its own English date now goes through `clinicalDate` (shared
  `i18n/dates.ts`). The old helper `clinicalDateOr(english, date)` now shows `clinicalDate`
  in English too; its first argument is shown only when there is no date.
- The tests that pinned the old English text were changed to the new text; each change is
  marked "Q12" in the test.
- The format guard (`packages/shared/i18n-tools/formatCalls.cjs`, run by
  `apps/web/lib/i18n/formatCalls.test.ts` and the phone's `src/i18n/__tests__/formatCalls.test.ts`)
  pins how many places in each file still write a date or number themselves. A new one fails.
  Today: web 96 places in 51 files, phone 33 in 21 (most are log times on admin pages).

## Files whose English dates change (112)

These call the date helpers that used to keep English as it was. Count is call sites.

| File | Calls |
|---|---|
| `apps/web/components/adminDashboard/MedicalLicenseModal.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/admin-management/AdminManagementView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/care-team-conflicts/CareTeamConflictsView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/database-backups/DatabaseBackupsView.tsx` | 4 |
| `apps/web/components/adminDashboard/sections/delete-patients/ClearTestDataView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/denied-users/DeniedDoctorsTriageEvacView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/existing-users/ExistingDoctorsTriageEvacView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/existing-users/UserEditLogsViewModel.ts` | 1 |
| `apps/web/components/adminDashboard/sections/forgot-password/ForgotPasswordView.tsx` | 2 |
| `apps/web/components/adminDashboard/sections/image-storage/ImageStorageView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/med-orders/MedOrdersView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/mission-requests/MissionRequestsView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx` | 2 |
| `apps/web/components/adminDashboard/sections/notifications/PreviousNotificationsTable.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/organization/LegalDocumentsView.tsx` | 6 |
| `apps/web/components/adminDashboard/sections/organization/OrganizationProfileView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/patient-intake/PatientIntakeView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/powersync/ClientIssuesViewer.tsx` | 2 |
| `apps/web/components/adminDashboard/sections/powersync/QueueViewer.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/powersync/ReplicationTab.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/profile-update-requests/ProfileUpdateRequestsView.tsx` | 2 |
| `apps/web/components/adminDashboard/sections/server-setup/VersionCard.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/staff-bot/StaffBotAdminView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/translation-service/TranslationServiceView.tsx` | 1 |
| `apps/web/components/adminDashboard/sections/user-feedback/UserFeedbackView.tsx` | 2 |
| `apps/web/components/adminDashboard/setup-checklist/SetupChecklistView.tsx` | 4 |
| `apps/web/components/adminDashboard/shared/PendingAdminCreatedUsers.tsx` | 3 |
| `apps/web/components/adminDashboard/shared/adminCreatedUsers.tsx` | 4 |
| `apps/web/components/messages/CallSummaryMessage.tsx` | 1 |
| `apps/web/components/messages/InternalMessageList.tsx` | 1 |
| `apps/web/components/messages/PatientSearchDialog.tsx` | 1 |
| `apps/web/components/notification-modals/AdminNotificationModal.tsx` | 1 |
| `apps/web/components/notifications/AdminNotificationsView.tsx` | 1 |
| `apps/web/components/notifications/NotificationToast.tsx` | 1 |
| `apps/web/components/notifications/NotificationsView.tsx` | 1 |
| `apps/web/components/patient-chart/Medications/MedicationsView.tsx` | 2 |
| `apps/web/components/patient-chart/Medications/previous/PreviousMedicationsView.tsx` | 2 |
| `apps/web/components/patient-chart/Medications/rx/RxOrderDrawerView.tsx` | 3 |
| `apps/web/components/patient-chart/PatientNotes/CombinedNotesView.tsx` | 1 |
| `apps/web/components/patient-chart/PatientNotes/forms/BlankNoteView.tsx` | 1 |
| `apps/web/components/patient-chart/PatientNotes/forms/ProcedureNoteView.tsx` | 1 |
| `apps/web/components/patient-chart/PatientNotes/forms/SubjectiveNoteView.tsx` | 1 |
| `apps/web/components/patient-chart/PatientNotes/previous/PreviousNotesView.tsx` | 3 |
| `apps/web/components/patient-chart/anesthesia/AnesthesiaSectionView.tsx` | 1 |
| `apps/web/components/patient-chart/export/ExportPatientChartView.tsx` | 7 |
| `apps/web/components/patient-chart/patient-info/PatientConsentLine.tsx` | 1 |
| `apps/web/components/patient-chart/telegram-messages/view/MessageList.tsx` | 1 |
| `apps/web/components/patient-chart/videocall/CallHistoryList.tsx` | 1 |
| `apps/web/components/patient-chart/visits/UndoBanner.tsx` | 1 |
| `apps/web/components/patient-chart/visits/visitsHelpers.ts` | 1 |
| `apps/web/components/patient-dashboard/cells/FollowUpDateCell.tsx` | 1 |
| `apps/web/components/patient-dashboard/utils/column-definitions.tsx` | 1 |
| `apps/web/components/user-profile/MissionInfoSheet.tsx` | 2 |
| `apps/web/components/user-profile/MyFeedbackList.tsx` | 2 |
| `apps/web/components/user-profile/PasskeyManagement.tsx` | 4 |
| `apps/web/components/user-profile/PendingChangeIndicator.tsx` | 1 |
| `apps/web/components/user-profile/twoFactorNotice.ts` | 1 |
| `apps/web/lib/patients/dobDisplay.ts` | 2 |
| `apps/mobile/src/components/admin/sections/adminManagement/AdminCard.tsx` | 2 |
| `apps/mobile/src/components/admin/sections/backup/BackupView.tsx` | 3 |
| `apps/mobile/src/components/admin/sections/deniedUsers/DeniedUserCard.tsx` | 2 |
| `apps/mobile/src/components/admin/sections/existingUsers/UserDetailsModal.tsx` | 2 |
| `apps/mobile/src/components/admin/sections/imageStorage/ImageStorageView.tsx` | 1 |
| `apps/mobile/src/components/admin/sections/medicalOrders/MedOrdersView.tsx` | 2 |
| `apps/mobile/src/components/admin/sections/medicalOrders/OrderDetailsModal.tsx` | 3 |
| `apps/mobile/src/components/admin/sections/notifications/NotificationsView.tsx` | 2 |
| `apps/mobile/src/components/admin/sections/passwordReset/PasswordResetView.tsx` | 3 |
| `apps/mobile/src/components/admin/sections/patientIntake/PatientIntakeView.tsx` | 1 |
| `apps/mobile/src/components/admin/sections/patientMedia/PatientMediaView.tsx` | 1 |
| `apps/mobile/src/components/admin/sections/powerSyncService/PowerSyncServiceView.tsx` | 3 |
| `apps/mobile/src/components/admin/sections/profileUpdateRequests/ProfileUpdateRequestsView.tsx` | 1 |
| `apps/mobile/src/components/admin/sections/userFeedback/UserFeedbackView.tsx` | 4 |
| `apps/mobile/src/components/admin/shared/UserCard.tsx` | 2 |
| `apps/mobile/src/components/messages/CallSummaryMessage.tsx` | 1 |
| `apps/mobile/src/components/messages/PatientDetailBottomSheet.tsx` | 3 |
| `apps/mobile/src/components/messages/PatientSearchModal.tsx` | 1 |
| `apps/mobile/src/components/notification-sheets/AdminNotificationSheet.tsx` | 2 |
| `apps/mobile/src/components/patient-chart/PatientChartDashboardView.tsx` | 6 |
| `apps/mobile/src/components/patient-chart/medications/MedicationCard.tsx` | 2 |
| `apps/mobile/src/components/patient-chart/medications/RxOrderCreationSheet.tsx` | 1 |
| `apps/mobile/src/components/patient-chart/medications/RxOrderDetailSheet.tsx` | 2 |
| `apps/mobile/src/components/patient-chart/messaging/components/MessageBubble.tsx` | 1 |
| `apps/mobile/src/components/patient-chart/notes/DraftedNoteCard.tsx` | 1 |
| `apps/mobile/src/components/patient-chart/notes/EditHistoryAccordion.tsx` | 1 |
| `apps/mobile/src/components/patient-chart/notes/NotesView.tsx` | 1 |
| `apps/mobile/src/components/patient-chart/patient-info/PatientInfoView.tsx` | 1 |
| `apps/mobile/src/components/patient-chart/video-call/components/CallHistoryList.tsx` | 1 |
| `apps/mobile/src/components/patient-chart/video-call/components/PreviousTranscriptsList.tsx` | 1 |
| `apps/mobile/src/components/patient-chart/visits/useVisitsViewModel.ts` | 2 |
| `apps/mobile/src/components/patient-chart/visits/visitPicker.ts` | 1 |
| `apps/mobile/src/screens/CreatePatientScreen.tsx` | 1 |
| `apps/mobile/src/screens/NotificationsScreen.tsx` | 1 |
| `apps/mobile/src/screens/admin/PowerSyncTestScreen.tsx` | 3 |
| `apps/mobile/src/screens/messages/threads/useThreadDetailViewModel.ts` | 3 |
| `apps/mobile/src/screens/user-profile/ProfileScreenView.tsx` | 2 |
| `apps/mobile/src/screens/user-profile/components/MedicalLicenseSheet.tsx` | 2 |
| `apps/mobile/src/screens/user-profile/components/MissionInfoSheet.tsx` | 2 |
| `apps/mobile/src/screens/user-profile/components/MyFeedbackSheet.tsx` | 2 |
| `apps/mobile/src/screens/user-profile/components/PasskeyManagementSheet.tsx` | 3 |
| `apps/mobile/src/screens/user-profile/components/TranslationModelSection.tsx` | 1 |
| `apps/mobile/src/utils/dobDisplay.ts` | 1 |
| `apps/mobile/src/utils/recoverySignIn.ts` | 1 |
| `apps/mobile/src/utils/setupChecklist.ts` | 2 |
| `apps/mobile/src/utils/staffBotAdmin.ts` | 1 |
| `apps/mobile/src/viewModels/admin/useStatisticsViewModel.ts` | 1 |
| `packages/shared/src/2fa/setUpAgain.ts` | 1 |
| `packages/shared/src/anesthesia/clock.ts` | 1 |
| `packages/shared/src/calls/utils.ts` | 2 |
| `packages/shared/src/i18n/dates.ts` | 1 |
| `packages/shared/src/medications/cancellation.ts` | 1 |
| `packages/shared/src/medications/utils.ts` | 6 |
| `packages/shared/src/patient-utils/formatting.ts` | 3 |
