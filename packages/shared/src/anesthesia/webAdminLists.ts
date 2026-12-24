// packages/shared/src/anesthesia/webAdminLists.ts
// The organization's own drug list and templates as an admin edits them (plan, Admin): the
// drafts a form holds, what is sent to POST /api/anesthesia/drug-list and /templates, and the
// built-in drafts as a starting point. Pure: no React, no database.
//
// Two rules hold here as everywhere (plan D5, D9):
// - A drug is a name, the unit it is usually written in, a usual route and the strengths
//   stocked. There is no dose, no range and no limit field, and none may be added.
// - A template holds only the order of steps, which drugs show as buttons and which reminders
//   apply. It charts nothing by itself.
import type { CaseTemplateInput, CaseTemplateRow, DrugListInput, DrugListRow } from './api';
import { ALL_STEPS, DRUG_LIST, STEP_LABELS, TEMPLATES } from './catalog';
import type { ReminderKey, StepKind } from './types';
import { parseClinicalNumber } from '../i18n';

export const BUILT_IN_IN_USE =
  'Nothing is saved here yet, so the built-in list is used. It is a draft, not yet checked by a clinician.';
export const OWN_LIST_IN_USE = 'Your own list is in use. Rows that are switched off are not offered.';

export const REMINDER_OPTIONS: readonly { key: ReminderKey; label: string }[] = [
  { key: 'round_overdue', label: 'A round is overdue' },
  { key: 'antibiotic_before_incision', label: 'No dose marked as an antibiotic before incision' },
];

export const STEP_OPTIONS: readonly { key: StepKind; label: string }[] = ALL_STEPS.map((key) => ({
  key,
  label: STEP_LABELS[key],
}));

const KEY_MAX = 64;

/**
 * A list key made from a name: lower-case letters, digits and "_". When another row already
 * has it, a number is added. A key is never changed once a row is saved.
 */
