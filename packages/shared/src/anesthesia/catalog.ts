// packages/shared/src/anesthesia/catalog.ts
// The prototype's pick lists: drugs, templates, steps, monitors, units, routes.
//
// DRAFT, NOT YET CHECKED BY A CLINICIAN. Every list here is a starting point for a practitioner
// to correct (plan Q9). The screens say so too (DRAFT_LABEL).
//
// Rules that hold for this file (plan D5, D9):
// - No doses anywhere. A drug has a name, the unit it is usually written in and a usual route,
//   so the form starts on the right chips. The person still types every number.
// - A template holds ONLY: the order of steps, which drugs show as buttons, which reminders
//   apply. It charts nothing by itself.
// - Drug names come from docs/features/anesthesia/research/01-clinical.md section 5. Units and
//   routes are a draft for the reviewer; that section names the drugs, not how they are written.
import { RECORD_ENGLISH, i18nFor } from './reader';
import type { I18n } from '../i18n';
import type {
  FluidKind,
  MonitorKey,
  Monitors,
  ReminderKey,
  StaffingMode,
  StepKind,
} from './types';

export const DRAFT_LABEL = 'Draft, not yet checked by a clinician';

export const PROTOTYPE_BANNER = 'Prototype. Not for real patients. Saved on this phone only.';

export const SETTING_LABEL = 'Anesthesia record (prototype)';

// --- Staffing ---

export const STAFFING_MODES: readonly { key: StaffingMode; label: string; help: string }[] = [
  { key: 'provider', label: 'Anesthesia provider present', help: 'Someone trained in anesthesia stays with the patient and charts.' },
  { key: 'surgeon_led', label: 'Surgeon-led, with a watcher', help: 'The surgeon directs the anesthetic. Someone else watches the patient and charts.' },
  { key: 'local_only', label: 'Local only', help: 'Local anesthetic by the surgeon, patient awake. A short record.' },
];

export const NO_SEPARATE_WATCHER = 'No separate person watching';

/** A surgeon-led case recorded with nobody separate watching: the label makes no claim of one. */
export const SURGEON_LED_ALONE_LABEL = 'Surgeon-led';

/** A case planned on the case list (My cases) whose staffing is chosen when it starts. */
export const STAFFING_NOT_CHOSEN_LABEL = 'Staffing not chosen yet';

/**
 * How a case is staffed, as a header, a summary or a list names it. The choice on the start
 * screen reads "Surgeon-led, with a watcher"; a case recorded with no separate person watching
 * must not say so, so it reads "Surgeon-led" and the screen shows NO_SEPARATE_WATCHER with it.
 * It takes a mode that is chosen. A case with none (a planned case) is worded by
 * staffingLabelOfCase in caseShape.ts, the one place that answers for it.
 */
export function staffingLabel(mode: StaffingMode, options: { noSeparateWatcher?: boolean } = {}, i18n: I18n = RECORD_ENGLISH): string {
  const { word } = i18nFor(i18n);
  if (mode === 'surgeon_led' && options.noSeparateWatcher) return word(SURGEON_LED_ALONE_LABEL);
  return word(STAFFING_MODES.find((m) => m.key === mode)?.label ?? mode);
}

/** The staffing on one line, for a list: "Surgeon-led · No separate person watching". */
export function staffingLine(mode: StaffingMode, options: { noSeparateWatcher?: boolean } = {}, i18n: I18n = RECORD_ENGLISH): string {
  const label = staffingLabel(mode, options, i18n);
  return options.noSeparateWatcher ? `${label} · ${i18nFor(i18n).word(NO_SEPARATE_WATCHER)}` : label;
}

// --- Monitors ---

export const MONITORS: readonly { key: MonitorKey; label: string }[] = [
  { key: 'pulse_oximeter', label: 'Pulse oximeter' },
  { key: 'bp_cuff', label: 'Blood pressure cuff' },
  { key: 'ecg', label: 'ECG' },
  { key: 'capnography', label: 'Capnography' },
  { key: 'temperature', label: 'Temperature' },
];

export function monitorLabel(key: MonitorKey): string {
  return MONITORS.find((m) => m.key === key)?.label ?? key;
}

/** Nothing is ticked for the person: every monitor starts unanswered (not in use, no reason). */
export function emptyMonitors(): Monitors {
  const blank = () => ({ inUse: false, reason: '' });
  return {
    pulse_oximeter: blank(),
    bp_cuff: blank(),
    ecg: blank(),
    capnography: blank(),
    temperature: blank(),
  };
}

/** One-tap reasons for a monitor that isn't in use; free text works too. */
export const MONITOR_REASONS: readonly string[] = ['Not available here', 'Broken', 'Not needed for this case'];

// --- Techniques (plan, "The field in twelve lines") ---

export const TECHNIQUES: readonly string[] = [
  'General',
  'Spinal',
  'Nerve block',
  'Sedation',
  'Local only',
];

// --- Steps ---

