// app/api/admin/data-exchange/connection/_lib/pull.ts
// POST /connection/pull → a `pull` job (lib/fhir/pull createPullJob, P3-B), stepped like a file
// import with the Phase 2 job routes. createPullJob checks the connection and writes the "pull
// started" log row itself. P3-B is built in parallel; until it is merged into this branch this
// answers "not available yet". When it is, the lead replaces the body of startPull with:
//
//   return createPullJob(actor, opts);      // import { createPullJob } from "@/lib/fhir/pull";

import { JobApiError } from "@/lib/fhir/jobs/confirm";
import type { JobView } from "@/lib/fhir/jobs/api";
import type { GuardActor } from "./guard";

export const PULL_NOT_AVAILABLE = "Pulling from OpenEMR is not available yet on this server";

/** Optional body of POST /connection/pull: pull everything again, mission for new patients. */
export interface PullOptions {
  full?: unknown;
  missionId?: unknown;
}

export async function startPull(_actor: GuardActor, _opts: PullOptions): Promise<JobView> {
  throw new JobApiError(400, PULL_NOT_AVAILABLE);
}
