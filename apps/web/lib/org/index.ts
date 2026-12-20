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
import { enabledBetaFeatures } from "@/lib/betaFeatures";
import type { PublicOrgProfile } from "@firstline/shared/org";

/**
 * What GET /api/org/profile returns. On a demo server it also carries `demo`
 * (docs/features/demo-mode-contract.md); everywhere else the field is absent.
 * `betaFeatures` lists the keys of the beta features an admin has switched on
 * (@firstline/shared/beta-features); it is always present, and empty when all are off.
 */
export async function getPublicOrgProfile(): Promise<PublicOrgProfile> {
  const [profile, versions, demo, betaFeatures] = await Promise.all([
    getOrgProfile(),
    getStaffDocumentVersionIds(),
    demoProfileField(),
    enabledBetaFeatures(),
  ]);
  return { ...toPublicProfile(profile, versions), betaFeatures, ...demo };
}
