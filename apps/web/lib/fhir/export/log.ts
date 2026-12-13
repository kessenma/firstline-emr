// lib/fhir/export/log.ts
//
// One data_exchange_log row per export (D19): who, what, counts. Never patient content.

import { db } from "@/db";
import { dataExchangeLog } from "@/db/schema";

export interface ExportLogEntry {
  action: "export" | "export_all";
  outcome: "succeeded" | "failed" | "started" | "partial";
  userId?: string | null;
  userName?: string | null;
  jobId?: string | null;
  counts?: Record<string, number> | null;
  /** Short and content-free, e.g. "fhir-bundle" or an error class. */
  detail?: string | null;
}

export async function logExport(entry: ExportLogEntry): Promise<void> {
  await db.insert(dataExchangeLog).values({
    action: entry.action,
    outcome: entry.outcome,
    userId: entry.userId ?? null,
    userName: entry.userName ?? null,
    jobId: entry.jobId ?? null,
    counts: entry.counts ?? null,
    detail: entry.detail ?? null,
  });
}
