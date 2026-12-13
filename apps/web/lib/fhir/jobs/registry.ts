// lib/fhir/jobs/registry.ts
// Which step function advances a job, by kind and status. The step functions live with their
// packages (export: P2-A, import: P2-B); `stepModules.ts` gathers them.

import type { FhirJobKind, FhirJobStatus, StepFunction } from "./types";

export interface StepRegistry {
  exportAll: StepFunction;
  importPlan: StepFunction;
  importApply: StepFunction;
}

/** Job kinds that can be created now. `pull` and `send` arrive in Phase 3. */
export const AVAILABLE_KINDS: readonly FhirJobKind[] = ["export_all", "import_file"];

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
    default:
      return null;
  }
}
