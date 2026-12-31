// apps/mobile/src/utils/patientNameScreens.ts
//
// Where the phone lists patient names, it holds the screen protection (hooks/useSecureScreen.ts:
// FLAG_SECURE on Android, the reminder after a screenshot on iOS), following the organisation's
// "Block screenshots" setting like the chart does:
// - Patients tab: the dashboard's patient list, its search and care team filters
//   (screens/PatientDashboardScreen.tsx)
// - Messages tab: Telegram patient threads and shared patient cards in the thread list
//   (screens/messages/MessagesScreenView.tsx; an open thread holds it itself)
// - Notifications tab: notifications name patients ("New patient registration: ..."), and its
//   patient sheet opens over it (screens/NotificationsScreen.tsx)
// - Profile's sync status sheet while it lists call notes by patient, or names the patient of
//   a chart entry the server refused (screens/user-profile/components/SyncStatusSheet.tsx)
// - Create Patient's CSV upload once it lists the rows read (components/create-patient/BulkPatientUpload.tsx)
// - the admin sections below while one is open (components/admin/AdminDashboardView.tsx)
// - a patient's anesthesia case list (initials and operation per case) and the "Start a case"
//   screen (initials, weight, allergies): screens/anesthesia/AnesthesiaCasesScreen.tsx and
//   AnesthesiaStartScreen.tsx
// - Profile's MedGemma on this phone screen (test builds), whose Try it lists patients by name
//   (screens/user-profile/components/MedGemmaOnDeviceScreen.tsx)
// The chart, anesthesia record, a message thread (with its patient search) and the media
// viewer hold it on their own. Home shows no patient names.

/**
 * Admin dashboard sections that list patients by name (medication orders, patient photos, care
 * team conflicts, the chart access record, clear test data: admin parity D11).
 */
export const ADMIN_SECTIONS_WITH_PATIENT_NAMES: readonly string[] = [
  'medOrder',
  'patientMedia',
  'careTeamConflicts',
  'chartAccessRecord',
  'clearTestData',
];

/** Whether the open admin section (if any) lists patients by name. */
export function adminSectionListsPatients(openSection: string | null | undefined): boolean {
  return !!openSection && ADMIN_SECTIONS_WITH_PATIENT_NAMES.includes(openSection);
}

/**
 * Patient names on a PDF made from one of these sections (admin parity M5c, D11): while the
 * organisation keeps patient names out of screenshots (`blocksScreenshots` in
 * utils/orgProfile.ts, on by default), a PDF, which is a copy of the screen that leaves the
 * phone, shows initials instead; with that setting off it shows the names, as the screen does.
 */
export function pdfShowsInitials(organisationBlocksScreenshots: boolean): boolean {
  return organisationBlocksScreenshots;
}
