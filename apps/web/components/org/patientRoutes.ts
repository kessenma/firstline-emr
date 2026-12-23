// apps/web/components/org/patientRoutes.ts
//
// Pages patients (and pharmacists) open without signing in. They get the
// organization's colors (when switched on) and the patient footer.
export const PATIENT_ROUTE_PREFIXES = [
  "/telegram-patient",
  "/new-patient",
  "/rx-order",
  "/call",
  "/patient-privacy",
  "/portal",
] as const;

export function isPatientRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return PATIENT_ROUTE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
