// Docs: https://docs.firstline.care/clinicians/anesthesia/limit-check/
// packages/shared/src/anesthesia/localAnestheticLimits.ts
// The local anesthetic limit check of the prototype (plan board Q18: Kyle chose to build it).
//
// What it is: a sum and a comparison. It adds up the milligrams of a local anesthetic charted in
// one case and compares them with the limit in a table the clinician picked:
// min(mg per kg × the weight on the chart, the table's maximum in mg). It shows the percent of
// that limit, asks once before a dose that passes it, and never blocks.
//
// What it is not: advice. It suggests no dose, uses the weight exactly as recorded, adjusts for
// nothing (age, pregnancy, heart, liver or kidney disease), and counts only doses charted in
// this case (no 24-hour totals). Published limits differ, which is why a clinician picks the
// table and why the check is off until one is picked.
//
// THE NUMBERS BELOW ARE COPIED FROM THE SOURCES NAMED BESIDE THEM, read on 19 Dec 2026. Do not
// edit a number without re-reading its source; `limits.test.ts` pins each.
import { drugByKey } from './catalog';
import type { I18n } from '../i18n';
import { active, byHappened } from './entries';
import { RECORD_ENGLISH, i18nFor } from './reader';
import { formatAmount } from './totals';
import type { CaseDose } from './types';
import { isUnclearNumber, readTypedNumber, typedNumberHelp } from '../visits/typedNumber';

/** A limit: mg per kg of body weight, and a ceiling in mg. Either may be missing in "our own table". */
export interface Limit {
  mgPerKg: number | null;
  maxMg: number | null;
}

export interface LimitRow {
  /** The drug's name, lower case, single spaces: what a charted drug is matched by. */
  key: string;
  name: string;
  plain: Limit;
  /** The limit when the solution contains epinephrine. Null: the table gives none. */
  withEpinephrine: Limit | null;
}

export type LimitTableId = 'load_calc' | 'statpearls' | 'own';

export interface LimitTable {
  id: LimitTableId;
  /** Short name on screen. */
  name: string;
  /** Where the numbers come from, shown next to them. */
  source: string;
  sourceUrl: string | null;
  /** Things the source says that this check does not do, shown with the table. */
  notes: readonly string[];
  rows: readonly LimitRow[];
  /**
   * Rows of "our own table" that were saved but can't be read now (a number like 2,500 that
   * could mean 2.5 or 2500). Their drugs are not checked, and the screens say so.
   */
  unreadable?: readonly { key: string; name: string }[];
}

/**
 * LoAD Calc (Geneva University Hospitals).
 * Source: Suppan M, et al., "Development and Preliminary Validation of LoAD Calc, a Mobile App
 * for Calculating the Maximum Safe Single Dose of Local Anesthetics", Healthcare 2021;9(7):799,
 * Table 3, rows "Dose limit for a single LA" and "Influence of epinephrine on dose limit".
 * https://pmc.ncbi.nlm.nih.gov/articles/PMC8303623/ (read 19 Dec 2026)
 *
 * As printed: "Levobupivacaine: 2 mg/kg (max 150 mg/dose) Lidocaine: 3 mg/kg (max 300 mg/dose)
 * Ropivacaine: 3 mg/kg (max 225 mg/dose)" and, with epinephrine, "Levobupivacaine: 3 mg/kg (max
 * 150 mg/dose) Lidocaine: 7 mg/kg (max 400 mg/dose) Ropivacaine: 3 mg/kg (max 225 mg/dose)".
 */
export const LOAD_CALC_TABLE: LimitTable = {
  id: 'load_calc',
  name: 'LoAD Calc (Geneva)',
  source: 'LoAD Calc, Geneva University Hospitals. Suppan et al., Healthcare 2021;9(7):799, Table 3.',
  sourceUrl: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8303623/',
  notes: [
    'LoAD Calc itself works from a calculation weight (from ideal body weight, at most 70 kg) and lowers the limit by 20% or 30% for age over 70, pregnancy, heart, liver or kidney disease, or some other drugs. This check does neither: it uses the weight on the chart.',
  ],
  rows: [
    {
      key: 'levobupivacaine',
      name: 'Levobupivacaine',
      plain: { mgPerKg: 2, maxMg: 150 },
      withEpinephrine: { mgPerKg: 3, maxMg: 150 },
    },
    {
      key: 'lidocaine',
      name: 'Lidocaine',
      plain: { mgPerKg: 3, maxMg: 300 },
      withEpinephrine: { mgPerKg: 7, maxMg: 400 },
    },
    {
      key: 'ropivacaine',
      name: 'Ropivacaine',
      plain: { mgPerKg: 3, maxMg: 225 },
      withEpinephrine: { mgPerKg: 3, maxMg: 225 },
    },
  ],
};

