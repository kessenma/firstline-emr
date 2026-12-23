// apps/web/lib/patient/chartAccessQuery.ts
//
// Reading the record of chart access for the admin view (GET /api/admin/GET/chart-access):
// filters by person, patient (id or name), date and action, a page of rows, the people who
// appear in it, and a CSV export. Patients show as initials plus their id, as elsewhere in
// the admin; searching by name matches the full name on the server.

import { and, count, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { chartAccessLog, patients, users } from "@/db/schema";
import {
  CHART_ACCESS_ACTION_LABELS,
  isChartAccessAction,
  type ChartAccessAction,
  type ChartAccessRecordRow,
  type ChartAccessSource,
} from "@firstline/shared/care-team";
import { getAnonymizedName } from "@firstline/shared/patient-utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PAGE_SIZE_MAX = 200;
export const CSV_ROWS_MAX = 50_000;

export interface ChartAccessFilters {
  userId: string | null;
  patientId: string | null;
  /** Part of the patient's first or last name. */
  patientName: string | null;
  from: Date | null;
  to: Date | null;
  action: ChartAccessAction | null;
  /**
   * Rows the reader may see, set by the route, never by the query string. A demo leaves other
   * visitors' own accounts out (lib/demo/visitorTargets.ts); elsewhere it is unset.
   */
  visible?: SQL;
}

function dateParam(value: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d : null;
}

/** The filters from the admin view's query string; anything malformed is left out. */
export function parseChartAccessFilters(params: URLSearchParams): ChartAccessFilters {
  const userId = params.get("userId");
  const patientId = params.get("patientId");
  const name = params.get("patient")?.trim() ?? "";
  const action = params.get("action");
  return {
    userId: userId && UUID.test(userId) ? userId : null,
    patientId: patientId && UUID.test(patientId) ? patientId : null,
    patientName: name.length >= 2 ? name.slice(0, 80) : null,
    from: dateParam(params.get("from")),
    to: dateParam(params.get("to")),
    action: isChartAccessAction(action) ? action : null,
  };
}

function likeEscape(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function whereOf(f: ChartAccessFilters): SQL | undefined {
  const conditions: SQL[] = [];
  if (f.userId) conditions.push(eq(chartAccessLog.userId, f.userId));
  if (f.patientId) conditions.push(eq(chartAccessLog.patientId, f.patientId));
  if (f.patientName) {
    const term = `%${likeEscape(f.patientName)}%`;
    const byName = or(
      ilike(patients.firstName, term),
      ilike(patients.lastName, term),
      sql`(coalesce(${patients.firstName}, '') || ' ' || coalesce(${patients.lastName}, '')) ilike ${term}`,
    );
    if (byName) conditions.push(byName);
  }
  if (f.from) conditions.push(gte(chartAccessLog.occurredAt, f.from));
  if (f.to) conditions.push(lte(chartAccessLog.occurredAt, f.to));
  if (f.action) conditions.push(eq(chartAccessLog.action, f.action));
  if (f.visible) conditions.push(f.visible);
  return conditions.length > 0 ? and(...conditions) : undefined;
}

const rowColumns = {
  id: chartAccessLog.id,
  occurredAt: chartAccessLog.occurredAt,
  recordedAt: chartAccessLog.recordedAt,
  action: chartAccessLog.action,
  source: chartAccessLog.source,
  reason: chartAccessLog.reason,
  userId: chartAccessLog.userId,
  userFirstName: users.firstName,
  userLastName: users.lastName,
  userEmail: users.email,
  patientId: chartAccessLog.patientId,
  patientFirstName: patients.firstName,
  patientLastName: patients.lastName,
};

type RawRow = {
  id: string;
  occurredAt: Date;
  recordedAt: Date;
  action: string;
  source: string;
  reason: string | null;
  userId: string;
  userFirstName: string | null;
  userLastName: string | null;
  userEmail: string | null;
  patientId: string;
  patientFirstName: string | null;
  patientLastName: string | null;
};

export function toRecordRow(r: RawRow): ChartAccessRecordRow {
  const userName = [r.userFirstName, r.userLastName].filter(Boolean).join(" ").trim();
  const patientKnown = r.patientFirstName !== null || r.patientLastName !== null;
  return {
    id: r.id,
    occurredAt: r.occurredAt.toISOString(),
    recordedAt: r.recordedAt.toISOString(),
    action: r.action as ChartAccessAction,
    source: r.source as ChartAccessSource,
    reason: r.reason,
    user: { id: r.userId, name: userName || null, email: r.userEmail },
    patient: {
      id: r.patientId,
      displayName: patientKnown ? getAnonymizedName(r.patientFirstName, r.patientLastName) : null,
    },
  };
}

function baseQuery() {
  return db
    .select(rowColumns)
    .from(chartAccessLog)
    .leftJoin(users, eq(users.id, chartAccessLog.userId))
    .leftJoin(patients, eq(patients.id, chartAccessLog.patientId));
}

export async function readChartAccessPage(
  filters: ChartAccessFilters,
  page: number,
  pageSize: number,
): Promise<{ rows: ChartAccessRecordRow[]; total: number }> {
  const where = whereOf(filters);
  const rows = await baseQuery()
    .where(where)
    .orderBy(desc(chartAccessLog.occurredAt), desc(chartAccessLog.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ total }] = await db
    .select({ total: count() })
    .from(chartAccessLog)
    .leftJoin(patients, eq(patients.id, chartAccessLog.patientId))
    .where(where);
  return { rows: (rows as RawRow[]).map(toRecordRow), total: Number(total) };
}

export async function readChartAccessForExport(
  filters: ChartAccessFilters,
): Promise<ChartAccessRecordRow[]> {
  const rows = await baseQuery()
    .where(whereOf(filters))
    .orderBy(desc(chartAccessLog.occurredAt), desc(chartAccessLog.id))
    .limit(CSV_ROWS_MAX);
  return (rows as RawRow[]).map(toRecordRow);
}

/** The people who appear in the record, for the person filter (`visible` as in the filters). */
export async function chartAccessPeople(
  visible?: SQL,
): Promise<{ id: string; name: string | null; email: string | null }[]> {
  const rows = await db
    .selectDistinct({
      id: chartAccessLog.userId,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
    })
    .from(chartAccessLog)
    .leftJoin(users, eq(users.id, chartAccessLog.userId))
    .where(visible)
    .limit(1000);
  return rows
    .map((r) => ({
      id: r.id,
      name: [r.firstName, r.lastName].filter(Boolean).join(" ").trim() || null,
      email: r.email,
    }))
    .sort((a, b) => (a.name ?? a.email ?? a.id).localeCompare(b.name ?? b.email ?? b.id));
}

function csvCell(value: string | null | undefined): string {
  const text = value ?? "";
  // Spreadsheet formulas: a leading = + - @ is read as text.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const CHART_ACCESS_CSV_HEADER = [
  "occurred_at",
  "recorded_at",
  "action",
  "what",
  "source",
  "person",
  "person_email",
  "person_id",
  "patient",
  "patient_id",
  "reason",
];

export function chartAccessCsv(rows: ChartAccessRecordRow[]): string {
  const lines = [CHART_ACCESS_CSV_HEADER.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.occurredAt,
        r.recordedAt,
        r.action,
        CHART_ACCESS_ACTION_LABELS[r.action] ?? r.action,
        r.source,
        r.user.name,
        r.user.email,
        r.user.id,
        r.patient.displayName,
        r.patient.id,
        r.reason,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}
