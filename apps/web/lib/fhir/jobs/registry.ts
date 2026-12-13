// lib/fhir/jobs/registry.ts
// Which step function advances a job, by kind and status. The step functions live with their
// packages (export: P2-A, import: P2-B); `stepModules.ts` gathers them.

import type { FhirJobKind, FhirJobStatus, StepFunction } from "./types";

export interface StepRegistry {
  exportAll: StepFunction;
  importPlan: StepFunction;
  importApply: StepFunction;
  /**
   * Phase 3 (P3-B): queued/running pull jobs. Starts the export, polls, downloads, fetches
   * medicines per patient (V16), then runs the import plan on what it fetched and leaves the job
   * at awaiting_confirmation like a file import. Applying and undo reuse the import steps.
   */
  pull?: StepFunction;
  /** Phase 3 (P3-C): queued/running send jobs, one patient per step. */
  send?: StepFunction;
}

/** Job kinds that can be created now. `pull` and `send` arrive in Phase 3. */
export const AVAILABLE_KINDS: readonly FhirJobKind[] = ["export_all", "import_file"];

/** Kinds that can be created with these step functions. */
export function availableKinds(steps: StepRegistry): FhirJobKind[] {
  return [
    ...AVAILABLE_KINDS,
    ...(steps.pull ? (["pull"] as const) : []),
    ...(steps.send ? (["send"] as const) : []),
  ];
}

export function stepFor(
  kind: FhirJobKind,
  status: FhirJobStatus,
  steps: StepRegistry,
): StepFunction | null {
  switch (kind) {
    case "export_all":
      return status === "queued" || status === "running" ? steps.exportAll : null;
    case "import_file":
      if (status === "queued" || status === "running") return steps.importPlan;
      if (status === "applying") return steps.importApply;
      return null;
    case "pull":
      if (status === "queued" || status === "running") return steps.pull ?? null;
      if (status === "applying") return steps.importApply;
      return null;
    case "send":
      return status === "queued" || status === "running" ? (steps.send ?? null) : null;
    default:
      return null;
  }
}