/**
 * StatPearls, "Local and Regional Anesthesia in Ophthalmology and Ocular Trauma", Table 1,
 * "Anesthetic agents and maximum recommended doses".
 * https://www.ncbi.nlm.nih.gov/sites/books/NBK574554/table/article-135278.table1/ (read 19 Dec 2026)
 *
 * As printed: "Lidocaine 4.5 mg/kg (not to exceed 300 mg total)", "Lidocaine + Epinephrine
 * 7 mg/kg (not to exceed 500 mg total)", "Bupivacaine 2.5 mg/kg (not to exceed 175 mg per dose,
 * with a maximum 24-hour dose of 400 mg)", "Bupivacaine + Epinephrine 3 mg/kg (not to exceed
 * 225 mg per dose, with a maximum 24-hour dose of 400 mg)".
 */
export const STATPEARLS_TABLE: LimitTable = {
  id: 'statpearls',
  name: 'StatPearls table',
  source: 'StatPearls, Local and Regional Anesthesia in Ophthalmology and Ocular Trauma, Table 1.',
  sourceUrl: 'https://www.ncbi.nlm.nih.gov/sites/books/NBK574554/table/article-135278.table1/',
  notes: [
    'The source also gives bupivacaine a maximum of 400 mg in 24 hours. This check does not track 24-hour totals.',
  ],
  rows: [
    {
      key: 'lidocaine',
      name: 'Lidocaine',
      plain: { mgPerKg: 4.5, maxMg: 300 },
      withEpinephrine: { mgPerKg: 7, maxMg: 500 },
    },
    {
      key: 'bupivacaine',
      name: 'Bupivacaine',
      plain: { mgPerKg: 2.5, maxMg: 175 },
      withEpinephrine: { mgPerKg: 3, maxMg: 225 },
    },
  ],
};

export const PUBLISHED_TABLES: readonly LimitTable[] = [LOAD_CALC_TABLE, STATPEARLS_TABLE];

/** Said on the settings screen, above the choices. */
export const LIMITS_DIFFER = 'Published limits differ. A clinician picks the table.';
/** Said on the info sheet. */
export const CHECK_NOT_ADVICE = 'A check, not advice. The clinician decides.';
export const NO_WEIGHT_NOTE = "No weight: only the table's maximum in mg is checked";

/**
 * Why percentages are added when a case has two local anesthetics.
 * Source: StatPearls, "Local Anesthetic Toxicity", https://www.ncbi.nlm.nih.gov/books/NBK499964/
 * (read 19 Dec 2026), section Etiology. The quote is verbatim.
 */
export const ADDITIVE_BASIS = {
  quote:
    'Systemic toxicity is additive when local anesthetics are combined. Therefore, using a fraction of the maximum recommended dose of an agent does not justify administration of the full maximum dose of another.',
  source: 'StatPearls, Local Anesthetic Toxicity.',
  sourceUrl: 'https://www.ncbi.nlm.nih.gov/books/NBK499964/',
} as const;

/** What the check does not do, in plain words, for the info sheet. */
export const CHECK_DOES_NOT: readonly string[] = [
  'It uses the weight on the chart as recorded.',
  'It does not adjust for age, pregnancy, or heart, liver or kidney disease.',
  'It counts only doses charted in this case. It keeps no 24-hour total.',
  'It counts only doses charted in mg, or as a volume and a strength. A dose in another unit is not counted.',
  'It never stops a dose from being saved.',
];

// --- The setting: which table, and the rows of "our own table" ---

export interface OwnRowDraft {
  name: string;
  mgPerKg: string;
  maxMg: string;
  epiMgPerKg: string;
  epiMaxMg: string;
}

