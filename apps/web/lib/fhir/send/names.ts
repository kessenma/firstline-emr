// lib/fhir/send/names.ts
// Patient names for a send reopened from Past runs (Kyle, 2026-12-13): the results name patients
// from the session's pick list, which a reopened send doesn't have.
//
//   GET /api/admin/data-exchange/jobs/{id}/patient-names → PatientNamesResponse (jobs/api.ts)
//
// - Admin only (401 signed out, 403 non-admin), the same check as the other jobs routes.
// - Only the patients in that send job's report; patients removed since are left out.
// - A read, not an audited action: it writes no data_exchange_log row (the D19 connection routes
//   log every call; showing a past result again isn't something an admin did to the exchange).
// - Never logs names: errors are logged by class only.

import { inArray } from "drizzle-orm";
import { db as appDb } from "@/db";
import { patients } from "@/db/schema";
import type { PatientNamesResponse } from "../jobs/api";
import { JobApiError } from "../jobs/confirm";
import { withAdmin, type AdminDeps, type AdminOptions } from "../jobs/http";
import { loadJob, type JobsDb } from "../jobs/runner";
import type { JobReport } from "../jobs/types";
import { MAX_SEND_PATIENTS } from "./job";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Patient ids in a send report, in report order, without repeats or anything that isn't an id. */
export function patientIdsInReport(report: JobReport | null | undefined): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const p of report?.send ?? []) {
    const id = typeof p?.patientId === "string" ? p.patientId.toLowerCase() : "";
    if (!UUID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_SEND_PATIENTS) break;
  }
  return ids;
}

/** "First Last" as the readiness list shows it; null when both are empty. */
export function displayName(firstName: string | null | undefined, lastName: string | null | undefined): string | null {
  const name = `${firstName ?? ""} ${lastName ?? ""}`.replace(/\s+/g, " ").trim();
  return name || null;
}

/** { patientId: name } for the patients in one send job's report. */
export async function patientNamesForJob(jobId: string, db?: JobsDb): Promise<PatientNamesResponse> {
  if (!UUID_RE.test(jobId)) throw new JobApiError(404, "No such job");
  const d = db ?? (appDb as unknown as JobsDb);
  const job = await loadJob(d, jobId);
  if (!job) throw new JobApiError(404, "No such job");
  if (job.kind !== "send") throw new JobApiError(400, "Only a send has patient names");
  const ids = patientIdsInReport(job.report as JobReport | null);
  const names: Record<string, string> = {};
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await d
      .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName })
      .from(patients)
      .where(inArray(patients.id, ids.slice(i, i + 500)));
    for (const r of rows) {
      const name = displayName(r.firstName, r.lastName);
      if (name) names[r.id] = name;
    }
  }
  return { names };
}

export interface PatientNamesRouteDeps extends AdminDeps {
  names(jobId: string): Promise<PatientNamesResponse>;
}

/** The route's handler: the admin check, then the names, never cached by the browser. */
export async function patientNamesRoute(
  request: Request,
  jobId: string,
  deps: Partial<PatientNamesRouteDeps> & Pick<AdminOptions, "cliScope"> = {},
): Promise<Response> {
  const { names = (id: string) => patientNamesForJob(id), ...admin } = deps;
  return withAdmin(
    request,
    async () => Response.json(await names(jobId), { headers: { "Cache-Control": "no-store" } }),
    admin,
  );
}
