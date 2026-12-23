// apps/mobile/src/services/chartOpenRecord.ts
// The record of chart opens, wired to the API and the local offline queue (rules:
// utils/chartOpenRecord.ts).

import { TABLES } from '../db/powerSyncSchema';
import { apiClient } from './api';
import {
  drainChartOpens,
  recordChartOpen,
  type ChartOpenDeps,
  type ChartOpenEvent,
  type ChartOpenQueueDb,
} from '../utils/chartOpenRecord';
import type { QueueDrainSummary, QueueSendResult } from '../utils/telegramQueueDrain';

async function send(patientId: string, event: ChartOpenEvent): Promise<QueueSendResult> {
  const res = await apiClient.post(`/api/patient/${encodeURIComponent(patientId)}/access-record`, event);
  if (res.status >= 200 && res.status < 300) return { ok: true };
  return { ok: false, status: res.status, message: res.error ?? 'Not recorded' };
}

function deps(db: ChartOpenQueueDb): ChartOpenDeps {
  return { db, table: TABLES.OFFLINE_QUEUE, send };
}

export function recordChartOpenNow(db: ChartOpenQueueDb, patientId: string) {
  return recordChartOpen(deps(db), patientId);
}

let draining: Promise<QueueDrainSummary> | null = null;

/** Send the queued opens now; a second call while one runs waits for that one. */
export function drainQueuedChartOpens(db: ChartOpenQueueDb): Promise<QueueDrainSummary> {
  if (!draining) {
    draining = drainChartOpens(deps(db)).finally(() => {
      draining = null;
    });
  }
  return draining;
}