export interface LimitSettings {
  /** Null: the check is off. */
  tableId: LimitTableId | null;
  ownRows: OwnRowDraft[];
}

export const LIMIT_SETTINGS_KEY = 'anesthesia.prototype.laLimits';
export const DEFAULT_LIMIT_SETTINGS: LimitSettings = { tableId: null, ownRows: [] };

export function emptyOwnRow(): OwnRowDraft {
  return { name: '', mgPerKg: '', maxMg: '', epiMgPerKg: '', epiMaxMg: '' };
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Reads the stored setting. Anything unreadable means "off". */
export function parseLimitSettings(raw: string | null | undefined): LimitSettings {
  if (!raw) return DEFAULT_LIMIT_SETTINGS;
  try {
    const data = JSON.parse(raw) as { tableId?: unknown; ownRows?: unknown };
    const tableId =
      data.tableId === 'load_calc' || data.tableId === 'statpearls' || data.tableId === 'own' ? data.tableId : null;
    const ownRows = Array.isArray(data.ownRows)
      ? data.ownRows.map((r: Record<string, unknown>) => ({
          name: str(r?.name),
          mgPerKg: str(r?.mgPerKg),
          maxMg: str(r?.maxMg),
          epiMgPerKg: str(r?.epiMgPerKg),
          epiMaxMg: str(r?.epiMaxMg),
        }))
      : [];
    return { tableId, ownRows };
  } catch {
    return DEFAULT_LIMIT_SETTINGS;
  }
}

export function serializeLimitSettings(settings: LimitSettings): string {
  return JSON.stringify(settings);
}

/** A typed number above 0, or null. Reads a decimal comma and Arabic digits; a number that
 * could be read two ways ("2,500": 2.5 or 2500?) is null (`readTypedNumber`). */
export function readPositive(typed: string): number | null {
  const read = readTypedNumber(typed);
  return read.ok && read.value !== null && read.value > 0 ? read.value : null;
}

/** The id a drug is matched by: lower case, single spaces. */
export function nameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * A typed row of "our own table" as a limit row, or the reason it can't be used yet.
 * A row needs a name and at least one of mg per kg and a maximum in mg.
 */
export function readOwnRow(draft: OwnRowDraft, i18n: I18n = RECORD_ENGLISH): { ok: true; row: LimitRow } | { ok: false; error: string } {
  const { t } = i18nFor(i18n);
  const name = draft.name.trim();
  if (name === '') return { ok: false, error: t('Type the drug.') };
  const typed = [draft.mgPerKg, draft.maxMg, draft.epiMgPerKg, draft.epiMaxMg];
  if (typed.some((text) => isUnclearNumber(readTypedNumber(text)))) return { ok: false, error: typedNumberHelp(name, i18n) };
  const bad = (text: string) => text.trim() !== '' && readPositive(text) === null;
  if (typed.some(bad)) {
    return { ok: false, error: t('{name}: use numbers above 0.', { name }) };
  }
  const plain: Limit = { mgPerKg: readPositive(draft.mgPerKg), maxMg: readPositive(draft.maxMg) };
  if (plain.mgPerKg === null && plain.maxMg === null) {
    return { ok: false, error: t('{name}: type mg per kg, a maximum in mg, or both.', { name }) };
  }
  const epi: Limit = { mgPerKg: readPositive(draft.epiMgPerKg), maxMg: readPositive(draft.epiMaxMg) };
  return {
    ok: true,
    row: {
      key: canonicalDrugKey({ drug: name, drugKey: null }),
      name,
      plain,
      withEpinephrine: epi.mgPerKg === null && epi.maxMg === null ? null : epi,
    },
  };
}

/** The rows of "our own table" that can be used, and what is wrong with the others. */
export function readOwnRows(drafts: readonly OwnRowDraft[], i18n: I18n = RECORD_ENGLISH): { rows: LimitRow[]; errors: string[] } {
  const { t } = i18nFor(i18n);
  const rows: LimitRow[] = [];
  const errors: string[] = [];
  for (const draft of drafts) {
    const read = readOwnRow(draft, i18n);
    if (!read.ok) errors.push(read.error);
    else if (rows.some((r) => r.key === read.row.key)) errors.push(t('{name}: listed twice. The first row is used.', { name: read.row.name }));
    else rows.push(read.row);
  }
  return { rows, errors };
}

/**
 * The table the setting points at, or null when the check is off (or the own table has no
 * row at all). Rows of the own table that can't be read any more (saved earlier as 2,500,
 * which could mean 2.5 or 2500) are left out of the check, listed in `unreadable` and named in
 * a note, so the screens say which drugs are not checked instead of going quiet. When no row
 * can be read the table still comes back, with no rows, for the same reason.
 */
export function activeTable(settings: LimitSettings): LimitTable | null {
  if (settings.tableId === 'load_calc') return LOAD_CALC_TABLE;
  if (settings.tableId === 'statpearls') return STATPEARLS_TABLE;
  if (settings.tableId === 'own') {
    const { rows } = readOwnRows(settings.ownRows);
    const unreadable = unreadableOwnRows(settings.ownRows).filter((u) => !rows.some((r) => r.key === u.key));
    if (rows.length === 0 && unreadable.length === 0) return null;
    const notes = unreadable.map((u) => unreadableRowNote(u.name));
    return {
      id: 'own',
      name: 'Our own table',
      source: 'Typed on this phone.',
      sourceUrl: null,
      notes,
      rows,
      ...(unreadable.length > 0 ? { unreadable } : {}),
    };
  }
  return null;
}

/** Said for a saved row of the own table that can't be read any more. */
export function unreadableRowNote(name: string): string {
  return `${name}: this row of your own table can't be read (a number such as 2,500 could mean 2.5 or 2500), so ${name.toLowerCase()} is not checked. An admin can type it again as a plain number.`;
}

/** Rows of the own table with a number that could be read two ways, by drug. */
function unreadableOwnRows(drafts: readonly OwnRowDraft[]): { key: string; name: string }[] {
  const out: { key: string; name: string }[] = [];
  for (const draft of drafts) {
    const name = draft.name.trim();
    if (name === '') continue;
    const typed = [draft.mgPerKg, draft.maxMg, draft.epiMgPerKg, draft.epiMaxMg];
    if (!typed.some((text) => isUnclearNumber(readTypedNumber(text)))) continue;
    const key = canonicalDrugKey({ drug: name, drugKey: null });
    if (!out.some((u) => u.key === key)) out.push({ key, name });
  }
  return out;
}

// --- Matching a charted drug to a row ---

/**
 * Names that are the same drug as a table row. "Bupivacaine, heavy" is bupivacaine with glucose
 * for a spinal: its milligrams count as bupivacaine. (A question for the practitioner, noted in
 * prototype.md.)
 */
const SAME_DRUG: Readonly<Record<string, string>> = {
  'bupivacaine, heavy': 'bupivacaine',
};

/**
 * The id a charted drug is matched to a table row by: its name, lower case. A drug picked from
 * the list and the same name typed by hand match the same row.
 */
export function canonicalDrugKey(dose: Pick<CaseDose, 'drug' | 'drugKey'>): string {
  const key = nameKey(drugByKey(dose.drugKey)?.name ?? dose.drug);
  return SAME_DRUG[key] ?? key;
}

/** The table's row for a drug, or null: a drug not in the table gets no check and no message. */
export function rowFor(table: LimitTable | null, dose: Pick<CaseDose, 'drug' | 'drugKey'>): LimitRow | null {
  if (!table) return null;
  const key = canonicalDrugKey(dose);
  if (key === '') return null;
  return table.rows.find((r) => r.key === key) ?? null;
}

// --- Volume and strength: the one conversion the app makes ---

export type StrengthUnit = '%' | 'mg/mL';

/** mg in each mL. 1% is 10 mg/mL. */
export function mgPerMl(strength: number, unit: StrengthUnit): number {
  return unit === '%' ? strength * 10 : strength;
}

const clean = (n: number): number => Math.round(n * 1000) / 1000;

export interface VolumeDose {
  volumeMl: number;
  strength: number;
  strengthUnit: StrengthUnit;
  mgPerMl: number;
  mg: number;
  /** The strength as it goes on the record: "0.5%" or "5 mg/mL". */
  strengthText: string;
  /** The arithmetic, shown before saving and kept on the record. */
  working: string;
}

/**
 * A dose entered as a volume and a strength, in mg, with its working:
 * "20 mL × 0.5% (5 mg/mL) = 100 mg". Null until both numbers are typed.
 */
export function volumeDose(volumeTyped: string, strengthTyped: string, unit: StrengthUnit): VolumeDose | null {
  const volumeMl = readPositive(volumeTyped);
  const strength = readPositive(strengthTyped);
  if (volumeMl === null || strength === null) return null;
  const perMl = clean(mgPerMl(strength, unit));
  const mg = clean(volumeMl * perMl);
  const strengthText = unit === '%' ? `${formatAmount(strength)}%` : `${formatAmount(strength)} mg/mL`;
  const shown = unit === '%' ? `${strengthText} (${formatAmount(perMl)} mg/mL)` : strengthText;
  return {
    volumeMl,
    strength,
    strengthUnit: unit,
    mgPerMl: perMl,
    mg,
    strengthText,
    working: `${formatAmount(volumeMl)} mL × ${shown} = ${formatAmount(mg)} mg`,
  };
}

// --- The check ---

/** The limit in mg for one weight: the lower of mg per kg × weight and the table's maximum. */
export function limitMg(limit: Limit, weightKg: number | null): { mg: number; from: 'per_kg' | 'max' } | null {
  const byWeight = limit.mgPerKg !== null && weightKg !== null && weightKg > 0 ? limit.mgPerKg * weightKg : null;
  if (byWeight !== null && (limit.maxMg === null || byWeight < limit.maxMg)) return { mg: clean(byWeight), from: 'per_kg' };
  if (limit.maxMg !== null) return { mg: limit.maxMg, from: 'max' };
  return null;
}

/** The limit that applies to a dose: with epinephrine when the table has one, else the plain limit. */
export function limitFor(row: LimitRow, withEpinephrine: boolean): Limit {
  return withEpinephrine && row.withEpinephrine ? row.withEpinephrine : row.plain;
}

/** What the check needs of a dose. */
export type CheckedDose = Pick<CaseDose, 'drug' | 'drugKey' | 'dose' | 'unit' | 'withEpinephrine'>;

export interface DrugCheck {
  key: string;
  name: string;
  /** mg charted (and counted) in this case. */
  givenMg: number;
  /** givenMg per kg of chart weight; null without a weight. */
  mgPerKg: number | null;
  /** The limit for this weight, plain and with epinephrine, when the case used that kind. */
  plainLimit: { mg: number; from: 'per_kg' | 'max' } | null;
  epinephrineLimit: { mg: number; from: 'per_kg' | 'max' } | null;
  usedPlain: boolean;
  usedEpinephrine: boolean;
  /**
   * Share of the limit used, 1 = the limit. Each dose counts against the limit for its own
   * kind (plain or with epinephrine) and the shares are added. Null: no limit could be worked
   * out (our own table gives only mg per kg and the chart has no weight).
   */
  fraction: number | null;
  /** Doses of this drug charted in a unit other than mg, which are not counted. */
  notCounted: number;
}

export interface LimitCheck {
  table: LimitTable;
  weightKg: number | null;
  drugs: DrugCheck[];
  /** The drugs' shares added, when two or more local anesthetics were given. */
  togetherFraction: number | null;
}

/**
 * The check for a case: every table drug charted, its mg, and its share of the limit.
 * Struck entries don't count. Null when the check is off.
 */
export function checkLimits(
  table: LimitTable | null,
  doses: readonly CheckedDose[],
  weightKg: number | null,
): LimitCheck | null {
  if (!table) return null;
  const weight = weightKg !== null && weightKg > 0 ? weightKg : null;
  const out: DrugCheck[] = [];
  for (const dose of doses) {
    const row = rowFor(table, dose);
    if (!row) continue;
    let entry = out.find((d) => d.key === row.key);
    if (!entry) {
      entry = {
        key: row.key,
        name: row.name,
        givenMg: 0,
        mgPerKg: null,
        plainLimit: limitMg(row.plain, weight),
        epinephrineLimit: limitMg(limitFor(row, true), weight),
        usedPlain: false,
        usedEpinephrine: false,
        fraction: 0,
        notCounted: 0,
      };
      out.push(entry);
    }
    if (dose.unit.trim().toLowerCase() !== 'mg') {
      entry.notCounted += 1;
      continue;
    }
    const epi = dose.withEpinephrine === true;
    const limit = epi ? entry.epinephrineLimit : entry.plainLimit;
    if (epi) entry.usedEpinephrine = true;
    else entry.usedPlain = true;
    // A dose of 0 (the form before a number is typed) shows the limit and adds nothing.
    if (!(dose.dose > 0)) continue;
    entry.givenMg = clean(entry.givenMg + dose.dose);
    entry.fraction = limit === null || entry.fraction === null ? null : entry.fraction + dose.dose / limit.mg;
  }
  for (const d of out) d.mgPerKg = weight === null ? null : d.givenMg / weight;
  const counted = out.filter((d) => d.givenMg > 0);
  const togetherFraction =
    counted.length >= 2 && counted.every((d) => d.fraction !== null)
      ? counted.reduce((sum, d) => sum + (d.fraction ?? 0), 0)
      : null;
  return { table, weightKg: weight, drugs: out, togetherFraction };
}

/** The check for what is on the record: struck entries left out, oldest first. */
export function checkCase(table: LimitTable | null, doses: readonly CaseDose[], weightKg: number | null): LimitCheck | null {
  return checkLimits(table, byHappened(active(doses)), weightKg);
}

/** Over means past the limit; exactly at the limit is not over. */
export function isOver(fraction: number | null): boolean {
  return fraction !== null && fraction > 1 + 1e-9;
}

/**
 * The share as a whole percent. Rounded away from the limit, so the number shown is above 100
 * exactly when the limit is passed: 99.6% reads 99, 100.2% reads 101.
 */
export function percentOf(fraction: number): number {
  return isOver(fraction) ? Math.ceil(fraction * 100 - 1e-7) : Math.floor(fraction * 100 + 1e-7);
}

function limitText(limit: { mg: number; from: 'per_kg' | 'max' }, perKg: number | null, weightKg: number | null, i18n: I18n): string {
  const { t, value } = i18nFor(i18n);
  if (limit.from === 'per_kg' && perKg !== null && weightKg !== null) {
    // Numbers and units only: one run, never translated or reordered.
    return value(`${formatAmount(limit.mg)} mg (${formatAmount(perKg)} mg per kg × ${formatAmount(weightKg)} kg)`);
  }
  return t("{amount} (the table's maximum)", { amount: `${formatAmount(limit.mg)} mg` });
}

/**
 * The lines shown for one drug: mg, mg per kg, the limit for this weight, percent of the limit.
 * On the now view the mg are what was "given"; on the dose form they include the dose being
 * typed ("with this dose").
 */
export function drugCheckLines(
  check: LimitCheck,
  drug: DrugCheck,
  wording: 'given' | 'with this dose' = 'given',
  i18n: I18n = RECORD_ENGLISH,
): string[] {
  const { t, plural } = i18nFor(i18n);
  const row = check.table.rows.find((r) => r.key === drug.key);
  const lines: string[] = [];
  const amount = `${formatAmount(drug.givenMg)} mg`;
  const perKg = drug.mgPerKg === null ? null : `${formatAmount(Math.round(drug.mgPerKg * 100) / 100)} mg per kg`;
  if (drug.givenMg <= 0) lines.push(t('{drug}: none counted yet', { drug: drug.name }));
  else if (wording === 'given') {
    lines.push(perKg === null ? t('{drug}: {amount} given', { drug: drug.name, amount }) : t('{drug}: {amount} given ({perKg})', { drug: drug.name, amount, perKg }));
  } else {
    lines.push(perKg === null ? t('{drug}: {amount} with this dose', { drug: drug.name, amount }) : t('{drug}: {amount} with this dose ({perKg})', { drug: drug.name, amount, perKg }));
  }
  const both = drug.usedPlain && drug.usedEpinephrine;
  if (row && (drug.usedPlain || !drug.usedEpinephrine)) {
    lines.push(
      drug.plainLimit
        ? both
          ? t('Limit without epinephrine: {limit}', { limit: limitText(drug.plainLimit, row.plain.mgPerKg, check.weightKg, i18n) })
          : t('Limit: {limit}', { limit: limitText(drug.plainLimit, row.plain.mgPerKg, check.weightKg, i18n) })
        : t('No limit can be worked out: the table gives only mg per kg and the chart has no weight'),
    );
  }
  if (row && drug.usedEpinephrine) {
    lines.push(
      drug.epinephrineLimit
        ? row.withEpinephrine
          ? t('Limit with epinephrine: {limit}', { limit: limitText(drug.epinephrineLimit, limitFor(row, true).mgPerKg, check.weightKg, i18n) })
          : t('Limit with epinephrine: {limit} (the table has none of its own)', { limit: limitText(drug.epinephrineLimit, limitFor(row, true).mgPerKg, check.weightKg, i18n) })
        : t('No limit can be worked out: the table gives only mg per kg and the chart has no weight'),
    );
  }
  if (drug.fraction !== null && drug.givenMg > 0) lines.push(t('{percent}% of the limit', { percent: percentOf(drug.fraction) }));
  if (drug.notCounted > 0) {
    lines.push(plural(drug.notCounted, { one: '# dose not in mg is not counted', other: '# doses not in mg are not counted' }));
  }
  return lines;
}

export function togetherLine(check: LimitCheck, i18n: I18n = RECORD_ENGLISH): string | null {
  const { t } = i18nFor(i18n);
  return check.togetherFraction === null ? null : t('Together: {percent}% (percentages added)', { percent: percentOf(check.togetherFraction) });
}

/**
 * The check as the dose form shows it: what is on the record plus the dose being typed
 * (`next.dose` is 0 until a number is typed, which shows the limit and adds nothing).
 */
export function previewCheck(
  table: LimitTable | null,
  doses: readonly CaseDose[],
  next: CheckedDose,
  weightKg: number | null,
): { check: LimitCheck; drug: DrugCheck } | null {
  const row = rowFor(table, next);
  if (!table || !row) return null;
  const check = checkLimits(table, [...byHappened(active(doses)), next], weightKg);
  const drug = check?.drugs.find((d) => d.key === row.key);
  return check && drug ? { check, drug } : null;
}

/** True when anything in the check is past its limit. */
export function anyOver(check: LimitCheck | null): boolean {
  return !!check && (check.drugs.some((d) => isOver(d.fraction)) || isOver(check.togetherFraction));
}

/**
 * The question asked before saving a dose that takes a drug (or the local anesthetics together)
 * past the limit. Null: nothing to ask. Saving is never refused.
 */
export function overLimitQuestion(
  table: LimitTable | null,
  doses: readonly CaseDose[],
  next: CheckedDose,
  weightKg: number | null,
  i18n: I18n = RECORD_ENGLISH,
): string | null {
  const { t } = i18nFor(i18n);
  const preview = next.dose > 0 ? previewCheck(table, doses, next, weightKg) : null;
  if (!preview) return null;
  const { check: after, drug } = preview;
  if (isOver(drug.fraction)) {
    return t('This takes {drug} to {percent}% of the limit in your table. Save anyway?', { drug: drug.name.toLowerCase(), percent: percentOf(drug.fraction ?? 0) });
  }
  if (isOver(after.togetherFraction)) {
    return t('This takes the local anesthetics together to {percent}% of the limit in your table (percentages added). Save anyway?', { percent: percentOf(after.togetherFraction ?? 0) });
  }
  return null;
}

/** One row of a table as text, for the settings screen: the numbers next to their source. */
export function rowText(row: LimitRow): string[] {
  const one = (limit: Limit): string => {
    const parts: string[] = [];
    if (limit.mgPerKg !== null) parts.push(`${formatAmount(limit.mgPerKg)} mg per kg`);
    if (limit.maxMg !== null) parts.push(`at most ${formatAmount(limit.maxMg)} mg`);
    return parts.join(', ');
  };
  const lines = [`${row.name}: ${one(row.plain)}`];
  if (row.withEpinephrine) lines.push(`${row.name} with epinephrine: ${one(row.withEpinephrine)}`);
  return lines;
}