export const STEP_LABELS: Record<StepKind, string> = {
  anesthesia_start: 'Anesthesia start',
  checklist_1: 'Checklist pause 1',
  induction: 'Induction',
  sedation_start: 'Sedation start',
  spinal: 'Spinal given',
  block: 'Block or local given',
  airway_in: 'Airway placed',
  checklist_2: 'Checklist pause 2',
  incision: 'Incision',
  tourniquet_up: 'Tourniquet up',
  tourniquet_down: 'Tourniquet down',
  surgery_end: 'Surgery end',
  airway_out: 'Airway out',
  checklist_3: 'Checklist pause 3',
  handover: 'Handover',
  anesthesia_end: 'Anesthesia end',
};

/** Short marks for the page's event row. */
export const STEP_MARKS: Record<StepKind, string> = {
  anesthesia_start: 'AS',
  checklist_1: 'C1',
  induction: 'IND',
  sedation_start: 'SED',
  spinal: 'SP',
  block: 'BL',
  airway_in: 'AW+',
  checklist_2: 'C2',
  incision: 'INC',
  tourniquet_up: 'T↑',
  tourniquet_down: 'T↓',
  surgery_end: 'SE',
  airway_out: 'AW−',
  checklist_3: 'C3',
  handover: 'HO',
  anesthesia_end: 'AE',
};

export const ALL_STEPS = Object.keys(STEP_LABELS) as StepKind[];

// --- Drugs ---

export interface DrugDef {
  key: string;
  name: string;
  /** Unit it is usually written in. Starts the unit chip; the person can change it. */
  unit: string;
  /** Usual route. Starts the route chip; the person can change it. */
  route: string;
  /** Counts for the "antibiotic before incision" reminder. */
  antibiotic?: boolean;
}

export const UNITS: readonly string[] = ['mg', 'mcg', 'g', 'ml', '%', 'units'];

export const ROUTES: readonly string[] = ['IV', 'IM', 'Inhaled', 'Spinal', 'Block', 'Local', 'Other'];

/** The route that starts the "since the spinal" timer. */
export const SPINAL_ROUTE = 'Spinal';

const drug = (key: string, name: string, unit: string, route: string): DrugDef => ({ key, name, unit, route });

/** DRAFT, NOT YET CHECKED BY A CLINICIAN. Names from research/01-clinical.md section 5. */
export const DRUG_LIST: readonly DrugDef[] = [
  drug('propofol', 'Propofol', 'mg', 'IV'),
  drug('etomidate', 'Etomidate', 'mg', 'IV'),
  drug('ketamine', 'Ketamine', 'mg', 'IV'),
  drug('thiopental', 'Thiopental', 'mg', 'IV'),
  drug('midazolam', 'Midazolam', 'mg', 'IV'),
  drug('diazepam', 'Diazepam', 'mg', 'IV'),
  drug('fentanyl', 'Fentanyl', 'mcg', 'IV'),
  drug('morphine', 'Morphine', 'mg', 'IV'),
  drug('suxamethonium', 'Suxamethonium', 'mg', 'IV'),
  drug('atracurium', 'Atracurium', 'mg', 'IV'),
  drug('vecuronium', 'Vecuronium', 'mg', 'IV'),
  drug('rocuronium', 'Rocuronium', 'mg', 'IV'),
  drug('neostigmine', 'Neostigmine', 'mg', 'IV'),
  drug('glycopyrrolate', 'Glycopyrrolate', 'mg', 'IV'),
  drug('atropine', 'Atropine', 'mg', 'IV'),
  drug('halothane', 'Halothane', '%', 'Inhaled'),
  drug('isoflurane', 'Isoflurane', '%', 'Inhaled'),
  drug('sevoflurane', 'Sevoflurane', '%', 'Inhaled'),
  drug('lidocaine', 'Lidocaine', 'mg', 'Local'),
  drug('bupivacaine', 'Bupivacaine', 'mg', 'Block'),
  drug('bupivacaine_heavy', 'Bupivacaine, heavy', 'mg', 'Spinal'),
  drug('ephedrine', 'Ephedrine', 'mg', 'IV'),
  drug('phenylephrine', 'Phenylephrine', 'mcg', 'IV'),
  drug('epinephrine', 'Epinephrine', 'mcg', 'IV'),
  drug('ondansetron', 'Ondansetron', 'mg', 'IV'),
  drug('dexamethasone', 'Dexamethasone', 'mg', 'IV'),
  { ...drug('antibiotic', 'Antibiotic', 'g', 'IV'), antibiotic: true },
  drug('dantrolene', 'Dantrolene', 'mg', 'IV'),
  drug('lipid_emulsion', 'Lipid emulsion 20%', 'ml', 'IV'),
];

export function drugByKey(key: string | null | undefined): DrugDef | undefined {
  return key ? DRUG_LIST.find((d) => d.key === key) : undefined;
}

/** What the "antibiotic before incision" check reads of a drug: its key and its mark. */
export type DrugMark = Pick<DrugDef, 'key' | 'antibiotic'>;

/**
 * The drug list in use, for reading a record: the organization's rows when it has any (retired
 * ones too, since a dose charted from a row keeps what that row said), else the built-in drafts.
 */
