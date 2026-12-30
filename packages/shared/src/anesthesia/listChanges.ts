// packages/shared/src/anesthesia/listChanges.ts
// The history of the organization's drug list and case templates
// (docs/features/anesthesia/round-2/contract.md, "anesthesia_list_changes"). One line per saved
// change, for an admin's change and for a lead's alike, with the row before and after. The list
// rows themselves keep only who changed them last. Server only: no phone gets these lines. Pure.
export const ANESTHESIA_LIST_CHANGES_TABLE = 'anesthesia_list_changes';

/** The two lists a mission's anesthesia lead may change while the admin's switch is on. */
export const LEAD_EDITABLE_LISTS = ['drug_list', 'case_templates'] as const;
export type LeadEditableList = (typeof LEAD_EDITABLE_LISTS)[number];

export const LIST_CHANGE_KINDS = ['added', 'changed', 'switched_off', 'switched_on'] as const;
export type ListChangeKind = (typeof LIST_CHANGE_KINDS)[number];

/** In which capacity the change was made. A person who is both is recorded as an admin. */
export const LIST_CHANGE_BY_AS = ['admin', 'anesthesia_lead'] as const;
export type ListChangeByAs = (typeof LIST_CHANGE_BY_AS)[number];

/** One line of the history, as the server sends it (camelCase, ISO timestamps). */
export interface AnesthesiaListChangeRow {
  id: string;
  list: LeadEditableList;
  /** The `key` of the drug or the template. */
  rowKey: string;
  change: ListChangeKind;
  /** The row as it was, or null when it was added. */
  before: Record<string, unknown> | null;
  /** The row as it is after the change. */
  after: Record<string, unknown> | null;
  byId: string | null;
  byName: string | null;
  byAs: ListChangeByAs;
  /** The mission the lead leads, when the change was a lead's. */
  missionId: string | null;
  at: string;
}

/** Which kind of line a save writes: from whether the row existed and its `active` before and after. */
export function listChangeKind(before: { active?: unknown } | null | undefined, after: { active?: unknown }): ListChangeKind {
  if (!before) return 'added';
  const was = before.active !== false && before.active !== 0;
  const is = after.active !== false && after.active !== 0;
  if (was && !is) return 'switched_off';
  if (!was && is) return 'switched_on';
  return 'changed';
}

/** Whether a list is one a lead may ever change. The limit table and the clearances never are. */
export function isLeadEditableList(list: unknown): list is LeadEditableList {
  return typeof list === 'string' && (LEAD_EDITABLE_LISTS as readonly string[]).includes(list);
}
