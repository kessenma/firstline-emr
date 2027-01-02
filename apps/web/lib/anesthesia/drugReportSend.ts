// apps/web/lib/anesthesia/drugReportSend.ts
//
// Drugs on a mission, the page for local staff (docs/features/anesthesia/drugs-on-a-mission,
// phase DR5, D8 and D9): what the page outside sign-in is given, and the rule for what a send
// from it may hold. Pure, so the rule is tested without a request, the way the pharmacist's
// page keeps its write rule apart (lib/rx/pharmacyWrite.ts). Nothing here reads a database, a
// session or a secret, so the page's own components can import its limits.
//
// A send is checked whole, on the server, before anything is stored: every text has a cap and
// is text (no control characters), a number is a whole number from 1 to 999999 read by the
// sheet's own reader and only for a row that has a count unit, and any field that is not listed
// here refuses the whole send. Text is stored as it was sent and shown as text, never as markup.
// A reported number is never added to, compared with or sorted beside another.
import { DRUG_SHEET_LIMITS, ON_SITE_VALUES, readSheetNumber, type OnSite } from "@firstline/shared/anesthesia";
import type { StoredReport, StoredReportAddedName, StoredReportLine } from "@/db/schema/missionDrugReports";

/** The page a link opens, the two routes it calls, and the route of the people who keep the sheet. */
export const DRUG_REPORT_PAGE_PREFIX = "/mission-drugs/";
export const DRUG_REPORT_API_PREFIX = "/api/mission-drug-report/";
export const DRUG_REPORTS_PATH = "/api/anesthesia/drug-reports";

export const DRUG_REPORT_DAYS = [3, 7, 14] as const;
export type DrugReportDays = (typeof DRUG_REPORT_DAYS)[number];

export const DRUG_REPORT_LIMITS = {
  /** Random bytes of a link's id: 64 hex characters. */
  linkIdBytes: 32,
  defaultDays: 7,
  /** Links of one mission that can be open at once. */
  openLinks: 5,
  /** Sends one link takes. */
  sends: 10,
  /** Names a sender may add beside the sheet's rows. */
  addedNames: 20,
  personName: 120,
  personRole: 80,
  addedName: 120,
  /** A note is short enough to be taken onto a row's on-site note as it is. */
  note: DRUG_SHEET_LIMITS.amountNote,
  /** The whole body of a send, in bytes. */
  bodyBytes: 262_144,
  /** Links of one mission a keeper is shown. */
  listed: 50,
} as const;

// ── What the page is given (the phase file's point 4, and nothing else) ────────────────────

export const LOCAL_REPORT_PAGE_FIELDS = ["organizationName", "missionName", "askedByName", "rows"] as const;
export const LOCAL_REPORT_ROW_FIELDS = ["name", "strength", "unit"] as const;

/** One row of the sheet as someone outside is shown it: the drug, its strength as typed, its count unit. */
export interface LocalReportRow {
  name: string;
  strength: string | null;
  unit: string | null;
}

/** Everything the page outside sign-in is given. No patient, no case, no account, no number or note of the sheet. */
export interface LocalReportPage {
  organizationName: string;
  missionName: string | null;
  askedByName: string | null;
  rows: LocalReportRow[];
}

/** What a sheet row hands the page and the send rule: its name, strength and unit, and its id for the server's own use. */
export interface SheetRowFacts {
  id: string;
  name: string;
  strength: string | null;
  amountUnit: string | null;
}

/** The page's answer, built field by field so nothing else of a row or a mission can ride along. */
export function localReportPageOf(facts: { organizationName: string; missionName: string | null; askedByName: string | null; rows: readonly SheetRowFacts[] }): LocalReportPage {
  return {
    organizationName: facts.organizationName,
    missionName: facts.missionName,
    askedByName: facts.askedByName,
    rows: facts.rows.map((row) => ({ name: row.name, strength: row.strength, unit: row.amountUnit })),
  };
}

// ── The rule for a send ────────────────────────────────────────────────────────────────────

