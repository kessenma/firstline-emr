// lib/clinical/access.ts
// The access check for the list-item routes: the same one GET /api/patient/{id} uses (a signed-in,
// approved account through NextAuth or a mobile token, a uuid patient id, an existing patient).
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { verifySessionFromRequest, type UserSession } from "@/lib/dal";
import type { ListItemUser } from "./listItems";

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PatientAccess =
  | { ok: true; session: UserSession; user: ListItemUser }
  | { ok: false; response: NextResponse };

/** Who to record on rows written for this session. The name is looked up when the token lacks it. */
export function listItemUser(session: UserSession): ListItemUser {
  const name = [session.firstName, session.lastName].filter(Boolean).join(" ").trim();
  return name ? { id: session.userId, name } : { id: session.userId };
}

export async function checkPatientAccess(
  request: Request,
  patientId: string,
): Promise<PatientAccess> {
  const session = await verifySessionFromRequest(request);
  if (!session) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!UUID_REGEX.test(patientId)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid patient ID format" }, { status: 400 }),
    };
  }
  const [patient] = await db
    .select({ id: patients.id })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!patient) {
    return { ok: false, response: NextResponse.json({ error: "Patient Not Found" }, { status: 404 }) };
  }
  return { ok: true, session, user: listItemUser(session) };
}
