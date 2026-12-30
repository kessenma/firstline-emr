// apps/web/lib/notifications/pushData.ts
// The `data` of the push for a notice that has a `notifications` row. The push gateway takes
// string values only (docs/features/push-gateway/contract.md), and the phone loads the row by
// `notificationId` and routes it by `redirectTo` (docs/features/notification-taps/plan.md, D2
// and D4), so both are always there, as strings: `redirectTo` is "" when the row has none.
//
// Pure, no database: NotificationService.send calls it, the tests call it directly.

export interface RowForPush {
  id: string;
  type: string;
  patientId?: string | null;
  redirectTo?: string | null;
}

function asText(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "string") return v;
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

/**
 * `type` (the sender's push type, else the row type), the sender's extra fields, `patientId`
 * when the row has one, then `notificationId` and `redirectTo`, which no extra field replaces.
 * Extra fields that are undefined or null are left out, so they never blank a default.
 */
export function rowPushData(row: RowForPush, extra?: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = { type: row.type };
  const patientId = asText(row.patientId);
  if (patientId) out.patientId = patientId;
  for (const [k, v] of Object.entries(extra ?? {})) {
    const text = asText(v);
    if (text !== undefined) out[k] = text;
  }
  out.notificationId = String(row.id);
  out.redirectTo = row.redirectTo ?? "";
  return out;
}
