// Docs: https://docs.firstline.care/developers/audit-and-logging/
// packages/shared/src/care-team/chart-access-record.ts
//
// The record of chart access: who opened which patient's chart, when, from where, and why
// for a 24-hour look. The server keeps it (append-only); admins read it in the web admin
// ("Chart Access Record"), filter it by person, patient and date, and export it.
//
// What is recorded:
// - open: the chart, or a part of it, was read (web: the chart's own GET and every read of a
//   part through the server: notes, medicines, visits, readings, lists, consents, files, the
//   anesthesia record, calls; phone: the chart screen, sent when online and queued while
//   offline, with the time it was opened on the phone).
// - change: something in the chart was added, changed or removed through the server (from
//   the web, or a phone sending its changes).
// - export: a printable or FHIR export of the chart.
// - look: a 24-hour look at a chart outside the person's care team and specialties, with the
//   reason they gave (chart-look.ts).
// - look-ended: an admin ended someone's 24-hour look early.
// - delete: the patient was deleted.
// Reading charts the phone already holds locally can't be seen by the server beyond the
// chart-screen opens the phone sends.

export const CHART_ACCESS_ACTIONS = ['open', 'change', 'export', 'look', 'look-ended', 'delete'] as const;
export type ChartAccessAction = (typeof CHART_ACCESS_ACTIONS)[number];

export const CHART_ACCESS_ACTION_LABELS: Record<ChartAccessAction, string> = {
  open: 'Opened the chart',
  change: 'Changed the chart',
  export: 'Exported the chart',
  look: 'Started a 24-hour look',
  'look-ended': 'Ended a 24-hour look',
  delete: 'Deleted the patient',
};

export const CHART_ACCESS_SOURCES = ['web', 'phone'] as const;
export type ChartAccessSource = (typeof CHART_ACCESS_SOURCES)[number];

export function isChartAccessAction(value: unknown): value is ChartAccessAction {
  return typeof value === 'string' && (CHART_ACCESS_ACTIONS as readonly string[]).includes(value);
}

/**
 * Opens of the same chart by the same person from the same place within this many minutes
 * count once (a chart screen reloads its data and reads its parts several times while it is
 * open), and so do changes. The rows a change wrote keep their own details (who wrote a note,
 * a note's edits, who removed a visit).
 */
export const CHART_OPEN_REPEAT_MINUTES = 10;

/** The actions counted once per person, chart and place within CHART_OPEN_REPEAT_MINUTES. */
export const CHART_ACCESS_REPEAT_ACTIONS: readonly ChartAccessAction[] = ['open', 'change'];

/** What a request to a chart route does: a read (GET, HEAD) opens, anything else changes. */
export function chartUseOfMethod(method: string): 'open' | 'change' {
  const m = method.toUpperCase();
  return m === 'GET' || m === 'HEAD' ? 'open' : 'change';
}

/** How long the record is kept, in days, when the organization hasn't chosen (six years). */
export const DEFAULT_CHART_ACCESS_RETENTION_DAYS = 2190;

/** The choices the admin view offers. */
export const CHART_ACCESS_RETENTION_CHOICES: readonly { days: number; label: string }[] = [
  { days: 365, label: '1 year' },
  { days: 730, label: '2 years' },
  { days: 1095, label: '3 years' },
  { days: 2190, label: '6 years' },
  { days: 3650, label: '10 years' },
];

export function isRetentionChoice(days: unknown): days is number {
  return (
    typeof days === 'number' && CHART_ACCESS_RETENTION_CHOICES.some((choice) => choice.days === days)
  );
}

/** The longest a reason may be (characters). */
export const CHART_ACCESS_REASON_MAX = 500;

/** A row of the record as the admin view reads it. */
export interface ChartAccessRecordRow {
  id: string;
  occurredAt: string;
  recordedAt: string;
  action: ChartAccessAction;
  source: ChartAccessSource;
  reason: string | null;
  user: { id: string; name: string | null; email: string | null };
  patient: { id: string; displayName: string | null };
}

/**
 * When a phone open happened, from the time the phone sent: kept when it is a real time in
 * the last `maxAgeDays` and not ahead of the server by more than five minutes; otherwise the
 * server's own time (`now`).
 */
export function clientOccurredAt(value: unknown, now: Date, maxAgeDays = 90): Date {
  if (typeof value !== 'string' && typeof value !== 'number') return now;
  const at = new Date(value);
  const t = at.getTime();
  if (!Number.isFinite(t)) return now;
  if (t > now.getTime() + 5 * 60_000) return now;
  if (t < now.getTime() - maxAgeDays * 86_400_000) return now;
  return at;
}
