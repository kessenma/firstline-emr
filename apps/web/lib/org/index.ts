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
import { serverVersion } from "@/lib/server-config/serverVersion";
import { demoProfileField } from "@/lib/demo/info";
import { profileSwitches } from "@/lib/modules";
import { specialtyFieldsProfileField } from "@/lib/specialties/offered";
import { surgeryClearanceProfileField } from "./surgeryClearance";
import type { PublicOrgProfile } from "@firstline/shared/org";
import type { MissionWordKey } from "@firstline/shared/org";
import { narrowMissionWord } from "@firstline/shared/demo";
import { setupOfScope, type SetupScope } from "@/lib/demo/visitorSetup";
import { withLeftOutPatients } from "@/lib/demo/setupPatients";
import { withLeftOutMissions } from "@/lib/demo/setupMissions";

/**
 * What GET /api/org/profile returns. On a demo server it also carries `demo`
 * (docs/features/demo-mode-contract.md); everywhere else the field is absent.
 * `betaFeatures` lists the keys of the beta features an admin has switched on
 * (@firstline/shared/beta-features); it is always present, and empty when all are off.
 * `modules` lists the organization modules that are on (@firstline/shared/modules); it is always
 * present. Both come from lib/modules.ts (profileSwitches), which the root layout calls too.
 * While the anesthesia record is on it also carries `surgeryClearance`: which clearances a
 * patient needs before surgery (read it with `surgeryClearanceOf` from
 * @firstline/shared/anesthesia; a profile without the field means the default).
 * `specialtyFields` lists the specialty fields in use with the specialties they offer
 * (lib/specialties/offered.ts; the root layout carries it too); pickers read it with
 * `offeredSpecialtyNames`. Left out when the catalogue could not be read.
 * `dataShape` is this server's data shape number (lib/dataShape.ts), `version` its version number
 * (lib/server-config/serverVersion.ts).
 * `viewer`: on a demo, the signed-in visitor (their space). Their answer to "Surgical missions or
 * telehealth?" narrows `modules`, `specialtyFields` and `missionWord` and is sent as `demo.setup`
 * (org-modules D14), and for telehealth `demo.leftOutPatients` / `demo.leftOutMissions` list the
 * seed copies and seeded missions the phone's lists leave out; everyone else gets the
 * organization's profile.
 * `uiLanguages` lists the languages offered to staff (UI_LANGUAGES; lib/i18n/offered.ts). It is
 * there only when more than English is offered: with the setting unset the answer is the one
 * from before the field existed. The phone app reads it to know which languages to offer.
 */
export async function getPublicOrgProfile(viewer?: SetupScope | null): Promise<PublicOrgProfile> {
  const [profile, versions, demo, switches, specialtyFields] = await Promise.all([
    getOrgProfile(),
    getStaffDocumentVersionIds(),
    demoProfileField(viewer),
    profileSwitches(viewer),
    specialtyFieldsProfileField(viewer),
  ]);
  const clearance = await surgeryClearanceProfileField(switches.modules);
  // A telehealth visitor's phone also gets the ids its lists leave out (lib/demo/setupPatients.ts);
  // only here, not in the root layout's `demo`, since the web filters its lists on the server.
  // The same for the seeded surgical missions (lib/demo/setupMissions.ts).
  const demoField = demo.demo ? { demo: withLeftOutMissions(await withLeftOutPatients(demo.demo, viewer), viewer) } : {};
  return {
    ...toPublicProfile(profile, versions),
    betaFeatures: switches.betaFeatures,
    modules: switches.modules,
    ...specialtyFields,
    missionWord: await missionWordFor(profile.work.missionWord, viewer),
    ...clearance,
    // Present only when PATIENT_DRAFT_LANGUAGES switches a draft patient language on.
    ...patientDraftProfileField(),
    // Present only when UI_LANGUAGES offers staff a language besides English.
    ...uiLanguagesProfileField(),
    // On a demo, `demo` stays just before the shape number and the version (dataShape.db.test).
    ...demoField,
    dataShape: serverDataShape(),
    version: serverVersion(),
  };
}

/**
 * The word for "mission" a viewer reads (programs D2): the organisation's own, or on a demo the
 * Telehealth preset's for a visitor who answered "Telehealth" (org-modules D14, like `modules`).
 * Nothing is read for anyone without a space. Never throws.
 */
export async function missionWordFor(word: MissionWordKey, viewer?: SetupScope | null): Promise<MissionWordKey> {
  if (!viewer?.demoSpace) return word;
  const setup = await setupOfScope(viewer).catch(() => null);
  return narrowMissionWord(word, setup);
}
