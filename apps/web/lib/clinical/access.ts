// lib/clinical/access.ts
// The access check for the chart's own routes (list items, visits, vitals and labs, restore,
// exports): a signed-in, approved account through NextAuth or a mobile token, a uuid patient id,
// an existing patient, and the chart access rule (lib/patient/chartAccess.ts, the rule the web and
// phone chart screens apply). A chart the user can't open answers 404, the same as a missing
// patient.
import { NextResponse } from "next/server";
import { verifySessionFromRequest, type UserSession } from "@/lib/dal";
import { checkChartAccess, PATIENT_NOT_FOUND } from "@/lib/patient/chartAccessDb";
import { recordChartUse } from "@/lib/patient/chartAccessRecord";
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

/**
 * The checks above. A request let through is written to the record of chart access (a read as
 * an open, anything else as a change), unless the route records it as something more exact
 * itself (`recordsItself`: the exports record an export).
 */
export async function checkPatientAccess(
  request: Request,
  patientId: string,
  options: { recordsItself?: "export" } = {},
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
  // The record of chart access: a read as an open, anything else as a change.
  if (!options.recordsItself) await recordChartUse(session.userId, patientId, request);
  return { ok: true, session, user: listItemUser(session) };
}
