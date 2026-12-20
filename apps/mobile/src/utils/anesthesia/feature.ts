// apps/mobile/src/utils/anesthesia/feature.ts
// The one gate of the anesthesia record on the phone (plan D21): it shows when the
// organization's profile lists the beta feature, and only then. With the feature off the app
// draws nothing of it and runs none of its queries. Pure.
//
// The server tells clients what is on through `betaFeatures` in /api/org/profile. A server from
// before this work sends no such list: that reads as off.
import {
  ANESTHESIA_BETA_NOTE,
  ANESTHESIA_RECORD_FEATURE,
  BETA_BADGE_LABEL,
  betaFeature,
  isBetaFeatureOn,
} from '@firstline/shared/beta-features';

/**
 * The slim line every screen of the record carries: the record stays a beta until an
 * anesthesiologist has looked it over. The sentence lives in shared, so the web says the same.
 */
export const BETA_LINE = ANESTHESIA_BETA_NOTE;

/** The word on the small badge beside the feature's name. */
export const BETA_BADGE = BETA_BADGE_LABEL;

export const FEATURE_TITLE = betaFeature(ANESTHESIA_RECORD_FEATURE)?.title ?? 'Anesthesia record';

/** What a screen left open says once the feature is switched off. */
export const FEATURE_OFF_SCREEN =
  'The anesthesia record is switched off for your organization. Nothing recorded is removed. An admin can switch it on under Beta features.';

export function isAnesthesiaOn(profile: { betaFeatures?: readonly string[] | null } | null | undefined): boolean {
  return isBetaFeatureOn(profile, ANESTHESIA_RECORD_FEATURE);
}
