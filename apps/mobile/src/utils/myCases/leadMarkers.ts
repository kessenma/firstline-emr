// apps/mobile/src/utils/myCases/leadMarkers.ts
//
// Which markers a person holds on a mission, read from the phone's synced `mission_roles` rows,
// and the label a lead carries after the name (docs/features/anesthesia, round 2: leads are
// visible on a mission). Pure, so it is tested without a database
// (utils/__tests__/leadMarkers.test.ts).
//
// A label is never a right. Nothing here answers "may this person plan": that question is
// asked of the rows utils/myCases/rows.ts reads (missionRoleFromRow), which keep only the
// markers that plan (PLANNING_MISSION_ROLES in @firstline/shared/my-cases). This file keeps
// every marker row as the server sent it, the one that is only a label included, and is read
// by labels alone.
//
// The words are not here: they come from packages/shared/src/my-cases/missionRoleLabels.ts
// through leadLabelOf(), as on the web.
import { leadLabelOf, scopeKeyOf } from '@firstline/shared/my-cases';

/** The query every label reads: the marker rows the phone already holds. */
export const MISSION_MARKERS_SQL = 'SELECT mission_id, scope_key, user_id, role FROM mission_roles';

/** One marker row: who holds which marker on which mission (its scope key). */
export interface MissionMarker {
  scopeKey: string;
  userId: string;
  /** The marker as the server stores it. A marker this build does not know is kept as it is. */
  role: string;
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

/** The synced rows as markers. A row without a person or a marker is skipped. */
export function markersFromRows(rows: readonly Record<string, unknown>[] | null | undefined): MissionMarker[] {
  const out: MissionMarker[] = [];
  for (const r of rows ?? []) {
    const userId = text(r.user_id);
    const role = text(r.role);
    if (!userId || !role) continue;
    out.push({ scopeKey: text(r.scope_key) ?? scopeKeyOf(text(r.mission_id)), userId, role });
  }
  return out;
}

/** The markers one person holds on one mission, each once, in the order the rows came. */
export function markersOfPerson(
  markers: readonly MissionMarker[],
  missionId: string | null | undefined,
  userId: string | null | undefined,
): string[] {
  if (!userId) return [];
  const scopeKey = scopeKeyOf(missionId);
  const out: string[] = [];
  for (const m of markers) {
    if (m.scopeKey === scopeKey && m.userId === userId && !out.includes(m.role)) out.push(m.role);
  }
  return out;
}

/**
 * The label a person carries after the name on this mission, or null: a lead's label, two
 * joined when the person holds both. Null for a planner, for a marker this build does not
 * know, for a marker held on another mission, and for a person without an account.
 */
export function leadLabelOnMission(
  markers: readonly MissionMarker[],
  missionId: string | null | undefined,
  userId: string | null | undefined,
): string | null {
  if (!userId) return null;
  return leadLabelOf(
    markersOfPerson(markers, missionId, userId).map((role) => ({ userId, role })),
    userId,
  );
}

/** The markers held on one mission, as the shared label helpers take them (missionRoleLabels.ts). */
export function markersOnMission(markers: readonly MissionMarker[], missionId: string | null | undefined): { userId: string; role: string }[] {
  const scopeKey = scopeKeyOf(missionId);
  return markers.filter((m) => m.scopeKey === scopeKey).map((m) => ({ userId: m.userId, role: m.role }));
}
