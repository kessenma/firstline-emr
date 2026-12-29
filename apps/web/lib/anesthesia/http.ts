// lib/anesthesia/http.ts
// Shared bits of the anesthesia routes: who may read and write, the feature switch, and the
// error → status mapping (docs/features/anesthesia/contract.md, Rules).
//
//   read   an approved account that may open the patient's chart, or is named on the case
//   write  the same, and a Doctor account, and the beta feature switched on
//   lists  (templates, drug list, limit table) read: any approved account; write: an admin,
//          with the feature on. Round 2: while the organization's switch is on, a person who
//          leads a mission's anesthesia today may change the drug list and the templates too
//          (listRights.ts); the limit table and the clearance setting stay with admins
//
// A case or patient the account may not open answers 404, the same as one that doesn't exist.
import { NextResponse } from "next/server";
import {
  ANESTHESIA_RECORD_FEATURE,
  FEATURE_OFF_CODE,
  featureOffMessage,
} from "@firstline/shared/beta-features";
import {
  READ_ONLY_MESSAGE,
  canWriteAnesthesia,
  isUuid,
  type AnesthesiaErrorBody,
  type AnesthesiaErrorCode,
  type GuardedList,
  type ListChangeByAs,
} from "@firstline/shared/anesthesia";
import { db } from "@/db";
import type { SurgicalCase } from "@/db/schema";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import { verifySessionFromRequest, type UserSession } from "@/lib/dal";
import { errorSummary } from "@/lib/errorSummary";
import { checkChartAccess } from "@/lib/patient/chartAccessDb";
import { recordChartUse } from "@/lib/patient/chartAccessRecord";
import { listWriteDecision } from "./listRights";
import { AnesthesiaError, isOnCase, type AnesthesiaActor } from "./service";

const STATUS: Record<AnesthesiaErrorCode, number> = {
  feature_off: 403,
  not_allowed: 403,
  not_found: 404,
  invalid: 400,
  id_conflict: 409,
  case_signed: 409,
  append_only: 409,
  already_replaced: 409,
  status_order: 409,
  request_open: 409,
  request_closed: 409,
  already_taken: 409,
  lists_switch_off: 403,
  changed_meanwhile: 409,
};

/** `more`: what a refusal carries beside its sentence (the open request, who changed a row). */
export function refuse(
  code: AnesthesiaErrorCode,
  error: string,
  details?: string[],
  more?: Omit<AnesthesiaErrorBody, "error" | "code" | "details">,
): NextResponse {
  const body: AnesthesiaErrorBody = { error, code, ...(details ? { details } : {}), ...(more ?? {}) };
  return NextResponse.json(body, { status: STATUS[code] });
}

export const NOT_FOUND = () => refuse("not_found", "Not Found");
export const badRequest = (details: string[]) => refuse("invalid", "Invalid request", details);

export function anesthesiaErrorResponse(error: unknown, label: string): NextResponse {
  if (error instanceof AnesthesiaError) return refuse(error.code, error.message, error.details, error.more);
  // The kind of error only: error text from the driver can carry row values.
  console.error(`[anesthesia][${label}] failed:`, errorSummary(error));
  return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
}

export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}

export type Gate = { ok: true; session: UserSession; actor: AnesthesiaActor } | { ok: false; response: NextResponse };

function actorOf(session: UserSession): AnesthesiaActor {
  const name = [session.firstName, session.lastName].filter(Boolean).join(" ").trim();
  return name ? { id: session.userId, name } : { id: session.userId };
}

/** A signed-in, approved account. */
export async function readGate(request: Request): Promise<Gate> {
  const session = await verifySessionFromRequest(request);
  if (!session) return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { ok: true, session, actor: actorOf(session) };
}

/** Signed in, and the feature switched on. For a write that is not a Doctor's and not an admin's alone. */
export async function featureGate(request: Request): Promise<Gate> {
  const gate = await readGate(request);
  if (!gate.ok) return gate;
  if (!(await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE))) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: featureOffMessage(ANESTHESIA_RECORD_FEATURE), code: FEATURE_OFF_CODE },
        { status: 403 },
      ),
    };
  }
  return gate;
}

/**
 * Before any write to the record: signed in, the feature on, a Doctor account. Checked before
 * the body is read, so with the feature off every write is refused the same plain way.
 */
export async function writeGate(request: Request): Promise<Gate> {
  const gate = await featureGate(request);
  if (!gate.ok) return gate;
  if (!canWriteAnesthesia(gate.session.accountType)) {
    return { ok: false, response: refuse("not_allowed", READ_ONLY_MESSAGE) };
  }
  return gate;
}

export type ListGate =
  | { ok: true; session: UserSession; actor: AnesthesiaActor; as: ListChangeByAs; missionId: string | null }
  | { ok: false; response: NextResponse };

/**
 * Before a write to one of the organization's lists: signed in, the feature on, and allowed for
 * THIS list. An admin passes for every list. A person who leads a mission's anesthesia today
 * passes for the drug list and the case templates only, and only while the organization's
 * switch is on (403 `lists_switch_off` otherwise). `as` says in which capacity the caller acts.
 */
export async function listWriteGate(request: Request, list: GuardedList): Promise<ListGate> {
  const gate = await featureGate(request);
  if (!gate.ok) return gate;
  const decision = await listWriteDecision(list, gate.session);
  if (!decision.allowed) return { ok: false, response: refuse(decision.code, decision.message) };
  return { ...gate, as: decision.as, missionId: decision.missionId };
}

/**
 * May this account open this patient's anesthesia record? The chart rule decides; an account
 * named on the case (its maker, its charting user, its staff) may open that case as well. A
 * request let through is written to the record of chart access (a read as an open, anything
 * else as a change).
 */
export async function mayOpen(
  session: UserSession,
  patientId: string,
  request: Request,
  surgicalCase?: SurgicalCase | null,
): Promise<boolean> {
  if (!isUuid(patientId)) return false;
  const check = await checkChartAccess(session, patientId);
  let allowed = check.status === "allowed";
  if (!allowed && check.status !== "missing" && surgicalCase) {
    allowed = await isOnCase(db, surgicalCase, session.userId);
  }
  if (allowed) await recordChartUse(session.userId, patientId, request);
  return allowed;
}
