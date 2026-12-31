// apps/mobile/src/hooks/useStatusSet.ts
//
// The status set the organization's patients follow on the phone (docs/features/org-modules/
// README.md, D5): surgical while the surgery module is on, telehealth (New, In care, Follow-up,
// Closed) while it is off. Every phone status picker, filter, gate and create default reads it
// here; the web reads the same answer in apps/web/hooks/usePatientStatusSet.ts and the server in
// apps/web/lib/patient/statusSet.ts. Missions bring their own modules in Phase 7.
//
// It follows the cached organization profile (hooks/useModule.ts), so an offline phone keeps
// the set it last saw.

import { statusSetFor, type StatusSet } from '@firstline/shared/patient';
import { SURGERY_MODULE, moduleOnNow, useModule } from './useModule';

export type { StatusSet } from '@firstline/shared/patient';

/** The set for screens. */
export function useStatusSet(): StatusSet {
  return statusSetFor(useModule(SURGERY_MODULE));
}

/** The same set right now, for code outside React. */
export function statusSetNow(): StatusSet {
  return statusSetFor(moduleOnNow(SURGERY_MODULE));
}
