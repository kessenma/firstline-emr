// lib/fhir/pull/index.ts
// What the lead wires in (phase 3 → P3-B):
//   - `pullStep` for the job registry's `pull` slot (queued/running pull jobs);
//   - `createPullJob` for P3-D's POST /api/admin/data-exchange/connection/pull;
//   - `recordPullDone` / `recordPullUndone` for the after-step hook and undo (see the report).
// Applying and undoing a pull reuse the import's steps (registry.ts already routes `applying`).

import { eq } from "drizzle-orm";
import { db as appDb } from "@/db";
import { fhirConnections } from "@/db/schema/dataExchange";
import type { StepFunction } from "../jobs/types";
import type { JobsDb } from "../jobs/runner";
import { runImportPlan } from "../import/steps";
import { getImportStore, type ImportObjectStore } from "../import/store";
import { clientFromConnection } from "../remote/connection";
import { dbPullStore } from "./db";
import { makePullStep } from "./step";

/** The configured bucket, resolved on first use (the app boots without object storage). */
export const lazyImportStore: ImportObjectStore = {
  download: (...a) => getImportStore().download(...a),
  upload: (...a) => getImportStore().upload(...a),
  readFrom: (...a) => getImportStore().readFrom(...a),
  remove: (...a) => getImportStore().remove(...a),
};

const db = appDb as unknown as JobsDb;

export const pullStep: StepFunction = makePullStep({
  store: dbPullStore(db),
  client: (connection) =>
    clientFromConnection(connection, {
      saveRow: async (patch) => {
        await db.update(fhirConnections).set(patch).where(eq(fhirConnections.id, connection.id));
      },
      // Honoured only for a loopback address outside production (remote/http.ts): the local test
      // OpenEMR's self-signed certificate. Ignored for every real server, and for a connection
      // that trusts a server certificate by fingerprint (Q35), which is always checked.
      http: { insecureLocalTls: true },
    }),
  objects: lazyImportStore,
  plan: (job, ctx) => runImportPlan(appDb, job, ctx, getImportStore()),
}) as unknown as StepFunction;

export { createPullJob, recordPullDone, recordPullUndone, logPull, pullPrefix, PULL_BUSY_STATUSES } from "./job";
export { makePullStep, pullKeys, PULL_MESSAGES, STAGE_NOTES, MAX_TRANSIENT } from "./step";
export { dbPullStore, markConnectionPulled } from "./db";
export type * from "./types";
