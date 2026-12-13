// lib/fhir/jobs/stepModules.ts
// The step functions other packages provide (names fixed in api.ts), gathered for the runner.

import { exportAllStep } from "@/lib/fhir/export/exportAll";
import { importApplyStep, importPlanStep, undoImport } from "@/lib/fhir/import/steps";
import { pullStep } from "@/lib/fhir/pull";
import { sendStep } from "@/lib/fhir/send";
import type { StepRegistry } from "./registry";

export const defaultSteps: StepRegistry = {
  exportAll: exportAllStep,
  importPlan: importPlanStep,
  importApply: importApplyStep,
  pull: pullStep,
  send: sendStep,
};

export { undoImport };
