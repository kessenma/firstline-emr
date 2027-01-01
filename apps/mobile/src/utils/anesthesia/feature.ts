// apps/mobile/src/utils/anesthesia/feature.ts
// The one gate of the anesthesia record on the phone (plan D21): it shows when the
// organization's profile lists the beta feature, and only then. With the feature off the app
// draws nothing of it and runs none of its queries. Pure.
//
// The server tells clients what is on through `betaFeatures` and `modules` in /api/org/profile;
// `isAnesthesiaOn` asks the modules seam (`@firstline/shared/modules`). A server from before
// this work sends no Beta list: that reads as off.
import {
  ANESTHESIA_BADGE_LABEL,
  ANESTHESIA_BETA_NOTE,
  ANESTHESIA_RECORD_FEATURE,
  betaFeature,
} from '@firstline/shared/beta-features';
import { ANESTHESIA_RECORD_MODULE, isModuleOn, type ModulesSource } from '@firstline/shared/modules';

/**
 * The slim line every screen of the record carries: the record stays in review until an
 * anesthesiologist has looked it over. The sentence lives in shared, so the web says the same.
 */
export const BETA_LINE = ANESTHESIA_BETA_NOTE;

/** The word on the small badge beside the feature's name ("In review"). */
export const BETA_BADGE = ANESTHESIA_BADGE_LABEL;

export const FEATURE_TITLE = betaFeature(ANESTHESIA_RECORD_FEATURE)?.title ?? 'Anesthesia record';

/** What a screen left open says once the feature is switched off. */
export const FEATURE_OFF_SCREEN =
  'The anesthesia record is switched off for your organization. Nothing recorded is removed. An admin can switch it on under Beta features.';

export function isAnesthesiaOn(profile: ModulesSource | null | undefined): boolean {
  // The organization modules seam (docs/features/org-modules/README.md, D1): on = the surgery
  // module on and the Beta switch on. A profile without `modules` reads surgery as on.
  return isModuleOn(profile, ANESTHESIA_RECORD_MODULE);
}
