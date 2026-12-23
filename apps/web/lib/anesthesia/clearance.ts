// Docs: https://docs.firstline.care/clinicians/anesthesia/before/
// lib/anesthesia/clearance.ts
// The two clearances before surgery and the organization's setting (plan D16). The rules are
// pure functions in @firstline/shared/anesthesia (webClearance.ts); this file reads the facts
// they need and is the one place the patient routes ask before a status becomes
// "Pre-Op / Cleared".
//
// With the setting at its default (`triage`), or with the anesthesia beta feature off, nothing
// here changes what a route does: `clearedMoveRefusal` answers null without reading a patient.

import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import {
  DEFAULT_SURGERY_CLEARANCE,
  checkMoveToCleared,
  clearanceRefusal,
  isMoveToCleared,
  isUuid,
  neededMarks,
  newestAssessment,
  statusIsCleared,
  triageIsCleared,
  type ClearanceRefusal,
  type ClearanceSettingResponse,
  type PatientClearanceResponse,
  type SurgeryClearanceRule,
} from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { patientClearances, patients } from "@/db/schema";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import { getStoredSurgeryClearance, setStoredSurgeryClearance } from "@/lib/org/surgeryClearance";
import { listEntries, type AnesthesiaActor } from "./service";

const TRIAGE = "triage";

/** The header a client sends to be told plainly (409) when a status can't be set to cleared. */
export const CLEARANCE_CHECK_HEADER = "x-clearance-check";

export function wantsClearanceAnswer(request: Request): boolean {
  const value = request.headers.get(CLEARANCE_CHECK_HEADER);
  return value === "1" || value === "true";
}

/** The setting as applied: the saved one while the anesthesia feature is on, else the default. */
export async function surgeryClearanceRule(): Promise<SurgeryClearanceRule> {
  if (!(await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE))) return DEFAULT_SURGERY_CLEARANCE;
  return getStoredSurgeryClearance();
}

export async function clearanceSetting(): Promise<ClearanceSettingResponse> {
  const [rule, applied] = await Promise.all([
    getStoredSurgeryClearance(),
    isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE),
  ]);
  return { rule, applied };
}

export async function saveSurgeryClearance(rule: SurgeryClearanceRule, userId: string): Promise<ClearanceSettingResponse> {
  await setStoredSurgeryClearance(rule, userId);
  return clearanceSetting();
}

async function newestTriageMark(patientId: string) {
  const [row] = await db
    .select()
    .from(patientClearances)
    .where(and(eq(patientClearances.patientId, patientId), eq(patientClearances.kind, TRIAGE)))
    .orderBy(desc(patientClearances.markedAt), desc(patientClearances.id))
    .limit(1);
  return row ?? null;
}

/** The two marks of one patient, and what is still missing under the setting in use. */
export async function patientClearance(
  patientId: string,
  rule?: SurgeryClearanceRule,
): Promise<PatientClearanceResponse | null> {
  if (!isUuid(patientId)) return null;
  const [patient] = await db
    .select({ status: patients.status })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!patient) return null;
  const inUse = rule ?? (await surgeryClearanceRule());
  const [mark, assessments] = await Promise.all([
    newestTriageMark(patientId),
    listEntries(db, "anesthesia_assessments", { patientId }),
  ]);
  const newest = newestAssessment(assessments);
  const anesthesiaReady = newest?.ready === true;
  const triageMark = mark ? mark.cleared : null;
  const byStatus = statusIsCleared(patient.status);
  const check = byStatus
    ? { missing: [] }
    : checkMoveToCleared({ rule: inUse, triageMark, anesthesiaReady });
  return {
    rule: inUse,
    needed: neededMarks(inUse),
    status: patient.status,
    triage: {
      cleared: triageIsCleared({ rule: inUse, status: patient.status, triageMark }),
      fromStatus: byStatus,
      markedByName: mark?.markedByName ?? null,
      markedAt: mark ? mark.markedAt.toISOString() : null,
    },
    anesthesia: {
      ready: anesthesiaReady,
      assessmentId: newest?.id ?? null,
      byName: newest?.authorName ?? null,
      at: newest?.happenedAt ?? null,
    },
    missing: [...check.missing],
    triageMarkByHand: inUse === "both" && !byStatus,
  };
}

export class TriageMarkNotNeeded extends Error {}

/**
 * Triage gives its mark by hand, or takes it back. Only with the setting `both`: with any other
 * setting the status itself says it, and no row is written. Sending the state the mark already
 * has adds nothing.
 */
export async function setTriageMark(
  patientId: string,
  cleared: boolean,
  actor: AnesthesiaActor,
): Promise<PatientClearanceResponse | null> {
  const rule = await surgeryClearanceRule();
  if (rule !== "both") throw new TriageMarkNotNeeded();
  const before = await patientClearance(patientId, rule);
  if (!before) return null;
  const current = await newestTriageMark(patientId);
  if ((current?.cleared ?? false) !== cleared) {
    await db.insert(patientClearances).values({
      patientId,
      kind: TRIAGE,
      cleared,
      markedById: actor.id,
      markedByName: actor.name ?? null,
    });
  }
  return patientClearance(patientId, rule);
}

/**
 * Asked by every route that can set a patient's status. Null means: go ahead (always, with the
 * default setting). Otherwise the status must stay as it is, and the answer says what is
 * missing. `patientId` is null for a patient being created: nothing can be in for them yet.
 */
export async function clearedMoveRefusal(
  patientId: string | null,
  currentStatus: string | null | undefined,
  nextStatus: unknown,
): Promise<ClearanceRefusal | null> {
  if (!isMoveToCleared(currentStatus, nextStatus)) return null;
  const rule = await surgeryClearanceRule();
  if (rule === DEFAULT_SURGERY_CLEARANCE) return null;
  let triageMark: boolean | null = null;
  let anesthesiaReady = false;
  if (patientId && isUuid(patientId)) {
    const [mark, assessments] = await Promise.all([
      newestTriageMark(patientId),
      listEntries(db, "anesthesia_assessments", { patientId }),
    ]);
    triageMark = mark ? mark.cleared : null;
    anesthesiaReady = newestAssessment(assessments)?.ready === true;
  }
  const check = checkMoveToCleared({ rule, triageMark, anesthesiaReady });
  return check.allowed ? null : clearanceRefusal(rule, check);
}

/**
 * For a route about to write `values.status`. With the default setting it does nothing.
 * Otherwise, when the status would become "Pre-Op / Cleared" without the marks the organization
 * asks for:
 * - a client that sent `x-clearance-check: 1` gets `response` (409, saying what is missing) and
 *   nothing is saved;
 * - any other client (an older phone, whose upload queue must not stall on a refusal) has the
 *   status taken out of `values` (and `triagedBy` with it), so its other changes are saved, and
 *   gets `extra` to put beside the patient in its 200 answer.
 * `fallbackStatus` is for a patient being created: the status to store instead.
 */
export async function guardClearedMove(
  request: Request,
  patientId: string | null,
  currentStatus: string | null | undefined,
  values: Record<string, unknown>,
  fallbackStatus?: string,
): Promise<{ response: NextResponse | null; extra: { clearance?: ClearanceRefusal } }> {
  const refusal = await clearedMoveRefusal(patientId, currentStatus, values.status);
  if (!refusal) return { response: null, extra: {} };
  if (wantsClearanceAnswer(request)) {
    return { response: NextResponse.json(refusal, { status: 409 }), extra: {} };
  }
  if (fallbackStatus !== undefined) values.status = fallbackStatus;
  else delete values.status;
  delete values.triagedBy;
  return { response: null, extra: { clearance: refusal } };
}
