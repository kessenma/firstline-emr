// apps/web/lib/demo/visitorSetup.ts
//
// A demo visitor's answer to "Surgical missions or telehealth?" (org-modules D14; decided
// ORG24/ORG25 for the Gxza Health demo; the rules are in @firstline/shared/demo, setup.ts).
// Stored on the visitor's rows (demo_visitors.setup, every row of the visitor: their admin and
// doctor copies share one space) and read by the space a session or a patient belongs to. The
// server's own switches never change: only that visitor's profile, status set and specialty
// list are narrowed (lib/modules.ts, lib/patient/statusSet.ts, lib/specialties).
//
// Off a demo, or for anyone without a space (the reviewer; every organization's server), every
// answer here is null at once, with no query.

import { sql } from "drizzle-orm";
import { isDemoSetup, SETUP_STATUS_MOVES, type DemoSetup } from "@firstline/shared/demo";
import { db } from "@/db";
import { isDemo } from "./config";

/** Who is asking or whose patient it is: only the space is read. */
export interface SetupScope {
  demoSpace?: string | null;
}

const TTL_MS = 5_000;
const cache = new Map<string, { at: number; setup: DemoSetup | null }>();

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

/** The answer of the visitor who owns `space`, or null (not asked, no space, not a demo). */
export async function setupOfSpace(space: string | null | undefined, now: number = Date.now()): Promise<DemoSetup | null> {
  if (!space || !(await isDemo())) return null;
  const hit = cache.get(space);
  if (hit && now - hit.at < TTL_MS) return hit.setup;
  const rows = rowsOf<{ setup: string | null }>(
    await db.execute(sql`
      SELECT v.setup FROM users u JOIN demo_visitors v ON v.id = u.demo_visitor_id
       WHERE u.demo_space = ${space}::uuid AND v.setup IS NOT NULL
       ORDER BY v.last_seen_at DESC LIMIT 1`),
  );
  const setup = isDemoSetup(rows[0]?.setup) ? (rows[0]!.setup as DemoSetup) : null;
  cache.set(space, { at: now, setup });
  return setup;
}

/** The answer that applies to a session (its own space). */
export function setupOfScope(scope: SetupScope | null | undefined): Promise<DemoSetup | null> {
  return setupOfSpace(scope?.demoSpace ?? null);
}

/** The answer that applies to a patient (the patient's space). */
export async function setupOfPatient(patientId: string | null | undefined): Promise<DemoSetup | null> {
  if (!patientId || !(await isDemo())) return null;
  const rows = rowsOf<{ demo_space: string | null }>(
    await db.execute(sql`SELECT demo_space FROM patients WHERE id = ${patientId}::uuid LIMIT 1`),
  );
  return setupOfSpace(rows[0]?.demo_space ?? null);
}

/**
 * The answer that applies to an account (its own space): a visitor's own copies and the
 * made-up colleagues in their space. Null for every other account and off a demo, at once.
 */
export async function setupOfPerson(userId: string | null | undefined): Promise<DemoSetup | null> {
  if (!userId || !(await isDemo())) return null;
  const rows = rowsOf<{ demo_space: string | null }>(
    await db.execute(sql`SELECT demo_space FROM users WHERE id = ${userId}::uuid LIMIT 1`),
  );
  return setupOfSpace(rows[0]?.demo_space ?? null);
}

export type SetupWrite = { ok: true; setup: DemoSetup; moved: number } | { ok: false; status: 403 | 404; error: string };

export const SETUP_NOT_A_VISITOR = "Only a demo visitor's own account has this choice";

/**
 * Store a visitor's answer (the entry, or the banner's switch). `userId` is the session's own
 * account; the answer goes on every row of its visitor (the copies sharing its space). The
 * visitor's own patient copies with a status of the other set are moved to the chosen set
 * (SETUP_STATUS_MOVES), so their list reads in it; nothing outside the space is touched.
 */
export async function writeVisitorSetup(userId: string, setup: DemoSetup): Promise<SetupWrite> {
  if (!(await isDemo())) return { ok: false, status: 404, error: "Not found" };
  const [me] = rowsOf<{ demo_space: string | null; demo_visitor_id: string | null }>(
    await db.execute(sql`SELECT demo_space, demo_visitor_id FROM users WHERE id = ${userId}::uuid LIMIT 1`),
  );
  if (!me?.demo_visitor_id || !me.demo_space) return { ok: false, status: 403, error: SETUP_NOT_A_VISITOR };
  const space = me.demo_space;
  const moves = SETUP_STATUS_MOVES[setup];
  const moved = await db.transaction(async (tx) => {
    await tx.execute(sql`
      UPDATE demo_visitors SET setup = ${setup}
       WHERE id IN (SELECT demo_visitor_id FROM users WHERE demo_space = ${space}::uuid AND demo_visitor_id IS NOT NULL)
          OR id = ${me.demo_visitor_id}::uuid`);
    let count = 0;
    for (const [from, to] of Object.entries(moves)) {
      const r = await tx.execute(sql`
        UPDATE patients SET status = ${to}::status, updated_at = now()
         WHERE demo_space = ${space}::uuid AND status = ${from}::status`);
      count += (r as { rowCount?: number }).rowCount ?? 0;
    }
    // A telehealth visitor's clinic gets its telehealth clinicians (lib/demo/telehealthClinicians.ts):
    // copies already there stay, and switching back to surgical leaves them (they hold no
    // orthopedic specialty, so the surgical screens never show them).
    if (setup === "telehealth") {
      const { giveTelehealthClinicians } = await import("./telehealthClinicians");
      await giveTelehealthClinicians(tx, space);
    }
    return count;
  });
  cache.delete(space);
  return { ok: true, setup, moved };
}

/**
 * On a demo only: the signed-in visitor's space for a public route that answers everyone (the
 * organization profile), so their narrowed profile can be sent. Not a check: no session simply
 * reads as nobody, and nothing is read off a demo. Never throws.
 */
export async function demoViewerOf(request: Request): Promise<SetupScope | null> {
  if (!(await isDemo())) return null;
  const { verifySessionFromRequest } = await import("@/lib/dal");
  const session = await verifySessionFromRequest(request as never).catch(() => null);
  return session?.demoSpace ? { demoSpace: session.demoSpace } : null;
}

/** For tests: forget what was read. */
export function clearSetupCache(): void {
  cache.clear();
}
