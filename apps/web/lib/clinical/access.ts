// lib/clinical/access.ts
// The access check for the chart's own routes (list items, visits, vitals and labs, restore,
// exports): a signed-in, approved account through NextAuth or a mobile token, a uuid patient id,
// an existing patient, and the chart access rule (lib/patient/chartAccess.ts, the rule the web and
// phone chart screens apply). A chart the user can't open answers 404, the same as a missing
// patient.
import { NextResponse } from "next/server";
import { verifySessionFromRequest, type UserSession } from "@/lib/dal";
import { checkChartAccess, PATIENT_NOT_FOUND } from "@/lib/patient/chartAccessDb";
import { staffActor, type ChartActor } from "@/lib/patient/chartChanges";
import type { ListItemUser } from "./listItems";

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PatientAccess =
  /** `actor`: who the chart change record names for writes made with this request. */
  | { ok: true; session: UserSession; user: ListItemUser; actor: ChartActor }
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
  const check = await checkChartAccess(session, patientId);
  if (check.status !== "allowed") {
    return { ok: false, response: NextResponse.json({ error: PATIENT_NOT_FOUND }, { status: 404 }) };
  }
  return { ok: true, session, user: listItemUser(session), actor: staffActor(session, request) };
}
