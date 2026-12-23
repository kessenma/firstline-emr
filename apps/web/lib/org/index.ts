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
import { patientDraftProfileField } from "@/lib/patientDraftLanguages";
import { getOrgProfile, toPublicProfile } from "./profile";
import { serverDataShape } from "@/lib/dataShape";
import { demoProfileField } from "@/lib/demo/info";
import { enabledBetaFeatures } from "@/lib/betaFeatures";
import { surgeryClearanceProfileField } from "./surgeryClearance";
import type { PublicOrgProfile } from "@firstline/shared/org";

/**
 * What GET /api/org/profile returns. On a demo server it also carries `demo`
 * (docs/features/demo-mode-contract.md); everywhere else the field is absent.
 * `betaFeatures` lists the keys of the beta features an admin has switched on
 * (@firstline/shared/beta-features); it is always present, and empty when all are off.
 * While the anesthesia record is on it also carries `surgeryClearance`: which clearances a
 * patient needs before surgery (read it with `surgeryClearanceOf` from
 * @firstline/shared/anesthesia; a profile without the field means the default).
 * `dataShape` is this server's data shape number (lib/dataShape.ts).
 */
export async function getPublicOrgProfile(): Promise<PublicOrgProfile> {
  const [profile, versions, demo, betaFeatures] = await Promise.all([
    getOrgProfile(),
    getStaffDocumentVersionIds(),
    demoProfileField(),
    enabledBetaFeatures(),
  ]);
  const clearance = await surgeryClearanceProfileField(betaFeatures);
  return {
    ...toPublicProfile(profile, versions),
    betaFeatures,
    ...clearance,
    ...demo,
    // Present only when PATIENT_DRAFT_LANGUAGES switches a draft patient language on.
    ...patientDraftProfileField(),
    dataShape: serverDataShape(),
  };
}
