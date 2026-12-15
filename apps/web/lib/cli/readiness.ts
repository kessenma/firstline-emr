// lib/cli/readiness.ts
// The setup facts `GET /api/cli/keys/self` adds for `firstline doctor` (OpenEMR plan, Phase 8 →
// Commands, CliServerReadiness): object storage present (export all needs it), FHIR_CONNECTION_KEY
// usable (the connection routes answer 503 without it), automatic sending on or off (null when
// nothing is connected). Booleans only: no addresses, bucket names or setting values. Reading it
// writes no log row (it isn't an exchange action, unlike GET /connection).

import { eq } from "drizzle-orm";
import type { CliServerReadiness } from "@firstline/shared/cli";
import { fhirAutoSend, fhirConnections } from "@/db/schema/dataExchange";
import { storageConfigured } from "@/lib/fhir/jobs/files";
import { isConfigured } from "@/lib/fhir/secrets";
import type { CliDb } from "./keys/store";

export interface ReadinessDeps {
  objectStorage(): boolean;
  connectionKey(): boolean;
  /** The automatic sending mode of the connection; null when nothing is connected. */
  autoSendMode(db: Pick<CliDb, "select">): Promise<string | null>;
}

async function autoSendModeFromDb(db: Pick<CliDb, "select">): Promise<string | null> {
  const [connection] = await db.select({ id: fhirConnections.id }).from(fhirConnections).limit(1);
  if (!connection) return null;
  const [row] = await db
    .select({ mode: fhirAutoSend.mode })
    .from(fhirAutoSend)
    .where(eq(fhirAutoSend.connectionId, connection.id))
    .limit(1);
  return row?.mode ?? "off";
}

const defaultDeps: ReadinessDeps = {
  objectStorage: storageConfigured,
  connectionKey: isConfigured,
  autoSendMode: autoSendModeFromDb,
};

export async function serverReadiness(
  db: Pick<CliDb, "select">,
  deps: Partial<ReadinessDeps> = {},
): Promise<CliServerReadiness> {
  const d = { ...defaultDeps, ...deps };
  const mode = await d.autoSendMode(db);
  return {
    objectStorage: d.objectStorage() === true,
    connectionKey: d.connectionKey() === true,
    autoSend: mode === null ? null : mode !== "off",
  };
}
