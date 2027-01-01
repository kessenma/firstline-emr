// packages/shared/src/anesthesia/listHistory.ts
// The History of the organization's drug list and case templates as a person reads it, the
// answer of GET /api/anesthesia/list-changes, and the words of the admin's switch that lets a
// mission's anesthesia lead change those two lists (round 2, plan D22 and D23; phase 6C).
//
// Pure: no database, no React. The web's cards and a later phone screen say the same words.
// Nothing here is a dose, a rate or a limit: a line says which field of a list row changed and
// shows the text as it was stored.
import { MISSION_ROLE_LABELS, missionRoleInSentence } from '../my-cases/missionRoleLabels';
import { STEP_LABELS } from './catalog';
import { LISTS_SWITCH_OFF_MESSAGE } from './leadRights';
import type { AnesthesiaListChangeRow, LeadEditableList, ListChangeByAs } from './listChanges';
import { REMINDER_OPTIONS } from './webAdminLists';

/** The label of a mission's anesthesia lead, from the one file that spells it. */
const LEAD = MISSION_ROLE_LABELS.anesthesia_lead;
/** The same inside a sentence ("a head of anesthesia"), one person and several. */
const lead = missionRoleInSentence('anesthesia_lead');
const leads = missionRoleInSentence('anesthesia_lead', true);

// ── The route's answer ─────────────────────────────────────────────────────────────────────

/** How many lines one answer holds at most, newest first. */
export const LIST_CHANGES_MAX = 200;

/**
 * What the caller may do, worked out by the same rule the two lists' POST routes ask
 * (`decideListWrite`). A screen draws an editor only for a list named in `mayChange`; the
 * server checks every save again.
 */
export interface ListChangesAbout {
  /** In which capacity the caller would change a list. A person who is both acts as an admin. */
  as: ListChangeByAs;
  mayChange: LeadEditableList[];
  /** The organization's switch as it stands: leads may change the two lists. */
  leadsMayChange: boolean;
}

/** GET /api/anesthesia/list-changes: for admins, and for a lead while the switch is on. */
export interface ListChangesResponse {
  changes: AnesthesiaListChangeRow[];
  about: ListChangesAbout;
}

// ── The admin's switch ─────────────────────────────────────────────────────────────────────

export const LEADS_SWITCH_TITLE = `${LEAD.plural} can change the drug list and the case templates`;
export const LEADS_SWITCH_OFF_UNTIL = 'Off until an admin switches it on. It is one switch for the whole organization.';
/** What the card says under the switch, in this order. */
export const LEADS_SWITCH_LINES: readonly { key: 'who' | 'can' | 'stays' | 'kept' | 'holds'; text: string }[] = [
  {
    key: 'who',
    text: `A ${lead} is a person an admin has marked for one mission, in that mission's Cases settings. It is a mark on a person for that mission, not a kind of account, and it says nothing about training.`,
  },
  {
    key: 'can',
    text: `While this is on, a person who is ${lead} for a mission that is not completed, and is on that mission, can add, edit and switch off drugs on the drug list, and case templates. The two lists are shared: a change is a change for every mission.`,
  },
  {
    key: 'stays',
    text: 'What stays with admins, whatever this switch says: the local anesthetic limit table, the clearances needed before surgery, and the Beta switch.',
  },
  {
    key: 'kept',
    text: `Every change to the two lists is kept with who made it and when, an admin's as well as a ${lead}'s: see History under each list. Admins get a notice when a ${lead} changes a list.`,
  },
  {
    key: 'holds',
    text: 'Whoever edits them, the drug list holds no dose and no limit, and a template charts nothing.',
  },
];
export const LEADS_SWITCH_SAVED_ON = `${LEAD.plural} can now change the drug list and the case templates.`;
export const LEADS_SWITCH_SAVED_OFF = `${LEAD.plural} can no longer change the drug list and the case templates.`;
export const LEADS_SWITCH_NOT_SAVED = 'Could not save the switch. It is as it was.';
export const LEADS_SWITCH_UNKNOWN = 'Could not read whether this is on. Load the page again.';

