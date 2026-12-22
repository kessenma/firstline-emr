// apps/web/lib/patient/patientDeletion.ts
//
// Who may delete a patient for good (with their files and Telegram
// conversation): admins, and the lead of the patient's care team when an admin
// has switched on "Care team leads may delete patients" (admin Privacy
// Settings, organization_profile.leads_delete_patients; default off). Everyone
// else discharges or archives the patient.
//
// Pure (no database): the route passes the lead ids and the setting.

export const PATIENT_DELETE_REFUSED =
  "Only an admin can delete a patient. Discharge or archive the patient instead.";

export const PATIENT_DELETE_REFUSED_LEADS =
  "Only an admin or the lead of the patient's care team can delete a patient. " +
  "Discharge or archive the patient instead.";

/** The refusal sentence that matches the organisation's setting. */
export function patientDeleteRefusal(leadsMayDelete: boolean): string {
  return leadsMayDelete ? PATIENT_DELETE_REFUSED_LEADS : PATIENT_DELETE_REFUSED;
}

export function mayDeletePatient(
  viewer: { userId: string; isAdmin?: boolean | null },
  leadUserIds: readonly string[] = [],
  leadsMayDelete = false,
): boolean {
  if (viewer.isAdmin) return true;
  return leadsMayDelete && leadUserIds.includes(viewer.userId);
}