export function drugListInUse(organizationDrugs: readonly DrugMark[] | null | undefined): readonly DrugMark[] {
  return organizationDrugs && organizationDrugs.length > 0 ? organizationDrugs : DRUG_LIST;
}

/**
 * True when the list in use marks this key as an antibiotic. A key the list does not hold (a
 * dose charted from the built-in buttons before the organization made its own list) is read
 * from the built-in drafts, so the record keeps what was charted. No key: not known, so no.
 */
export function isAntibioticKey(key: string | null | undefined, drugs: readonly DrugMark[]): boolean {
  if (!key) return false;
  const own = drugs.find((d) => d.key === key);
  return (own ?? drugByKey(key))?.antibiotic === true;
}

// --- Templates ---

export interface CaseTemplate {
  key: string;
  name: string;
  /** The order NEXT walks through. Any step can be skipped or done out of order. */
  steps: readonly StepKind[];
  /** Drug list keys shown as buttons on the dose form and the watcher's screen. */
  drugButtons: readonly string[];
  reminders: readonly ReminderKey[];
}

const BOTH_REMINDERS: readonly ReminderKey[] = ['round_overdue', 'antibiotic_before_incision'];

/** DRAFT, NOT YET CHECKED BY A CLINICIAN (plan Q9: five starters). */
export const TEMPLATES: readonly CaseTemplate[] = [
  {
    key: 'general_tube',
    name: 'General with a tube',
    steps: [
      'anesthesia_start', 'checklist_1', 'induction', 'airway_in', 'checklist_2', 'incision',
      'tourniquet_up', 'tourniquet_down', 'surgery_end', 'airway_out', 'checklist_3', 'handover',
      'anesthesia_end',
    ],
    drugButtons: ['propofol', 'ketamine', 'fentanyl', 'suxamethonium', 'atracurium', 'neostigmine', 'atropine', 'antibiotic'],
    reminders: BOTH_REMINDERS,
  },
  {
    key: 'spinal',
    name: 'Spinal',
    steps: [
      'anesthesia_start', 'checklist_1', 'spinal', 'checklist_2', 'incision', 'tourniquet_up',
      'tourniquet_down', 'surgery_end', 'checklist_3', 'handover', 'anesthesia_end',
    ],
    drugButtons: ['bupivacaine_heavy', 'midazolam', 'ephedrine', 'atropine', 'ondansetron', 'antibiotic'],
    reminders: BOTH_REMINDERS,
  },
  {
    key: 'ketamine',
    name: 'Ketamine',
    steps: [
      'anesthesia_start', 'checklist_1', 'induction', 'checklist_2', 'incision', 'tourniquet_up',
      'tourniquet_down', 'surgery_end', 'checklist_3', 'handover', 'anesthesia_end',
    ],
    drugButtons: ['ketamine', 'midazolam', 'diazepam', 'atropine', 'morphine', 'antibiotic'],
    reminders: BOTH_REMINDERS,
  },
  {
    key: 'block_local',
    name: 'Nerve block or local',
    steps: [
      'anesthesia_start', 'checklist_1', 'block', 'checklist_2', 'incision', 'tourniquet_up',
      'tourniquet_down', 'surgery_end', 'checklist_3', 'anesthesia_end',
    ],
    drugButtons: ['lidocaine', 'bupivacaine', 'midazolam', 'antibiotic'],
    reminders: BOTH_REMINDERS,
  },
  {
    key: 'sedation',
    name: 'Sedation',
    steps: [
      'anesthesia_start', 'checklist_1', 'sedation_start', 'checklist_2', 'incision',
      'surgery_end', 'checklist_3', 'handover', 'anesthesia_end',
    ],
    drugButtons: ['midazolam', 'ketamine', 'fentanyl', 'morphine', 'antibiotic'],
    reminders: BOTH_REMINDERS,
  },
];

export function templateByKey(key: string | null | undefined): CaseTemplate | undefined {
  return key ? TEMPLATES.find((t) => t.key === key) : undefined;
}

/** The template's drug buttons as drug definitions, in the template's order. */
export function templateDrugs(template: CaseTemplate | undefined): DrugDef[] {
  if (!template) return [];
  return template.drugButtons.map((k) => drugByKey(k)).filter((d): d is DrugDef => !!d);
}

// --- Fluids and losses ---

export const FLUID_KINDS: readonly { key: FluidKind; label: string; total: string; direction: 'in' | 'out' }[] = [
  { key: 'fluid_in', label: 'Fluid in', total: 'Fluid in', direction: 'in' },
  { key: 'blood_product', label: 'Blood product', total: 'Blood product', direction: 'in' },
  { key: 'blood_loss', label: 'Blood loss', total: 'Blood loss', direction: 'out' },
  { key: 'urine', label: 'Urine', total: 'Urine', direction: 'out' },
];

export function fluidLabel(kind: FluidKind): string {
  return FLUID_KINDS.find((f) => f.key === kind)?.label ?? kind;
}

/** Minutes between rounds (plan F2: pulse and pressure at least every 5 minutes). */
export const ROUND_INTERVAL_MIN = 5;
