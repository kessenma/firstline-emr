// apps/web/app/api/medgemma/triage-specialty/route.ts
//
// The triage specialty suggestion (docs/features/medgemma/triage-specialty.md):
//   GET  ?patientIds=a,b,c  what the Specialty cell shows for each patient's current details
//   POST { patientId }      Suggest now: one patient at once, 90 s at most, only when the admin
//                           marked the connection fast enough
// Triage and admins only (the people who pick a specialty), and only for charts they may open.
// The prompt is built here from the listed fields; nothing is saved to the chart.
import { NextRequest, NextResponse } from "next/server";
import { isTriage } from "@firstline/shared/user";
import { verifySessionFromRequest } from "@/lib/dal";
import type { UserSession } from "@/lib/dal";
import { checkChartAccess, denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";
import { errorSummary } from "@/lib/errorSummary";
import { medgemmaConnection } from "@/lib/medgemma/config";
import { readMedGemmaSettings } from "@/lib/medgemma/settings";
import {
  fieldsOf,
  fingerprintOf,
  readTriagePatient,
  suggestFor,
  triageService,
  triageSpecialtyList,
  viewOf,
  viewsFor,
} from "@/lib/medgemma/triageSpecialty";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };
/** Patients per GET (a dashboard page). */
const MAX_IDS = 100;
/** A model that slept wakes in about 30 s; a warm one answers in about 10 s (measured). */
const SUGGEST_NOW_TIMEOUT_MS = 90_000;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** The answer that refuses a caller who may not see suggestions, or null. */
function refuse(session: UserSession | null): NextResponse | null {
  if (!session) return json({ error: "Unauthorized" }, 401);
  if (!session.isAdmin && !isTriage(session.accountType)) {
    return json({ error: "Only triage and admins see MedGemma's suggestions" }, 403);
  }
  return null;
}

/** Whether MedGemma is connected and the triage specialty suggestion is switched on. */
async function featureOn() {
  const conn = medgemmaConnection();
  if (!conn) return null;
  const s = await readMedGemmaSettings();
  return s.triageSpecialtyOn ? { conn, s } : null;
}

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  const refused = refuse(session);
  if (refused || !session) return refused!;
  try {
    if (!(await featureOn())) return json({ suggestions: [] });
    const ids = [...new Set((request.nextUrl.searchParams.get("patientIds") ?? "").split(",").map((s) => s.trim()))]
      .filter((s) => UUID.test(s))
      .slice(0, MAX_IDS);
    // Only charts this person may open: a suggestion's reason comes from the chart.
    const checks = await Promise.all(ids.map(async (id) => ((await checkChartAccess(session, id)).status === "allowed" ? id : null)));
    const allowed = checks.filter((id): id is string => id !== null);
    return json({ suggestions: await viewsFor(allowed) });
  } catch (error) {
    console.error("[medgemma] could not read suggestions:", errorSummary(error));
    return json({ error: "Could not read MedGemma's suggestions" }, 500);
  }
}

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  const refused = refuse(session);
  if (refused || !session) return refused!;
  const body = (await request.json().catch(() => null)) as { patientId?: unknown } | null;
  const patientId = typeof body?.patientId === "string" ? body.patientId : "";
  if (!UUID.test(patientId)) return json({ error: "Patient ID is required" }, 400);
  try {
    const on = await featureOn();
    if (!on) return json({ error: "MedGemma's specialty suggestion is not switched on" }, 409);
    if (!on.s.suggestNowFast) return json({ error: "Suggest now is off: suggestions come in the next batch" }, 409);
    // Asking reads the chart's fields and sends them to the model: a use of the chart, recorded.
    const denied = await denyUnlessChartAccess(session, patientId, request);
    if (denied) return denied;
    const patient = await readTriagePatient(patientId);
    if (!patient) return json({ error: "Patient Not Found" }, 404);
    if ((patient.specialtyNames ?? []).length > 0) return json({ error: "The patient has a specialty already" }, 409);
    // The list of the patient's own space (a demo visitor's answer may narrow it, org-modules D14).
    const scope = patient.demoSpace ? { demoSpace: patient.demoSpace } : null;
    const [list, service] = await Promise.all([triageSpecialtyList(scope), triageService(scope)]);
    if (list.length === 0) return json({ error: "Your organization offers no specialty for patients" }, 409);
    const fields = fieldsOf(patient);
    if (!(fields.complaint?.trim() || fields.diagnosis?.trim())) return json({ error: "Nothing to read yet: no complaint or diagnosis" }, 409);
    const fingerprint = fingerprintOf(fields, list, service);
    const { row, error } = await suggestFor(
      { patient, fields, fingerprint, attempts: 1, list, service },
      { conn: on.conn, runsOn: on.s.runsOn, source: "suggest_now", timeoutMs: SUGGEST_NOW_TIMEOUT_MS },
    );
    if (error) return json({ error: error.message, suggestion: viewOf(patientId, fingerprint, row) }, 502);
    return json({ suggestion: viewOf(patientId, fingerprint, row) });
  } catch (error) {
    console.error("[medgemma] suggest now failed:", errorSummary(error));
    return json({ error: "Could not ask MedGemma" }, 500);
  }
}
