// lib/fhir/send/log.ts
// data_exchange_log rows for sending (D19), written the way the import's are (jobs/service.ts
// logExchange): who, what, which connection, counts only. The detail names the Firstline patient
// id (a uuid, no patient content) so an admin can tell whose record left the server.

import { eq } from "drizzle-orm";
import { users } from "@/db/schema";
import { dataExchangeLog } from "@/db/schema/dataExchange";
import type { JobsDb } from "../jobs/runner";
import { numericCounts } from "../jobs/view";

export interface SendActor {
  userId: string | null;
  name: string | null;
  /** The command-line key that made the request (Phase 8, CD9). */
  cli?: { keyId: string };
}

export async function actorOf(db: JobsDb, userId: string | null): Promise<SendActor> {
  if (!userId) return { userId: null, name: null };
  const [u] = await db
    .select({ firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const name = u ? `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() : "";
  return { userId, name: name || null };
}

export async function logSend(
  db: JobsDb,
  actor: SendActor,
  entry: {
    outcome: "succeeded" | "failed" | "started" | "partial";
    jobId: string;
    connectionId: string | null;
    counts?: Record<string, unknown> | null;
    detail?: string | null;
  },
): Promise<void> {
  try {
    await db.insert(dataExchangeLog).values({
      action: "send",
      outcome: entry.outcome,
      userId: actor.userId,
      userName: actor.name,
      cliKeyId: actor.cli?.keyId ?? null,
      connectionId: entry.connectionId,
      jobId: entry.jobId,
      counts: entry.counts ? numericCounts(entry.counts) : null,
      detail: entry.detail ?? null,
    });
  } catch {
    console.error(`[fhir-send] could not write the exchange log for job ${entry.jobId}`);
  }
}
