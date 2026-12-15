// apps/web/lib/org/index.ts
//
// Organization identity: profile, logo and legal documents. Everything that
// shows "who is treating me" reads from here (plan D3), never from the
// BRAND_NAME constant, which is the product name.

export * from "./profile";
export {
  getPublishedLegalDocument,
  getStaffDocumentVersionIds,
  getPendingStaffAgreements,
  recordStaffAgreements,
  checkPatientConsent,
  recordPatientConsent,
  getPatientConsents,
} from "./legal";

import { getStaffDocumentVersionIds } from "./legal";
import { getOrgProfile, toPublicProfile } from "./profile";
import { demoProfileField } from "@/lib/demo/info";
import type { PublicOrgProfile } from "@firstline/shared/org";

/**
 * What GET /api/org/profile returns. On a demo server it also carries `demo`
 * (docs/features/demo-mode-contract.md); everywhere else the field is absent.
 */
export async function getPublicOrgProfile(): Promise<PublicOrgProfile> {
  const [profile, versions, demo] = await Promise.all([
    getOrgProfile(),
    getStaffDocumentVersionIds(),
    demoProfileField(),
  ]);
  return { ...toPublicProfile(profile, versions), ...demo };
}
