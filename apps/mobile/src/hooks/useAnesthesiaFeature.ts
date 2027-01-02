// apps/mobile/src/hooks/useAnesthesiaFeature.ts
// The one gate of the anesthesia record (plan D21): every entry point reads it; with it off
// nothing of the record renders and none of its queries run. Since the organization modules
// seam (docs/features/org-modules/README.md, D1) it asks hooks/useModule.ts: the record is on
// when the surgery module is on and its Beta switch is on. A profile without `modules` reads
// surgery as on, so the answer is the Beta switch's, as before.
import { ANESTHESIA_RECORD_MODULE, useModule } from './useModule';

export function useAnesthesiaFeature(): { enabled: boolean } {
  return { enabled: useModule(ANESTHESIA_RECORD_MODULE) };
}
