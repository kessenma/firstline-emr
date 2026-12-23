// lib/server/careTeamPlace.ts
// One place per person on a patient's care team.
//
// `patient_care_team` has no unique index on (patient, person). Every writer that looks for
// the pair's row and adds one when there is none must do both in one transaction, after
// taking this lock. Without it, two requests that arrive at the same moment both find no
// row and both add one, and the team lists the person twice.

import { sql } from "drizzle-orm";
import type { db } from "@/db";

type Tx = Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];

/** Waits for the pair's turn. The lock is released when the transaction ends. */
export async function lockCareTeamPlace(tx: Tx, patientId: string, userId: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`care-team:${patientId}:${userId}`}, 0))`,
  );
}
