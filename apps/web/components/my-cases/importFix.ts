// apps/web/components/my-cases/importFix.ts
//
// The fix-the-rows step of the case import (Q29): each spreadsheet row's cells as typed, the
// values fixed on reading (a day written 29/12/2026, a room in other capitals), and what still
// stops a row, each with its fix when one is known. Same issue shape and cells as the patient
// upload (components/create-patient/csvMatch.ts, csvRowFix.tsx). Pure, so the rules are tested here.

import {
  importRowFromCells,
  isValidDay,
  normaliseImportDay,
  type ImportCells,
  type ImportColumn,
  type ImportRow,
} from "@firstline/shared/my-cases";
import { findCaseInsensitiveMatch, findClosestMatch, validateDOB, type ValidationIssue } from "../create-patient/csvMatch";

export interface FixContext {
  /** The mission's rooms; empty when the mission has none (any room is taken then). */
  rooms: readonly string[];
}

/** A row of the fix table: its spreadsheet line and its cells. */
export interface FixRow {
  line: number;
  cells: ImportCells;
}

/** The columns the fix table shows: the day and operation always, the rest when the file has them. */
export const FIX_COLUMNS: ReadonlyArray<{ key: ImportColumn; label: string; width: string }> = [
  { key: "mrn", label: "Record", width: "w-24" },
  { key: "firstName", label: "First name", width: "w-28" },
  { key: "lastName", label: "Last name", width: "w-28" },
  { key: "dob", label: "Born", width: "w-28" },
  { key: "plannedOn", label: "Day", width: "w-28" },
  { key: "operation", label: "Operation", width: "w-40" },
  { key: "room", label: "Room", width: "w-24" },
  { key: "listPosition", label: "Order", width: "w-16" },
  { key: "plannedMinutes", label: "Minutes", width: "w-20" },
  { key: "standby", label: "Standby", width: "w-20" },
  { key: "surgeonEmail", label: "Surgeon email", width: "w-40" },
  { key: "anesthesiaName", label: "Anesthesia", width: "w-32" },
];

export const STANDBY_CHOICES = ["", "yes", "no"];
const STANDBY_WORDS: Record<string, string> = { y: "yes", yes: "yes", true: "yes", "1": "yes", x: "yes", n: "no", no: "no", false: "no", "0": "no" };

export function fixColumnsFor(rows: readonly FixRow[]): typeof FIX_COLUMNS {
  return FIX_COLUMNS.filter((c) => c.key === "plannedOn" || c.key === "operation" || rows.some((r) => r.cells[c.key] !== undefined));
}

/**
 * Values fixed on reading, as the patient upload does: a day or date of birth written another
 * way, a room in other capitals, a standby mark. Returns the fixed cells and one "corrected"
 * issue per change.
 */
export function autoCorrect(row: FixRow, ctx: FixContext): { row: FixRow; corrected: ValidationIssue[] } {
  const cells: ImportCells = { ...row.cells };
  const corrected: ValidationIssue[] = [];
  const fix = (field: ImportColumn, to: string) => {
    const from = cells[field] ?? "";
    if (from === to) return;
    corrected.push({ row: row.line, field, originalValue: from, correctedValue: to, type: "corrected" });
    cells[field] = to;
  };
  for (const field of ["plannedOn", "dob"] as const) {
    const v = cells[field];
    if (v) {
      const n = normaliseImportDay(v);
      if (isValidDay(n)) fix(field, n);
    }
  }
  if (cells.room && ctx.rooms.length > 0) {
    const m = findCaseInsensitiveMatch(cells.room, [...ctx.rooms]);
    if (m) fix("room", m);
  }
  if (cells.standby) {
    const w = STANDBY_WORDS[cells.standby.trim().toLowerCase()];
    if (w) fix("standby", w);
  }
  return { row: { ...row, cells }, corrected };
}

const WHOLE = /^\d+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Digits of a cell such as "90 min" (a fix to offer), or undefined. */
function digitsOf(v: string): string | undefined {
  const m = /\d+/.exec(v);
  return m ? String(Number(m[0])) : undefined;
}

/** What stops this row from being imported, each with its fix when one is known. */
export function rowErrors(row: FixRow, ctx: FixContext): ValidationIssue[] {
  const c = row.cells;
  const out: ValidationIssue[] = [];
  const err = (field: ImportColumn, extra: Partial<ValidationIssue> = {}) =>
    out.push({ row: row.line, field, originalValue: c[field] ?? "", type: "error", ...extra });
  const v = (k: ImportColumn) => (c[k] ?? "").trim();

  if (!v("plannedOn")) err("plannedOn", { message: "the day is empty" });
  else if (!isValidDay(normaliseImportDay(v("plannedOn")))) err("plannedOn", { message: `"${v("plannedOn")}" is not a day (write 2027-01-25 or 25/01/2027)` });
  if (!v("operation")) err("operation", { message: "the operation is empty" });
  if (!v("mrn") && !(v("firstName") && v("lastName") && v("dob")))
    err("mrn", { message: "needs a record number, or first name, last name and date of birth" });
  if (v("dob")) {
    const d = validateDOB(normaliseImportDay(v("dob")));
    if (!d.valid) err("dob", d.suggestedValue ? { suggestedValue: d.suggestedValue } : { message: `"${v("dob")}" is not a date of birth` });
  }
  if (v("room") && ctx.rooms.length > 0 && !ctx.rooms.includes(v("room"))) {
    const near = findClosestMatch(v("room"), [...ctx.rooms]);
    err("room", near ? { suggestedValue: near } : { message: `"${v("room")}" is not one of the mission's rooms (${ctx.rooms.join(", ")})` });
  }
  if (v("listPosition") && (!WHOLE.test(v("listPosition")) || Number(v("listPosition")) < 1)) {
    const d = digitsOf(v("listPosition"));
    err("listPosition", d && Number(d) >= 1 ? { suggestedValue: d } : { message: "the order is not a whole number" });
  }
  if (v("plannedMinutes")) {
    const n = Number(v("plannedMinutes"));
    if (!WHOLE.test(v("plannedMinutes")) || n < 1 || n > 1440) {
      const d = digitsOf(v("plannedMinutes"));
      err("plannedMinutes", d && Number(d) >= 1 && Number(d) <= 1440 ? { suggestedValue: d } : { message: "the minutes are not a whole number from 1 to 1440" });
    }
  }
  if (v("standby") && !STANDBY_CHOICES.includes(v("standby").toLowerCase())) err("standby", { message: 'standby is "yes", "no" or empty' });
  if (v("surgeonEmail") && !EMAIL.test(v("surgeonEmail"))) err("surgeonEmail", { message: `"${v("surgeonEmail")}" is not an email address` });
  return out;
}

/** The rows the import route takes, from the fixed cells. */
export function rowsForImport(rows: readonly FixRow[]): ImportRow[] {
  return rows.map((r) => importRowFromCells(r.cells).row);
}

/** One cell changed (the issue for that cell goes until the rows are checked again). */
export function setCell(rows: readonly FixRow[], line: number, field: ImportColumn, value: string): FixRow[] {
  return rows.map((r) => (r.line === line ? { ...r, cells: { ...r.cells, [field]: value } } : r));
}
