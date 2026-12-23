// apps/web/lib/patient/chartAccess.ts
//
// Who may read or write one patient's chart through the API: the one place the
// server decides "may see this chart". Every patient route, the media rule, the
// anesthesia record and the call routes go through it (chartAccessDb.ts).
//
// The rule is the one the web and phone chart screens apply
// (evaluateChartAccess from @firstline/shared/care-team): admins and every
// account type except Doctor (triage) open every chart; a Doctor opens charts in
// their specialty or where they are on the care team, and any chart during a
// 24-hour look they started with a reason (chart_access_grants). The API also
// counts active patient_care_team rows (the JSON copy on the patient can lag a
// join by a moment).
//
// Routes answer 404 for a chart the user can't open, the same as for a
// missing patient. GET /api/patient/{id} is the one exception: it answers 403
// with the join prompt's text, so the chart screen can offer "Join this
// patient's care team" (POST /api/patient/{id}/take-case, which stays open to
// any signed-in staff member).
//
// This module is pure (no database), so the rule is unit-tested;
// chartAccessDb.ts supplies the lookups and the route helpers.

import {
  canChangePatientSpecialties,
  evaluateChartAccess,
  specialtiesDiffer,
  type ChartAccessCareTeamMember,
  type ChartAccessResult,
} from "@firstline/shared/care-team";

/** The signed-in staff member (a subset of UserSession). */
export interface ChartViewer {
  userId: string;
  email?: string | null;
  accountType?: string | null;
  isAdmin?: boolean | null;
  doctorSpecialty?: string[] | null;
  /** Demo servers only: the visitor's space (lib/demo/spaces.ts). */
  demoSpace?: string | null;
}

/** What the chart rule needs to know about a patient. */
export interface ChartFacts {
  specialties: string[] | null;
  careTeam: ChartAccessCareTeamMember[] | null;
  /** Users with an active patient_care_team row. */
  careTeamUserIds: string[];
  /** Users with a 24-hour look at this chart running now (absent: none). */
  lookUserIds?: string[];
  /** Demo servers only: the visitor space the patient belongs to (absent or null: none). */
  demoSpace?: string | null;
}

/** The chart rule for one viewer and patient, with the screens' reason and message. */
export function chartAccessFor(viewer: ChartViewer, facts: ChartFacts): ChartAccessResult {
  const rule = evaluateChartAccess({
    accountType: viewer.accountType,
    isAdmin: viewer.isAdmin,
    userId: viewer.userId,
    userEmail: viewer.email,
    doctorSpecialties: viewer.doctorSpecialty,
    patient: { specialties: facts.specialties, careTeam: facts.careTeam },
  });
  // An account type nobody knows opens nothing: no care-team row or look changes that.
  if (rule.allowed || rule.reason === "unknown-account-type") return rule;
  if (facts.careTeamUserIds.includes(viewer.userId)) {
    return { allowed: true, reason: "allowed-care-team", message: null };
  }
  if (facts.lookUserIds?.includes(viewer.userId)) {
    return { allowed: true, reason: "allowed-chart-look", message: null };
  }
  return rule;
}

/**
 * Demo servers only (docs/features/demo-per-visitor.md): a visitor sees their own copies of the
 * patients, and everyone else the seeded clinic's. True when the viewer and the patient belong
 * to the same space (null and null on every organization's server).
 */
export function inSameDemoSpace(
  viewer: { demoSpace?: string | null },
  patientSpace: string | null | undefined,
): boolean {
  return (viewer.demoSpace ?? null) === (patientSpace ?? null);
}

export function canOpenChart(viewer: ChartViewer, facts: ChartFacts): boolean {
  if (!inSameDemoSpace(viewer, facts.demoSpace)) return false;
  return chartAccessFor(viewer, facts).allowed;
}

/**
 * True when an update would change a patient's specialties and the viewer
 * may not (only triage, coordinators and admins do: canChangePatientSpecialties).
 * Sending the stored specialties back unchanged is not a change.
 */
export function isRefusedSpecialtyChange(
  viewer: Pick<ChartViewer, "accountType" | "isAdmin">,
  current: unknown,
  next: unknown,
): boolean {
  if (next === undefined) return false;
  if (canChangePatientSpecialties(viewer)) return false;
  return specialtiesDiffer(current, next);
}

/**
 * Patient fields the dashboard edits from its list rows (priority, status,
 * specialty, dashboard note, triage owner). The list shows them to every staff
 * member, so a PATCH of /api/patient/{id} that touches only these fields (plus
 * bookkeeping keys) keeps working without chart access.
 */
export const DASHBOARD_PATIENT_FIELDS: ReadonlySet<string> = new Set([
  "priority",
  "status",
  "specialties",
  "dashboardNotes",
  "triagedBy",
]);

const BOOKKEEPING_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "updatedAt",
  "updated_at",
]);

/**
 * Patient fields a dashboard edit answers with when the user can't open the
 * chart: the row's own fields, which the list already shows to every staff
 * member. The rest of the record stays behind the chart rule.
 */
export const DASHBOARD_ROW_FIELDS = [
  "id",
  "priority",
  "status",
  "specialties",
  "dashboardNotes",
  "triagedBy",
  "hospital",
  "hasSpecialtyWithoutDoctors",
  "updatedAt",
] as const;

/** The dashboard row's fields of a patient record (see DASHBOARD_ROW_FIELDS). */
export function dashboardRowView<T extends Record<string, unknown>>(
  patient: T,
): Partial<T> {
  const view: Partial<T> = {};
  for (const key of DASHBOARD_ROW_FIELDS) {
    if (key in patient) (view as Record<string, unknown>)[key] = patient[key];
  }
  return view;
}

/** True when an update body only changes dashboard fields (see DASHBOARD_PATIENT_FIELDS). */
export function isDashboardOnlyUpdate(body: unknown): boolean {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const keys = Object.keys(body as Record<string, unknown>).filter(
    (k) => !BOOKKEEPING_FIELDS.has(k),
  );
  return keys.length > 0 && keys.every((k) => DASHBOARD_PATIENT_FIELDS.has(k));
}
