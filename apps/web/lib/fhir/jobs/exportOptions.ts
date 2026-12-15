// lib/fhir/jobs/exportOptions.ts
// Checking the optional narrowing of an export-all job (Phase 8: `firstline export all
// --mission … --types …`; shape ExportAllOptions in @firstline/shared/cli). Nothing given means
// every chart and type, stored as `{}` exactly as before.

import type { ExportAllJobOptions } from "../export/exportAll";
import { JobApiError } from "./confirm";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EXPORT_OPTION_LIMITS = { missions: 50 } as const;

export interface ExportOptionDeps {
  /** The ids among `ids` that are missions. */
  existingMissionIds(ids: string[]): Promise<string[]>;
  /** Resource types export-all writes (its sources' types), in file order. */
  exportableTypes(): Promise<readonly string[]>;
}

/** Validates `{ missionIds?, types? }` from a request body; 400 with details when wrong. */
export async function parseExportAllOptions(
  body: { missionIds?: unknown; types?: unknown },
  deps: ExportOptionDeps,
): Promise<ExportAllJobOptions> {
  const out: ExportAllJobOptions = {};

  if (body.missionIds !== undefined) {
    const raw = body.missionIds;
    if (!Array.isArray(raw) || raw.length === 0 || raw.some((v) => typeof v !== "string" || !UUID_RE.test(v))) {
      throw new JobApiError(400, "missionIds must be a non-empty list of mission ids");
    }
    const ids = [...new Set((raw as string[]).map((v) => v.toLowerCase()))];
    if (ids.length > EXPORT_OPTION_LIMITS.missions) {
      throw new JobApiError(400, `Choose at most ${EXPORT_OPTION_LIMITS.missions} missions`);
    }
    const found = new Set(await deps.existingMissionIds(ids));
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length) throw new JobApiError(400, "No such mission", missing);
    out.missionIds = ids;
  }

  if (body.types !== undefined) {
    const raw = body.types;
    if (!Array.isArray(raw) || raw.length === 0 || raw.some((v) => typeof v !== "string")) {
      throw new JobApiError(400, "types must be a non-empty list of FHIR resource types");
    }
    const types = [...new Set(raw as string[])];
    const exportable = await deps.exportableTypes();
    const unknown = types.filter((t) => !exportable.includes(t));
    if (unknown.length) throw new JobApiError(400, "Export can't write these types", unknown);
    // In the order the export writes them, so the files and report read the same way each time.
    out.types = exportable.filter((t) => types.includes(t));
  }

  return out;
}
