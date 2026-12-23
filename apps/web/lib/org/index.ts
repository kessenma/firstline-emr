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
import { uiLanguagesProfileField } from "@/lib/i18n/offered";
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
 * `uiLanguages` lists the languages offered to staff (UI_LANGUAGES; lib/i18n/offered.ts). It is
 * there only when more than English is offered: with the setting unset the answer is the one
 * from before the field existed. The phone app reads it to know which languages to offer.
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
    // Present only when UI_LANGUAGES offers staff a language besides English.
    ...uiLanguagesProfileField(),
    dataShape: serverDataShape(),
  };
}
