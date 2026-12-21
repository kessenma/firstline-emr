// apps/web/lib/patient/patientDeletion.ts
//
// Who may delete a patient for good (with their files and Telegram
// conversation): admins. Everyone else discharges or archives the patient.
// To let the patient's care-team lead delete too, set LEADS_DELETE_PATIENTS.
//
// Pure (no database).

/** Whether the patient's care-team lead may delete the patient as well as admins. */
export const LEADS_DELETE_PATIENTS = false;

export const PATIENT_DELETE_REFUSED =
  "Only an admin can delete a patient. Discharge or archive the patient instead.";

export function mayDeletePatient(
  viewer: { userId: string; isAdmin?: boolean | null },
  leadUserIds: readonly string[] = [],
): boolean {
  if (viewer.isAdmin) return true;
  return LEADS_DELETE_PATIENTS && leadUserIds.includes(viewer.userId);
}
