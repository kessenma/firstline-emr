// apps/mobile/src/utils/admin/chartAccess.ts
//
// The rules behind the phone's Chart Access Record section (docs/features/admin-parity, M6b),
// the same as the web's (sections/chart-access/ChartAccessRecordViewModel.ts): the filters and
// the query string they make, the pages of the record, the 24-hour looks running now, and the
// retention choice. Pure (no React Native imports); the calls are in ./chartAccessApi.ts.

import {
  CHART_ACCESS_RETENTION_CHOICES,
  isChartAccessAction,
  type ChartAccessAction,
  type ChartAccessRecordRow,
  type ChartLook,
} from '@firstline/shared/care-team';

/** Rows asked for per page (the web's page size). */
export const CHART_ACCESS_PAGE_SIZE = 50;

/** A name part shorter than this is not sent (the route ignores it too). */
export const PATIENT_FILTER_MIN = 2;

export interface ChartAccessPerson {
  id: string;
  name: string | null;
  email: string | null;
}

/** A 24-hour look running now, with who started it and on which patient. */
export interface AdminLook extends ChartLook {
  user: ChartAccessPerson;
  patient: { id: string; displayName: string };
}

export interface ChartAccessFilters {
  userId: string;
  patientId: string;
  /** Part of a patient's name. */
  patient: string;
  /** yyyy-mm-dd, the admin's own day. */
  from: string;
  to: string;
  action: ChartAccessAction | '';
}

export const NO_CHART_ACCESS_FILTERS: ChartAccessFilters = {
  userId: '',
  patientId: '',
  patient: '',
  from: '',
  to: '',
  action: '',
};

/** Whether any filter is set (the Clear button shows, and the empty text changes). */
export function chartAccessFiltered(f: ChartAccessFilters): boolean {
  return !!(f.userId || f.patientId || f.patient.trim() || f.from || f.to || f.action);
}

/** How many filters are set, for the Filters button. */
export function chartAccessFilterCount(f: ChartAccessFilters): number {
  return [f.userId, f.patientId || f.patient.trim(), f.from, f.to, f.action].filter(Boolean).length;
}

function localDay(text: string, endOfDay: boolean): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const d = endOfDay
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999)
    : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
  return d.getMonth() === Number(m[2]) - 1 ? d : null;
}

/**
 * The query string for the record route, as the web makes it: a date becomes the start (from)
 * or the end (to) of that day on the phone's clock, sent as an ISO time.
 */
export function chartAccessQuery(filters: ChartAccessFilters, extra: Record<string, string> = {}): string {
  const params: [string, string][] = Object.entries(extra);
  if (filters.userId) params.push(['userId', filters.userId]);
  if (filters.patientId) params.push(['patientId', filters.patientId]);
  const patient = filters.patient.trim();
  if (patient.length >= PATIENT_FILTER_MIN) params.push(['patient', patient]);
  if (filters.action) params.push(['action', filters.action]);
  const from = filters.from ? localDay(filters.from, false) : null;
  if (from) params.push(['from', from.toISOString()]);
  const to = filters.to ? localDay(filters.to, true) : null;
  if (to) params.push(['to', to.toISOString()]);
  return params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

/** The route path of one page of the record (with the people for the person filter). */
export function chartAccessPagePath(filters: ChartAccessFilters, page: number): string {
  const qs = chartAccessQuery(filters, {
    page: String(page),
    limit: String(CHART_ACCESS_PAGE_SIZE),
    people: '1',
  });
  return `/admin/GET/chart-access?${qs}`;
}

/** The route path of the CSV of the whole filtered record. */
export function chartAccessCsvPath(filters: ChartAccessFilters): string {
  return `/admin/GET/chart-access?${chartAccessQuery(filters, { format: 'csv' })}`;
}

/** The file name of an export made at `now` (the server's own name): `chart-access-2026-12-30.csv`. */
export function chartAccessCsvFileName(now: Date): string {
  return `chart-access-${now.toISOString().slice(0, 10)}.csv`;
}

// ── Answers ──

export interface ChartAccessPage {
  rows: ChartAccessRecordRow[];
  total: number;
  retentionDays: number | null;
  people: ChartAccessPerson[];
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v ? v : null;
}

function person(v: unknown): ChartAccessPerson | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const id = str(o.id);
  return id ? { id, name: str(o.name), email: str(o.email) } : null;
}

