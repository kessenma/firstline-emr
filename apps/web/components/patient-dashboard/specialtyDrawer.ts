// apps/web/components/patient-dashboard/specialtyDrawer.ts
//
// The narrow-screen specialty drawer (PatientMobileActions.tsx): it opens with the patient's
// specialties ticked, and Done saves what is ticked. Before, Done only closed the drawer and the
// ticks were lost (only MedGemma's Use saved).

/** The most specialties a patient takes from the drawer. */
export const DRAWER_SPECIALTY_LIMIT = 2;

/** What the drawer opens with: the patient's specialties, at most the limit. */
export function drawerStartPicks<T extends string>(current: readonly T[] | null | undefined): T[] {
  return [...new Set(current ?? [])].slice(0, DRAWER_SPECIALTY_LIMIT);
}

/**
 * What Done saves: the ticked names when they differ from the patient's, or null when there is
 * nothing to save (the same names in any order, or none ticked: clearing every specialty is not
 * offered here, as it is not on the desktop cell).
 */
export function drawerDoneSave<T extends string>(current: readonly T[] | null | undefined, picked: readonly T[]): T[] | null {
  const next = [...new Set(picked)].slice(0, DRAWER_SPECIALTY_LIMIT);
  if (next.length === 0) return null;
  const before = new Set(current ?? []);
  if (before.size === next.length && next.every((name) => before.has(name))) return null;
  return next;
}
