// app/api/admin/data-exchange/connection/_lib/pull.ts
// POST /connection/pull → a `pull` job (lib/fhir/pull createPullJob, P3-B), stepped like a file
// import with the Phase 2 job routes. P3-B builds lib/fhir/pull in parallel; until it is merged
// this answers "not available yet". When it lands, the lead replaces the body of startPull with:
//
//   return createPullJob(actor);            // import { createPullJob } from "@/lib/fhir/pull";

import { JobApiError } from "@/lib/fhir/jobs/confirm";
import type { JobView } from "@/lib/fhir/jobs/api";
import type { GuardActor } from "./guard";

export const PULL_NOT_AVAILABLE = "Pulling from OpenEMR is not available yet on this server";

export async function startPull(_actor: GuardActor): Promise<JobView> {
  throw new JobApiError(400, PULL_NOT_AVAILABLE);
}