export interface ReportSend {
  senderName: string;
  senderRole: string | null;
  report: StoredReport;
}

/** A send is taken whole or refused whole. A refusal says nothing about why. */
export type ReportSendRead = { ok: true; value: ReportSend } | { ok: false };

const REFUSED: ReportSendRead = { ok: false };
const TOP_KEYS = ["senderName", "senderRole", "lines", "added"];
const LINE_KEYS = ["name", "strength", "onSite", "amount", "unit", "note"];
const ADDED_KEYS = ["name", "note"];

/** Control characters, line and paragraph separators: none belongs in a name or a short note. */
const NOT_TEXT = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** Trimmed text of at most `max` characters, null for nothing, undefined for anything that is not such text. */
export function plainText(v: unknown, max: number): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return undefined;
  const typed = v.trim();
  if (typed === "") return null;
  if (typed.length > max || NOT_TEXT.test(typed)) return undefined;
  return typed;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const onlyKeys = (b: Record<string, unknown>, keys: readonly string[]) => Object.keys(b).every((k) => keys.includes(k));
const rowKey = (name: string, strength: string | null) => JSON.stringify([name, strength]);

/** Whether the raw body of a send is within the size cap, by its bytes. */
export function reportBodyWithinCap(raw: string): boolean {
  return new TextEncoder().encode(raw).length <= DRUG_REPORT_LIMITS.bodyBytes;
}

function readLine(raw: unknown, rows: ReadonlyMap<string, SheetRowFacts>, seen: Set<string>): StoredReportLine | null {
  if (!isObject(raw) || !onlyKeys(raw, LINE_KEYS)) return null;
  const name = plainText(raw.name, DRUG_SHEET_LIMITS.name);
  const strength = plainText(raw.strength, DRUG_SHEET_LIMITS.strength);
  if (!name || strength === undefined) return null;
  // A line answers one row of this sheet, named as the page showed it, and each row once.
  const row = rows.get(rowKey(name, strength));
  if (!row || seen.has(row.id)) return null;
  seen.add(row.id);
  const onSite: OnSite | null = typeof raw.onSite === "string" && (ON_SITE_VALUES as readonly string[]).includes(raw.onSite) ? (raw.onSite as OnSite) : null;
  const note = plainText(raw.note, DRUG_REPORT_LIMITS.note);
  const unit = plainText(raw.unit, DRUG_SHEET_LIMITS.amountUnit);
  // The sheet's own reader: a whole number from 1 to 999999 in digits, never rounded or cut to fit.
  const counted = typeof raw.amount === "boolean" ? undefined : readSheetNumber(raw.amount);
  if (onSite === null || note === undefined || unit === undefined || counted === undefined) return null;
  if (counted === null) return { rowId: row.id, name: row.name, strength: row.strength, onSite, amount: null, unit: null, note };
  // A number goes with Yes, on a row that has a count unit, in the unit the sender was shown.
  if (onSite !== "yes" || row.amountUnit === null || unit !== row.amountUnit) return null;
  return { rowId: row.id, name: row.name, strength: row.strength, onSite, amount: counted, unit: row.amountUnit, note };
}

function readAdded(raw: unknown, seen: Set<string>): StoredReportAddedName | null {
  // A name someone added carries a note and never a number: any other field refuses the send.
  if (!isObject(raw) || !onlyKeys(raw, ADDED_KEYS)) return null;
  const name = plainText(raw.name, DRUG_REPORT_LIMITS.addedName);
  const note = plainText(raw.note, DRUG_REPORT_LIMITS.note);
  if (!name || note === undefined || seen.has(name.toLowerCase())) return null;
  seen.add(name.toLowerCase());
  return { name, note };
}

/**
 * Reads the body of a send against the sheet's rows as they are now. Anything outside the rule
 * refuses the whole send: a field that is not listed, a text over its cap, a row the sheet does
 * not hold or named twice, more added names than allowed, a number that is not whole and in
 * range or that stands on a row without a count unit.
 */
