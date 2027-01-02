// apps/mobile/src/utils/medgemma/lookFirst.ts
//
// MedGemma's "look first" flag on the phone (docs/features/medgemma/telehealth.md, request (d);
// Beta; the web's components/medgemma/useLookFirst.ts and LookFirstMark.tsx). Pure: which
// patients of the list carry the mark now, and the list's order with it.
//
// The server answers the ids flagged for their current details and still not triaged (no
// priority, no specialty). The phone writes a priority or a specialty to its own copy first and
// the server hears of it a moment later, so the phone also drops the mark at once for a patient
// it already holds as triaged: the mark never lingers on a patient someone has just placed.

import { lookFirstOrder } from '@firstline/shared/medgemma';

/** What the phone knows of a patient here. */
export interface LookFirstPatient {
  id: string | number;
  priority?: string | null;
  specialties?: readonly string[] | null;
}

/** Not triaged on this phone: no priority picked, no specialty. */
export function notTriagedHere(p: LookFirstPatient): boolean {
  const priority = (p.priority ?? '').trim();
  const noPriority = priority === '' || priority === 'Not Selected';
  return noPriority && (p.specialties?.length ?? 0) === 0;
}

/** The ids that show the mark: flagged by the server and not triaged on this phone. */
export function lookFirstShown(patients: readonly LookFirstPatient[], flagged: ReadonlySet<string>): ReadonlySet<string> {
  if (flagged.size === 0) return flagged;
  const out = new Set<string>();
  for (const p of patients) if (flagged.has(String(p.id)) && notTriagedHere(p)) out.add(String(p.id));
  return out;
}

/** The list with the marked patients first, each part in the order it had (the shared rule). */
export function withLookFirst<T extends LookFirstPatient>(rows: readonly T[], flagged: ReadonlySet<string>): T[] {
  const shown = lookFirstShown(rows, flagged);
  return lookFirstOrder(rows as readonly (T & { id: string | number })[], shown);
}