function recordRow(v: unknown): ChartAccessRecordRow | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const id = str(o.id);
  const occurredAt = str(o.occurredAt);
  const user = person(o.user);
  const p = o.patient && typeof o.patient === 'object' ? (o.patient as Record<string, unknown>) : null;
  const patientId = p ? str(p.id) : null;
  if (!id || !occurredAt || !user || !patientId || !isChartAccessAction(o.action)) return null;
  return {
    id,
    occurredAt,
    recordedAt: str(o.recordedAt) ?? occurredAt,
    action: o.action,
    source: o.source === 'phone' ? 'phone' : 'web',
    reason: str(o.reason),
    user,
    patient: { id: patientId, displayName: p ? str(p.displayName) : null },
  };
}

/** One page of the record from the route's answer; rows it can't read are left out. */
export function readChartAccessPage(answer: unknown): ChartAccessPage {
  const o = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>;
  const rows = Array.isArray(o.rows) ? o.rows.map(recordRow).filter((r): r is ChartAccessRecordRow => !!r) : [];
  const total = typeof o.total === 'number' && Number.isFinite(o.total) ? o.total : rows.length;
  const retentionDays = typeof o.retentionDays === 'number' ? o.retentionDays : null;
  const people = Array.isArray(o.people)
    ? o.people.map(person).filter((x): x is ChartAccessPerson => !!x)
    : [];
  return { rows, total, retentionDays, people };
}

/** The looks running now from the route's answer (`{ looks }`); looks it can't read are left out. */
export function readAdminLooks(answer: unknown): AdminLook[] {
  const list = (answer as { looks?: unknown } | null)?.looks;
  if (!Array.isArray(list)) return [];
  const out: AdminLook[] = [];
  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    const o = v as Record<string, unknown>;
    const id = str(o.id);
    const user = person(o.user);
    const p = o.patient && typeof o.patient === 'object' ? (o.patient as Record<string, unknown>) : null;
    const patientId = p ? str(p.id) : null;
    const endsAt = str(o.endsAt);
    if (!id || !user || !patientId || !endsAt) continue;
    out.push({
      id,
      patientId: str(o.patientId) ?? patientId,
      reason: str(o.reason) ?? '',
      startedAt: str(o.startedAt) ?? '',
      endsAt,
      endedAt: str(o.endedAt),
      user,
      patient: { id: patientId, displayName: (p ? str(p.displayName) : null) ?? 'Patient' },
    });
  }
  return out;
}

/** Whether "Load more" has rows left to fetch. */
export function chartAccessHasMore(loaded: number, total: number): boolean {
  return loaded < total;
}

/** Rows of a new page added after the ones shown, without repeats (a row can move between pages). */
export function appendRows(shown: ChartAccessRecordRow[], next: ChartAccessRecordRow[]): ChartAccessRecordRow[] {
  const seen = new Set(shown.map(r => r.id));
  return [...shown, ...next.filter(r => !seen.has(r.id))];
}

// ── Words ──

/** A person's name, else their email, else a short account id (the web's words). */
export function chartAccessPersonLabel(p: ChartAccessPerson): string {
  return p.name || p.email || `Account ${p.id.slice(0, 8)}`;
}

/** The patient's name on a row; a deleted patient has none. */
export function chartAccessPatientLabel(row: Pick<ChartAccessRecordRow, 'patient'>): string {
  return row.patient.displayName ?? 'Deleted patient';
}

/** "30 Dec 2026, 14:05" on the phone's clock, or the raw text when it isn't a time. */
export function chartAccessTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

/** "1 entry" / "12 of 230 entries". */
export function chartAccessCountText(shown: number, total: number): string {
  const noun = total === 1 ? 'entry' : 'entries';
  return shown >= total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
}

/** The label of a retention period ("6 years"), or the days when it isn't one of the choices. */
export function retentionLabel(days: number): string {
  return CHART_ACCESS_RETENTION_CHOICES.find(c => c.days === days)?.label ?? `${days} days`;
}

/**
 * The question to ask before a new retention period is saved, or null when nothing is lost:
 * a shorter period removes the older entries for good once it is saved (D10).
 */
export function retentionConfirmText(current: number | null, next: number): string | null {
  if (current !== null && next >= current) return null;
  return (
    `Keep the record for ${retentionLabel(next)}? Entries older than that are removed for good ` +
    'right after you save, and can\'t be brought back.'
  );
}
