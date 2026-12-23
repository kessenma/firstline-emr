// apps/mobile/src/utils/chartOpenRecord.ts
//
// The phone's part of the record of chart access (@firstline/shared/care-team
// chart-access-record.ts): each time the chart screen opens a patient's chart, the phone tells
// the server (POST /api/patient/{id}/access-record). Online it is sent at once; without an
// answer it waits in offline_queue (operation CHART_OPEN_OPERATION, this feature's rows only)
// and goes out, with the time the chart was opened, when the phone is online again.
//
// Rules:
// - No answer, a timeout, "too many requests", a server error or an expired session: keep the
//   row and try again later (queueFailureKind 'retry', and 401 counts as retry).
// - Any other refusal (a patient that is gone, a bad request): drop the row. Nobody needs to
//   see a refused record of their own open, and keeping it would only resend it.
// - Every open carries its own id, so a resend after a lost answer is recorded once.
//
// Pure: the sending and the queue come in as deps (services/chartOpenRecord.ts wires them).
// Tests: __tests__/chartOpenRecord.test.ts.

import { drainQueue, queueFailureKind, type QueueDrainSummary, type QueueSendResult } from './telegramQueueDrain';

export const CHART_OPEN_OPERATION = 'chart_access_open';

export interface ChartOpenEvent {
  action: 'open';
  /** When the chart was opened on the phone (ISO). */
  occurredAt: string;
  /** This open's own id (the server records a resend once). */
  clientEventId: string;
}

export interface ChartOpenQueueDb {
  query: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  execute: (sql: string, params?: unknown[]) => Promise<unknown>;
}

export interface ChartOpenDeps {
  db: ChartOpenQueueDb;
  table: string;
  send: (patientId: string, event: ChartOpenEvent) => Promise<QueueSendResult>;
  now?: () => Date;
  newId?: () => string;
}

interface QueuedOpenRow {
  id: string;
  record_id: string | null;
  data: string | null;
  error?: string | null;
}

function defaultId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function chartOpenEvent(now: Date, id: string): ChartOpenEvent {
  return { action: 'open', occurredAt: now.toISOString(), clientEventId: `open-${id}` };
}

export function parseQueuedOpen(data: string | null | undefined): ChartOpenEvent | null {
  if (!data) return null;
  try {
    const v = JSON.parse(data);
    if (v && v.action === 'open' && typeof v.occurredAt === 'string' && typeof v.clientEventId === 'string') {
      return v as ChartOpenEvent;
    }
  } catch {
    // fall through
  }
  return null;
}

/** 'retry' keeps the open for later; 'drop' forgets it. */
function failureOf(result: QueueSendResult): 'retry' | 'drop' {
  if (result.ok) return 'drop';
  if (result.status === 401) return 'retry';
  return queueFailureKind(result.status) === 'retry' ? 'retry' : 'drop';
}

async function enqueue(deps: ChartOpenDeps, patientId: string, event: ChartOpenEvent): Promise<void> {
  const queueId = `queue-chart-open-${event.clientEventId}`;
  await deps.db.execute(
    `INSERT INTO ${deps.table} (id, operation, table_name, record_id, data, retry_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [queueId, CHART_OPEN_OPERATION, 'chart_access_log', patientId, JSON.stringify(event), 0, event.occurredAt],
  );
}

/**
 * Record that this phone opened the chart now: send it, or queue it when the server can't be
 * reached. Returns what happened.
 */
export async function recordChartOpen(
  deps: ChartOpenDeps,
  patientId: string,
): Promise<'sent' | 'queued' | 'dropped'> {
  const now = (deps.now ?? (() => new Date()))();
  const event = chartOpenEvent(now, (deps.newId ?? defaultId)());
  let result: QueueSendResult;
  try {
    result = await deps.send(patientId, event);
  } catch (err) {
    result = { ok: false, status: 0, message: err instanceof Error ? err.message : String(err) };
  }
  if (result.ok) return 'sent';
  if (failureOf(result) === 'retry') {
    await enqueue(deps, patientId, event);
    return 'queued';
  }
  return 'dropped';
}

/** Send the queued opens (this feature's rows only), oldest first. */
export async function drainChartOpens(deps: ChartOpenDeps): Promise<QueueDrainSummary> {
  const rows = await deps.db.query<QueuedOpenRow>(
    `SELECT id, record_id, data, error FROM ${deps.table}
     WHERE operation = ? ORDER BY created_at ASC`,
    [CHART_OPEN_OPERATION],
  );
  const remove = (id: string) =>
    deps.db.execute(`DELETE FROM ${deps.table} WHERE id = ? AND operation = ?`, [id, CHART_OPEN_OPERATION]);
  return drainQueue(rows, {
    send: async (row) => {
      const event = parseQueuedOpen(row.data);
      if (!event || !row.record_id) return { ok: false, status: 400, message: 'The queued open is incomplete.' };
      const result = await deps.send(row.record_id, event);
      // An expired session is not a refusal of the record: try again later.
      return !result.ok && result.status === 401 ? { ...result, status: 0 } : result;
    },
    remove: async (id) => {
      await remove(id);
    },
    // A refused record of one's own open is dropped, not kept for anyone to see.
    markRefused: async (id) => {
      await remove(id);
    },
    countRetry: async (id) => {
      await deps.db
        .execute(
          `UPDATE ${deps.table} SET retry_count = retry_count + 1, attempted_at = ? WHERE id = ? AND operation = ?`,
          [(deps.now ?? (() => new Date()))().toISOString(), id, CHART_OPEN_OPERATION],
        )
        .catch(() => undefined);
    },
  });
}
