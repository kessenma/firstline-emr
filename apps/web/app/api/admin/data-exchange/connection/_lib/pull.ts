// app/api/admin/data-exchange/connection/_lib/pull.ts
// POST /connection/pull → a `pull` job (lib/fhir/pull createPullJob, P3-B), stepped like a file
// import with the Phase 2 job routes. createPullJob checks the connection and writes the "pull
// started" log row itself.

import { createPullJob } from "@/lib/fhir/pull";
import type { JobView } from "@/lib/fhir/jobs/api";
import type { GuardActor } from "./guard";

/** Optional body of POST /connection/pull: pull everything again, mission for new patients. */
export interface PullOptions {
  full?: boolean;
  missionId?: unknown;
}

export async function startPull(actor: GuardActor, opts: PullOptions): Promise<JobView> {
  return createPullJob(actor, opts);
}
