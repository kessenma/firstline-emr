// packages/shared/src/care-team/chart-look.ts
//
// The 24-hour look: someone the chart rule refuses (a doctor outside the patient's care team
// and specialties) may still open the chart for 24 hours, with a reason, without joining the
// care team. The look, its reason and any early end by an admin go into the record of chart
// access (chart-access-record.ts), which admins review. An admin can end a look early.
//
// The rule that reads it: evaluateChartAccess (`hasChartLook`). Server table:
// chart_access_grants; routes: POST /api/patient/{id}/chart-look,
// GET /api/patient/chart-looks (the signed-in person's own looks that are running),
// admin GET /api/admin/GET/chart-looks and POST /api/admin/POST/end-chart-look.

export const CHART_LOOK_HOURS = 24;
export const CHART_LOOK_MS = CHART_LOOK_HOURS * 60 * 60 * 1000;

/** A reason must say something: at least this many characters (trimmed). */
export const CHART_LOOK_REASON_MIN = 10;
export const CHART_LOOK_REASON_MAX = 500;

export const CHART_LOOK_ACTION_LABEL = 'Look at this chart for 24 hours';

export const CHART_LOOK_EXPLANATION =
  'You can look at this chart for 24 hours without joining the care team. Say why: your ' +
  'reason and every time you open the chart are recorded, and admins review them.';

/** A running or finished look as the clients see it. */
export interface ChartLook {
  id: string;
  patientId: string;
  reason: string;
  startedAt: string;
  endsAt: string;
  /** Set when an admin ended the look early. */
  endedAt?: string | null;
}

export type ReasonCheck = { ok: true; reason: string } | { ok: false; message: string };

/** The reason as it will be stored, or why it can't be. */
export function checkLookReason(value: unknown): ReasonCheck {
  if (typeof value !== 'string') {
    return { ok: false, message: 'Say why you need to look at this chart.' };
  }
  const reason = value.replace(/\s+/g, ' ').trim();
  if (reason.length < CHART_LOOK_REASON_MIN) {
    return {
      ok: false,
      message: `Say why you need to look at this chart (at least ${CHART_LOOK_REASON_MIN} characters).`,
    };
  }
  if (reason.length > CHART_LOOK_REASON_MAX) {
    return { ok: false, message: `Keep the reason under ${CHART_LOOK_REASON_MAX} characters.` };
  }
  return { ok: true, reason };
}

export function lookEndsAt(startedAt: Date): Date {
  return new Date(startedAt.getTime() + CHART_LOOK_MS);
}

/** True while the look runs: not ended early and before its end. */
export function isLookActive(
  look: Pick<ChartLook, 'endsAt'> & { endedAt?: string | null },
  now: Date = new Date(),
): boolean {
  if (look.endedAt) return false;
  const end = new Date(look.endsAt).getTime();
  return Number.isFinite(end) && end > now.getTime();
}

/** "23 h 5 min left", "12 min left", "less than a minute left", or "ended". */
export function lookTimeLeft(endsAt: string | Date, now: Date = new Date()): string {
  const ms = new Date(endsAt).getTime() - now.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 'ended';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'less than a minute left';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min left`;
  return m === 0 ? `${h} h left` : `${h} h ${m} min left`;
}

/** The banner on a chart opened through a look. */
export function lookBannerText(endsAt: string | Date, now: Date = new Date()): string {
  const left = lookTimeLeft(endsAt, now);
  if (left === 'ended') {
    return 'Your 24-hour look at this chart has ended. Join the care team to keep working on it.';
  }
  return `24-hour look: you are not on this patient's care team. Every open is recorded (${left}).`;
}