// ── The lead's page ────────────────────────────────────────────────────────────────────────

export const LISTS_EDITORS_TITLE = 'Drug list and case templates';
export const LISTS_ARE_SHARED = 'These two lists belong to the whole organization. A change here is a change for every mission.';
export function listsEditorsWhy(as: ListChangeByAs, organization: string): string {
  return as === 'admin'
    ? 'You can change them as an admin. Every change is kept with your name and the time.'
    : `An admin of ${organization} has let ${leads} change them. Every change is kept with your name and the time, and admins get a notice.`;
}
/** Shown with the server's refusal when a right ended while an editor was open. */
export const LISTS_LOCKED_KEPT = 'What you typed is still shown below, so you can copy it.';
/** The refusal itself comes from the server; this is its sentence, for a test to compare. */
export const LISTS_SWITCHED_OFF = LISTS_SWITCH_OFF_MESSAGE;

/** A save built on a row someone changed meanwhile: who and when, as the server answered. */
export function staleSaveWords(who: string | null | undefined, when: string | null | undefined): string {
  const name = who?.trim() ? who.trim() : 'Someone';
  return when ? `${name} changed this on ${when}, after you opened it. Your change was not saved.` : `${name} changed this after you opened it. Your change was not saved.`;
}
export const STALE_SAVE_KEPT = 'What you typed is still here. Their version is in the list above. To change it, cancel and open it again.';
export const LIST_SAVE_FAILED = 'Could not save. Check the connection and try again: what you typed is still here.';

/**
 * What a refused save of a list row means for the screen.
 * - `stale`: someone changed the row meanwhile. The form stays open with what was typed.
 * - `locked`: the caller may not change the list (any more): the switch went off, the marker
 *   was taken away, the mission was completed. The editors turn read-only and keep the text.
 * - `invalid`: the server found a fault in what was sent; its sentences are shown.
 * - `failed`: no answer, or one this file does not know. Nothing is concluded from it.
 */
export type ListSaveRefusal =
  | { kind: 'stale'; who: string | null; at: string | null }
  | { kind: 'locked'; message: string }
  | { kind: 'invalid'; messages: string[] }
  | { kind: 'failed'; message: string };

/** How a save of one or more list rows ended. */
export type ListSaveOutcome = { ok: true } | { ok: false; refusal: ListSaveRefusal };

/**
 * What an editor does with the answer to a save. Only a saved row closes the form: after any
 * refusal the form stays open with what was typed, and the refusal is shown with it.
 */
export function afterListSave(outcome: ListSaveOutcome): { closeForm: boolean; refusal: ListSaveRefusal | null } {
  return outcome.ok ? { closeForm: true, refusal: null } : { closeForm: false, refusal: outcome.refusal };
}

/** Reads the server's answer to a refused save. The screen decides nothing: it shows this. */
export function readListSaveRefusal(status: number, body: unknown): ListSaveRefusal {
  const said = (body ?? {}) as { error?: unknown; code?: unknown; details?: unknown; changedByName?: unknown; changedAt?: unknown };
  const error = typeof said.error === 'string' && said.error.trim() ? said.error.trim() : null;
  if (status === 409 && said.code === 'changed_meanwhile') {
    return {
      kind: 'stale',
      who: typeof said.changedByName === 'string' && said.changedByName.trim() ? said.changedByName.trim() : null,
      at: typeof said.changedAt === 'string' ? said.changedAt : null,
    };
  }
  if (status === 401 || status === 403 || status === 404) {
    return { kind: 'locked', message: error ?? 'You can no longer change this list. Your change was not saved.' };
  }
  if (status === 400) {
    const details = Array.isArray(said.details) ? said.details.filter((d): d is string => typeof d === 'string') : [];
    return { kind: 'invalid', messages: details.length > 0 ? details : [error ?? 'The server did not accept this.'] };
  }
  return { kind: 'failed', message: LIST_SAVE_FAILED };
}

// ── The History ────────────────────────────────────────────────────────────────────────────

