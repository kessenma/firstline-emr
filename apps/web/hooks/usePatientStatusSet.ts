// apps/web/hooks/usePatientStatusSet.ts
"use client";
//
// The status set the organization's patients follow (docs/features/org-modules/README.md, D5):
// surgical while the surgery module is on, telehealth (New, In care, Follow-up, Closed) while it
// is off. Every status picker, filter and gate on the web reads it here; the server decides the
// same way in lib/patient/statusSet.ts. Missions bring their own modules in Phase 7.

import { statusSetFor, type StatusSet } from "@firstline/shared/patient";
import { SURGERY_MODULE, useModule } from "@/components/modules/useModule";

export type { StatusSet } from "@firstline/shared/patient";

export function usePatientStatusSet(): StatusSet {
  return statusSetFor(useModule(SURGERY_MODULE));
}