export function readReportSend(body: unknown, sheet: readonly SheetRowFacts[]): ReportSendRead {
  if (!isObject(body) || !onlyKeys(body, TOP_KEYS)) return REFUSED;
  const senderName = plainText(body.senderName, DRUG_REPORT_LIMITS.personName);
  const senderRole = plainText(body.senderRole, DRUG_REPORT_LIMITS.personRole);
  if (!senderName || senderRole === undefined) return REFUSED;
  const rawLines = body.lines ?? [];
  const rawAdded = body.added ?? [];
  if (!Array.isArray(rawLines) || !Array.isArray(rawAdded)) return REFUSED;
  if (rawLines.length > sheet.length || rawAdded.length > DRUG_REPORT_LIMITS.addedNames) return REFUSED;
  if (rawLines.length === 0 && rawAdded.length === 0) return REFUSED;
  const rows = new Map(sheet.map((row) => [rowKey(row.name, row.strength), row]));
  const lines: StoredReportLine[] = [];
  const seenRows = new Set<string>();
  for (const raw of rawLines) {
    const line = readLine(raw, rows, seenRows);
    if (!line) return REFUSED;
    lines.push(line);
  }
  const added: StoredReportAddedName[] = [];
  const seenNames = new Set<string>();
  for (const raw of rawAdded) {
    const name = readAdded(raw, seenNames);
    if (!name) return REFUSED;
    added.push(name);
  }
  return { ok: true, value: { senderName, senderRole, report: { lines, added } } };
}

// ── What the people who keep the sheet are sent ────────────────────────────────────────────

/** How a link stands, worked out by the server on every read. */
export type DrugReportLinkState = "open" | "ended" | "expired" | "locked" | "mission_completed";

export interface DrugReportLineView extends StoredReportLine {
  /** `row:<id>`: what a take names. */
  key: string;
  taken: boolean;
  /** The row's count unit as the sheet has it now; null when it has none, or the row is gone. */
  rowUnit: string | null;
}

export interface DrugReportAddedView extends StoredReportAddedName {
  /** `added:<position>`: what a take names. */
  key: string;
  taken: boolean;
}

/** One link and its report, as a person who keeps the sheet is sent it. */
export interface DrugReportView {
  id: string;
  forName: string;
  forRole: string | null;
  madeByName: string | null;
  madeAt: string;
  expiresAt: string;
  link: DrugReportLinkState;
  state: "open" | "sent" | "taken" | "set_aside" | "ended";
  /** How often the code was passed, and how often a report was sent. Counts of the record of use. */
  opened: number;
  sent: number;
  senderName: string | null;
  senderRole: string | null;
  sentAt: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  lines: DrugReportLineView[];
  added: DrugReportAddedView[];
}

export interface DrugReportsResponse {
  reports: DrugReportView[];
  /** Whether one more link can be made now. */
  canMake: boolean;
}

/** The answer to making a link: the link and its code, shown this once and kept nowhere in the clear. */
export interface DrugReportMadeResponse extends DrugReportsResponse {
  made: { id: string; link: string; code: string };
}

/** A send that a later one took the place of. */
export interface DrugReportEarlierView {
  senderName: string | null;
  senderRole: string | null;
  sentAt: string | null;
  lines: StoredReportLine[];
  added: StoredReportAddedName[];
}

/** The answer to a take: which lines could not be taken, and why, beside the reports as they stand. */
export interface DrugReportTakeResponse extends DrugReportsResponse {
  /** Keys of lines left as they were: the row's unit is another now, the name is already on the sheet, or the sheet is full. */
  left: { key: string; why: "unit_changed" | "exists" | "full" | "gone" | "not_kept" }[];
}

export const DRUG_REPORT_MESSAGES = {
  tooManyLinks: `A mission has at most ${DRUG_REPORT_LIMITS.openLinks} open links. End one first.`,
  missionCompleted: "This mission is completed. A link cannot be made for it.",
  nothingSent: "Nothing has been sent through this link yet.",
  alreadyEnded: "This link has ended.",
} as const;
