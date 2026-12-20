// apps/mobile/src/utils/anesthesia/lists.ts
// The organization's templates and drug list (contract, "Reading"): its own active rows when it
// has any, else the built-in lists, which are still marked "Draft, not yet checked by a
// clinician". Pure.
//
// A drug here has a name, the unit it is usually written in and a usual route. It has no dose,
// no range and no limit, and none may be added (plan D5, D9).
import {
  DRUG_LIST,
  TEMPLATES,
  drugListInUse,
  type CaseTemplate,
  type DrugDef,
  type DrugMark,
  type ReminderKey,
  type StepKind,
} from '@firstline/shared/anesthesia';
import { flag, json, text, type Row } from './rows';

/** A drug of the pick list, with the marks the organization can set on it. */
export interface PhoneDrug extends DrugDef {
  /** Counts for the controlled-drug log (plan D18). */
  controlled: boolean;
}

/**
 * Built-in controlled marks, used while the organization has no drug list of its own: ketamine
 * and the two opioids on the built-in list. That is what research/03-human-factors.md section 7
 * supports for the UK. DRAFT, NOT YET CHECKED BY A CLINICIAN; which drugs count differs by
 * country, so the organization's own list decides once it exists.
 */
export const BUILT_IN_CONTROLLED_KEYS: readonly string[] = ['ketamine', 'morphine', 'fentanyl'];

export const CONTROLLED_MARKS_NOTE = 'Which drugs count differs by country. Your organization sets the marks.';

export interface AnesthesiaLists {
  templates: readonly CaseTemplate[];
  drugs: readonly PhoneDrug[];
  /**
   * The marks of the drug list in use, for reading a record ("antibiotic before incision"):
   * every row of the organization's list, retired ones too, since a dose charted from a row
   * keeps what that row said; the built-in drafts while the organization has no list.
   */
  drugMarks: readonly DrugMark[];
  /** True while the templates are the built-in starters (still a draft). */
  builtInTemplates: boolean;
  /** True while the drug list, and so the controlled marks, are the built-in ones (a draft). */
  builtInDrugs: boolean;
}

const BUILT_IN_DRUGS: readonly PhoneDrug[] = DRUG_LIST.map((d) => ({
  ...d,
  controlled: BUILT_IN_CONTROLLED_KEYS.includes(d.key),
}));

function byPosition<T extends { position: number; name: string }>(a: T, b: T): number {
  return a.position - b.position || a.name.localeCompare(b.name);
}

function stringList(v: unknown): string[] {
  const raw = json<unknown[]>(v, []);
  return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string' && s !== '') : [];
}

function position(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** The organization's active drugs, in its order. Rows without a key, name, unit or route are left out. */
export function drugsFromRows(rows: readonly Row[] | undefined): PhoneDrug[] {
  const out: (PhoneDrug & { position: number })[] = [];
  for (const row of rows ?? []) {
    const key = text(row.key);
    const name = text(row.name);
    const unit = text(row.unit);
    const route = text(row.route);
    if (!key || !name || !unit || !route || !flag(row.active)) continue;
    out.push({
      key,
      name,
      unit,
      route,
      ...(flag(row.antibiotic) ? { antibiotic: true } : {}),
      controlled: flag(row.controlled),
      position: position(row.position),
    });
  }
  return out.sort(byPosition).map(({ position: _p, ...d }) => d);
}

/** Every row of the organization's list with a key, active or retired: its key and its antibiotic mark. */
export function drugMarksFromRows(rows: readonly Row[] | undefined): DrugMark[] {
  const out: DrugMark[] = [];
  for (const row of rows ?? []) {
    const key = text(row.key);
    if (key) out.push({ key, antibiotic: flag(row.antibiotic) });
  }
  return out;
}

/** The organization's active templates, in its order. */
export function templatesFromRows(rows: readonly Row[] | undefined): CaseTemplate[] {
  const out: (CaseTemplate & { position: number })[] = [];
  for (const row of rows ?? []) {
    const key = text(row.key);
    const name = text(row.name);
    if (!key || !name || !flag(row.active)) continue;
    out.push({
      key,
      name,
      steps: stringList(row.steps) as StepKind[],
      drugButtons: stringList(row.drug_buttons),
      reminders: stringList(row.reminders) as ReminderKey[],
      position: position(row.position),
    });
  }
  return out.sort(byPosition).map(({ position: _p, ...t }) => t);
}

/** "Empty means built in": each list on its own. */
export function resolveLists(templateRows: readonly Row[] | undefined, drugRows: readonly Row[] | undefined): AnesthesiaLists {
  const hasTemplates = (templateRows ?? []).length > 0;
  const hasDrugs = (drugRows ?? []).length > 0;
  return {
    templates: hasTemplates ? templatesFromRows(templateRows) : TEMPLATES,
    drugs: hasDrugs ? drugsFromRows(drugRows) : BUILT_IN_DRUGS,
    drugMarks: drugListInUse(drugMarksFromRows(drugRows)),
    builtInTemplates: !hasTemplates,
    builtInDrugs: !hasDrugs,
  };
}

export const BUILT_IN_LISTS: AnesthesiaLists = resolveLists([], []);

export function drugIn(lists: Pick<AnesthesiaLists, 'drugs'>, key: string | null | undefined): PhoneDrug | undefined {
  return key ? lists.drugs.find((d) => d.key === key) : undefined;
}

/**
 * The template of a case. A case started from a template that is no longer in the list (retired
 * by an admin, or made on a phone with other lists) still needs its steps: the built-in one of
 * that key, else a template with no steps, so nothing is invented for it.
 */
export function templateFor(lists: Pick<AnesthesiaLists, 'templates'>, key: string | null | undefined): CaseTemplate {
  return (
    lists.templates.find((t) => t.key === key) ??
    TEMPLATES.find((t) => t.key === key) ?? { key: key ?? '', name: 'No template', steps: [], drugButtons: [], reminders: [] }
  );
}

/** The template's drug buttons as drugs of the list, in the template's order. */
export function templateDrugsIn(lists: Pick<AnesthesiaLists, 'drugs'>, template: Pick<CaseTemplate, 'drugButtons'>): PhoneDrug[] {
  return template.drugButtons.map((k) => drugIn(lists, k)).filter((d): d is PhoneDrug => !!d);
}
