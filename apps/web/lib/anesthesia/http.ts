// lib/anesthesia/http.ts
// Shared bits of the anesthesia routes: who may read and write, the feature switch, and the
// error → status mapping (docs/features/anesthesia/contract.md, Rules).
//
//   read   an approved account that may open the patient's chart, or is named on the case
//   write  the same, and a Doctor account, and the beta feature switched on
//   lists  (templates, drug list, limit table) read: any approved account; write: an admin,
//          with the feature on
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
} from "@firstline/shared/anesthesia";
import { db } from "@/db";
import type { SurgicalCase } from "@/db/schema";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import { verifySessionFromRequest, type UserSession } from "@/lib/dal";
import { errorSummary } from "@/lib/errorSummary";
import { checkChartAccess } from "@/lib/patient/chartAccessDb";
import { recordChartUse } from "@/lib/patient/chartAccessRecord";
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
};

export function refuse(code: AnesthesiaErrorCode, error: string, details?: string[]): NextResponse {
  const body: AnesthesiaErrorBody = details ? { error, code, details } : { error, code };
  return NextResponse.json(body, { status: STATUS[code] });
}

export const NOT_FOUND = () => refuse("not_found", "Not Found");
export const badRequest = (details: string[]) => refuse("invalid", "Invalid request", details);

export function anesthesiaErrorResponse(error: unknown, label: string): NextResponse {
  if (error instanceof AnesthesiaError) return refuse(error.code, error.message, error.details);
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

/** Before a write to the organization's lists: signed in, the feature on, an admin. */
export async function listWriteGate(request: Request): Promise<Gate> {
  const gate = await featureGate(request);
  if (!gate.ok) return gate;
  if (!gate.session.isAdmin) {
    return { ok: false, response: refuse("not_allowed", "Only an admin can change this list.") };
  }
  return gate;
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
