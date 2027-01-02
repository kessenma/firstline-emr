// lib/anesthesia/caseMission.ts
// The mission a client names for a new case (POST /api/anesthesia/cases), before it is stored.
//
// A case started from a patient's chart takes the mission the patient is planned on, or the one
// the person picked (@firstline/shared/anesthesia caseMission.ts; the start form is the
// phone's). A mission's case list and its Anesthesia settings then show and reach that case, so
// the server does not take any mission a body names: it stores one only when the patient has a
// case on it, or the caller is on it now. The rule is the shared `missionAcceptedForNewCase`.
//
// A mission that does not pass is left out, as a mission the server does not have always was
// (service.ts, createCase): the case is kept, with no mission. Nothing charted is ever refused
// for its mission.
import { and, eq, isNotNull } from "drizzle-orm";
import { missionAcceptedForNewCase, type CaseCreateInput, type SurgicalCaseInput } from "@firstline/shared/anesthesia";
import { surgicalCases } from "@/db/schema";
import { missionIdsOf } from "@/lib/missions/membership";
import type { AnesthesiaDbOrTx } from "./service";

/** The body as the server stores it: its mission kept when it passes the rule, null otherwise. */
export async function withAcceptedMission<T extends SurgicalCaseInput | CaseCreateInput>(
  handle: AnesthesiaDbOrTx,
  input: T,
  callerId: string,
): Promise<T> {
  if (!input.missionId) return input;
  const onPatient = await handle
    .selectDistinct({ missionId: surgicalCases.missionId })
    .from(surgicalCases)
    .where(and(eq(surgicalCases.patientId, input.patientId), isNotNull(surgicalCases.missionId)));
  const accepted = missionAcceptedForNewCase(
    { patientCaseMissions: onPatient.map((r) => r.missionId), memberOf: await missionIdsOf(handle, callerId) },
    input.missionId,
  );
  return accepted ? input : { ...input, missionId: null };
}