export function listKeyFromName(name: string, taken: readonly string[]): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, KEY_MAX - 4) || 'item';
  if (!taken.includes(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base}_${n}`;
    if (!taken.includes(candidate)) return candidate;
  }
  return `${base}_${taken.length + 1}`;
}

/** Strengths as typed, one per comma or line ("0.5%, 50 mg/ml"). Kept as text; a decimal comma
 * between two digits stays inside its strength and is written as a point ("0,5%" → "0.5%"). */
export function splitStrengths(typed: string): string[] {
  return typed
    .split(STRENGTH_BREAK)
    .map((s) => pointDecimals(s.trim()))
    .filter((s) => s !== '');
}

// A comma between two digits is a decimal comma ("0,5%"), not the start of a new strength.
const STRENGTH_BREAK = /\n|,(?![\d\u0660-\u0669\u06f0-\u06f9])|(?<![\d\u0660-\u0669\u06f0-\u06f9]),/;
const TYPED_DECIMAL = /[\d\u0660-\u0669\u06f0-\u06f9]+(?:[.,\u066b][\d\u0660-\u0669\u06f0-\u06f9]+)?/g;

/**
 * Numbers in a strength written with a decimal comma or Arabic digits, written the one way
 * (plan D8): "0,5%" → "0.5%". A number that could be read two ways ("5,000") and numbers
 * already written with Latin digits and a point stay exactly as typed.
 */
function pointDecimals(strength: string): string {
  return strength.replace(TYPED_DECIMAL, (token) => {
    if (/^[\d.]+$/.test(token)) return token;
    const read = parseClinicalNumber(token);
    return read.ok && read.value !== null ? read.text : token;
  });
}

// --- Drugs ---

export interface DrugDraft {
  /** '' for a new drug: the key is then made from the name. */
  key: string;
  name: string;
  strengths: string;
  unit: string;
  route: string;
  drugClass: string;
  controlled: boolean;
  antibiotic: boolean;
  active: boolean;
  position: number;
}

export function emptyDrugDraft(position: number): DrugDraft {
  return {
    key: '',
    name: '',
    strengths: '',
    unit: 'mg',
    route: 'IV',
    drugClass: '',
    controlled: false,
    antibiotic: false,
    active: true,
    position,
  };
}

export function drugDraftFrom(row: DrugListRow): DrugDraft {
  return {
    key: row.key,
    name: row.name,
    strengths: row.strengths.join(', '),
    unit: row.unit,
    route: row.route,
    drugClass: row.drugClass ?? '',
    controlled: row.controlled,
    antibiotic: row.antibiotic,
    active: row.active,
    position: row.position,
  };
}

/** A row already on a list, as far as a name check needs it. */
export interface ListedName {
  key: string;
  name: string;
}

/** Whether another row of the list already carries this name (capitals and spaces aside). */
function nameIsTaken(name: string, ownKey: string, listed: readonly ListedName[]): boolean {
  const plain = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');
  return listed.some((row) => row.key !== ownKey && plain(row.name) === plain(name));
}

export const DRUG_NAME_TAKEN = 'A drug with this name is already on the list. Edit that one instead.';
export const TEMPLATE_NAME_TAKEN = 'A template with this name is already on the list. Edit that one instead.';

export function readDrugDraft(
  draft: DrugDraft,
  takenKeys: readonly string[],
  listed: readonly ListedName[] = [],
): { ok: true; value: DrugListInput } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const name = draft.name.trim();
  if (name === '') errors.push('Type the name of the drug.');
  else if (nameIsTaken(name, draft.key, listed)) errors.push(DRUG_NAME_TAKEN);
  if (draft.unit.trim() === '') errors.push('Pick the unit it is usually written in.');
  if (draft.route.trim() === '') errors.push('Pick the usual route.');
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      id: null,
      key: draft.key || listKeyFromName(name, takenKeys),
      name,
      strengths: splitStrengths(draft.strengths),
      unit: draft.unit.trim(),
      route: draft.route.trim(),
      drugClass: draft.drugClass.trim() || null,
      controlled: draft.controlled,
      antibiotic: draft.antibiotic,
      active: draft.active,
      position: draft.position,
    },
  };
}

/** The built-in draft list as rows to save, for an organization that wants to start from it. */
export function builtInDrugInputs(): DrugListInput[] {
  return DRUG_LIST.map((d, i) => ({
    id: null,
    key: d.key,
    name: d.name,
    strengths: [],
    unit: d.unit,
    route: d.route,
    drugClass: null,
    controlled: false,
    antibiotic: d.antibiotic === true,
    active: true,
    position: i,
  }));
}

/** Shown on the admin's drug list card while `antibioticReminderCannotClear` holds. */
export const NO_ANTIBIOTIC_ON_LIST =
  'No drug on your list is marked as an antibiotic, so the antibiotic reminder cannot clear.';

/**
 * True when the organization's own drug list offers no drug marked as an antibiotic while a
 * template in use carries the antibiotic reminder. The dose form offers only the drugs of that
 * list, so the reminder chip and the Missing line could never clear.
 *
 * The lists as the admin routes return them: no drug rows means the built-in list is in use
 * (it has an antibiotic), no template rows means the built-in templates are. A row that is
 * switched off is not offered. This only reports; it marks nothing.
 */
export function antibioticReminderCannotClear(
  drugs: readonly Pick<DrugListRow, 'antibiotic' | 'active'>[],
  templates: readonly Pick<CaseTemplateRow, 'reminders' | 'active'>[],
): boolean {
  if (drugs.length === 0) return false;
  if (drugs.some((d) => d.active && d.antibiotic)) return false;
  const inUse: readonly { reminders: readonly ReminderKey[] }[] =
    templates.length > 0 ? templates.filter((t) => t.active) : TEMPLATES;
  return inUse.some((t) => t.reminders.includes('antibiotic_before_incision'));
}

// --- Templates ---

export interface TemplateDraft {
  key: string;
  name: string;
  technique: string;
  steps: StepKind[];
  drugButtons: string[];
  reminders: ReminderKey[];
  active: boolean;
  position: number;
}

export function emptyTemplateDraft(position: number): TemplateDraft {
  return { key: '', name: '', technique: '', steps: [], drugButtons: [], reminders: [], active: true, position };
}

export function templateDraftFrom(row: CaseTemplateRow): TemplateDraft {
  return {
    key: row.key,
    name: row.name,
    technique: row.technique ?? '',
    steps: [...row.steps],
    drugButtons: [...row.drugButtons],
    reminders: [...row.reminders],
    active: row.active,
    position: row.position,
  };
}

/** The list with one item moved up (-1) or down (+1); unchanged at either end. */
export function moved<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** The list with `item` added when absent, or taken out when present. */
export function toggled<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function readTemplateDraft(
  draft: TemplateDraft,
  takenKeys: readonly string[],
  listed: readonly ListedName[] = [],
): { ok: true; value: CaseTemplateInput } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const name = draft.name.trim();
  if (name === '') errors.push('Type a name for the template.');
  else if (nameIsTaken(name, draft.key, listed)) errors.push(TEMPLATE_NAME_TAKEN);
  if (draft.steps.length === 0) errors.push('Add at least one step.');
  if (new Set(draft.steps).size !== draft.steps.length) errors.push('A step can be in the order only once.');
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      id: null,
      key: draft.key || listKeyFromName(name, takenKeys),
      name,
      technique: draft.technique.trim() || null,
      steps: [...draft.steps],
      drugButtons: [...draft.drugButtons],
      reminders: [...draft.reminders],
      active: draft.active,
      position: draft.position,
    },
  };
}

/** The five built-in draft templates as rows to save. */
export function builtInTemplateInputs(): CaseTemplateInput[] {
  return TEMPLATES.map((t, i) => ({
    id: null,
    key: t.key,
    name: t.name,
    technique: null,
    steps: [...t.steps],
    drugButtons: [...t.drugButtons],
    reminders: [...t.reminders],
    active: true,
    position: i,
  }));
}

/** The drugs a template's buttons are picked from: the organization's active rows, else the built-in list. */
export function drugChoices(rows: readonly DrugListRow[]): { key: string; name: string }[] {
  if (rows.length > 0) return rows.filter((r) => r.active).map((r) => ({ key: r.key, name: r.name }));
  return DRUG_LIST.map((d) => ({ key: d.key, name: d.name }));
}

/** "Anesthesia start → Checklist pause 1 → …": a template's steps on one line. */
export function stepsLine(steps: readonly StepKind[]): string {
  return steps.map((s) => STEP_LABELS[s] ?? s).join(' → ');
}