export const LIST_HISTORY_TITLE = 'History';
export const LIST_HISTORY_EMPTY = 'No change to this list has been saved yet.';
export const LIST_HISTORY_FAILED = 'Could not load the history.';
export const LIST_HISTORY_NOTE = `Every saved change, newest first: an admin's and a ${lead}'s alike. A line is never changed or removed.`;
/** Said with the History on a demo, where the seed's lines are samples and no list can be saved. */
export const LIST_HISTORY_DEMO_NOTE =
  'On the demo these are sample lines, the same for every visitor: the two lists cannot be saved here, so the built-in ones stay in use.';
export const LIST_HISTORY_SHOW = 'Show the history';
export const LIST_HISTORY_HIDE = 'Hide the history';
export function listHistoryCapped(shown: number): string {
  return `The newest ${shown} changes are shown.`;
}

/** "as admin", or "as" and the lead's label: the capacity a change was made in. */
export function byAsWords(as: ListChangeByAs): string {
  return as === 'anesthesia_lead' ? `as ${LEAD.label}` : 'as admin';
}

const FIELD_LABELS: Record<LeadEditableList, readonly { key: string; label: string }[]> = {
  drug_list: [
    { key: 'name', label: 'Name' },
    { key: 'strengths', label: 'Strengths stocked' },
    { key: 'unit', label: 'Unit' },
    { key: 'route', label: 'Route' },
    { key: 'drugClass', label: 'Class' },
    { key: 'controlled', label: 'Controlled drug' },
    { key: 'antibiotic', label: 'Antibiotic' },
    { key: 'position', label: 'Place in the list' },
  ],
  case_templates: [
    { key: 'name', label: 'Name' },
    { key: 'technique', label: 'Technique' },
    { key: 'steps', label: 'Steps' },
    { key: 'drugButtons', label: 'Drug buttons' },
    { key: 'reminders', label: 'Reminders' },
    { key: 'position', label: 'Place in the list' },
  ],
};

const reminderLabel = (key: string) => REMINDER_OPTIONS.find((r) => r.key === key)?.label ?? key;
const stepLabel = (key: string) => (STEP_LABELS as Record<string, string>)[key] ?? key;

/** A stored value as text. The text of a list row is shown as it was stored, never worked on. */
function shown(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return 'none';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (field === 'position' && typeof value === 'number') return String(value + 1);
  if (Array.isArray(value)) {
    if (value.length === 0) return 'none';
    const words = value.map((item) => (field === 'steps' ? stepLabel(String(item)) : field === 'reminders' ? reminderLabel(String(item)) : String(item)));
    return words.join(', ');
  }
  return String(value);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export interface ListChangeWords {
  /** "Added Ketamine", "Changed Ketamine", "Switched off Ketamine". */
  what: string;
  /** For a change: one line per field that differs, "Name: old → new". */
  details: string[];
}

/** What one line of the history says. */
export function listChangeWords(change: Pick<AnesthesiaListChangeRow, 'list' | 'rowKey' | 'change' | 'before' | 'after'>): ListChangeWords {
  const before = change.before ?? null;
  const after = change.after ?? null;
  const nameOf = (row: Record<string, unknown> | null) => (typeof row?.name === 'string' && row.name.trim() ? row.name.trim() : null);
  const name = nameOf(after) ?? nameOf(before) ?? change.rowKey;
  const verb = change.change === 'added' ? 'Added' : change.change === 'switched_off' ? 'Switched off' : change.change === 'switched_on' ? 'Switched on' : 'Changed';
  const details: string[] = [];
  if (before && after) {
    for (const field of FIELD_LABELS[change.list] ?? []) {
      if (same(before[field.key], after[field.key])) continue;
      details.push(`${field.label}: ${shown(field.key, before[field.key])} → ${shown(field.key, after[field.key])}`);
    }
  }
  return { what: `${verb} ${name}`, details };
}

/** The lines of one list out of an answer that holds both. */
export function changesOfList(changes: readonly AnesthesiaListChangeRow[], list: LeadEditableList): AnesthesiaListChangeRow[] {
  return changes.filter((c) => c.list === list);
}
