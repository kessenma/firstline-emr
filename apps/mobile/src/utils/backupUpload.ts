// apps/mobile/src/utils/backupUpload.ts
// A phone backup sent to an older server (P4 follow-up). Servers before the "unknown tables are
// ignored" change refuse the whole upload with a 400 that names the tables they don't take:
//   { message: "Invalid tables for clinical mode: patient_encounters, patient_observations" }
// The phone then leaves those tables out (selection, file and manifest) and sends once more.
// Pure: tested in __tests__/backupUpload.test.ts.

const REFUSED_RE = /Invalid tables for [a-z_]+ mode:\s*(.+)$/i;

/**
 * The tables a 400 refused, limited to the ones that were sent; empty for any other answer
 * (a different 400, another status, a body without the message).
 */
export function refusedBackupTables(status: number, body: unknown, sent: readonly string[]): string[] {
  if (status !== 400 || !body || typeof body !== 'object') return [];
  const message = (body as { message?: unknown }).message;
  if (typeof message !== 'string') return [];
  const m = REFUSED_RE.exec(message.trim());
  if (!m) return [];
  const named = new Set(
    m[1]
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
  );
  return sent.filter((t) => named.has(t));
}

export interface UploadAnswer {
  status: number;
  ok: boolean;
  body: unknown;
}

export interface UploadOutcome {
  answer: UploadAnswer;
  /** The tables actually in the backup that was stored (or last tried). */
  sentTables: string[];
  /** Tables the server refused and the phone left out. */
  leftOut: string[];
}

/**
 * Send the backup; on a 400 naming refused tables, send it again once without them. No second
 * try when nothing would be left, or when the server named none of the tables sent.
 */
export async function uploadWithRefusalRetry(
  tables: readonly string[],
  send: (tables: string[]) => Promise<UploadAnswer>,
): Promise<UploadOutcome> {
  const first = await send([...tables]);
  if (first.ok) return { answer: first, sentTables: [...tables], leftOut: [] };
  const refused = refusedBackupTables(first.status, first.body, tables);
  const remaining = tables.filter((t) => !refused.includes(t));
  if (refused.length === 0 || remaining.length === 0) {
    return { answer: first, sentTables: [...tables], leftOut: [] };
  }
  const second = await send(remaining);
  return { answer: second, sentTables: remaining, leftOut: refused };
}

/** The error text for a failed upload: the server's message, else the status. */
export function uploadErrorMessage(answer: UploadAnswer): string {
  const message =
    answer.body && typeof answer.body === 'object' ? (answer.body as { message?: unknown }).message : undefined;
  return typeof message === 'string' && message ? message : `Upload failed (${answer.status})`;
}
