// packages/shared/src/beta-features/index.ts
// Beta features: things that are built but still being tried (anesthesia plan, D21). An admin
// switches each one on or off for the whole organization in the admin dashboard's Beta features
// section. Every feature is off until someone switches it on.
//
// One list for the server, the web app and the phone. The server keeps the switches in
// `org_feature_flags` and tells clients which keys are on in `betaFeatures` of
// GET /api/org/profile. Clients never guess: a key that is not in that list is off, and so is
// every key on a server too old to send the list.
//
//   GET  /api/admin/GET/beta-features                       → BetaFeaturesResponse   (admins)
//   POST /api/admin/POST/beta-features  body SetBetaFeatureRequest → BetaFeaturesResponse (admins)

export * from './betaNotes';

export interface BetaFeature {
  /** Stored in `org_feature_flags.key` and sent in the organization profile. Never renamed. */
  key: string;
  title: string;
  /** One line for the admin screen: what switching it on shows to staff. */
  description: string;
}

export const ANESTHESIA_RECORD_FEATURE = 'anesthesia_record';

/** Add a feature here to give it a switch. Order is the order on screen. */
export const BETA_FEATURES = [
  {
    key: ANESTHESIA_RECORD_FEATURE,
    title: 'Anesthesia record',
    description:
      'Keep the anesthesia record of an operation: who is on the case, readings, doses, fluids and steps, then sign it.',
  },
] as const satisfies readonly BetaFeature[];

export type BetaFeatureKey = (typeof BETA_FEATURES)[number]['key'];

export function isBetaFeatureKey(value: unknown): value is BetaFeatureKey {
  return typeof value === 'string' && BETA_FEATURES.some((f) => f.key === value);
}

export function betaFeature(key: string): BetaFeature | undefined {
  return BETA_FEATURES.find((f) => f.key === key);
}

/**
 * Is a feature on, going by what the server said? Pass the organization profile (or just its
 * `betaFeatures`). Missing, null or an older server's profile without the list: off.
 */
export function isBetaFeatureOn(
  profile: { betaFeatures?: readonly string[] | null } | readonly string[] | null | undefined,
  key: BetaFeatureKey,
): boolean {
  if (!profile) return false;
  const keys = Array.isArray(profile)
    ? (profile as readonly string[])
    : (profile as { betaFeatures?: readonly string[] | null }).betaFeatures;
  return Array.isArray(keys) && keys.includes(key);
}

/** The keys that are on, in registry order, from stored rows. Unknown keys are left out. */
export function enabledBetaFeatureKeys(
  rows: readonly { key: string; enabled: boolean }[],
): BetaFeatureKey[] {
  return BETA_FEATURES.filter((f) => rows.some((r) => r.key === f.key && r.enabled === true)).map(
    (f) => f.key,
  );
}

/** One feature as the admin section shows it. */
export interface BetaFeatureState extends BetaFeature {
  enabled: boolean;
  /** Who last switched it, and when (ISO). Null while it has never been switched. */
  changedAt: string | null;
  changedById: string | null;
  changedByName: string | null;
}

export interface BetaFeaturesResponse {
  features: BetaFeatureState[];
}

export interface SetBetaFeatureRequest {
  key: string;
  enabled: boolean;
}

/** Reads a switch request. Only a known key and a real true/false pass. */
export function validateSetBetaFeature(
  body: unknown,
): { ok: true; value: { key: BetaFeatureKey; enabled: boolean } } | { ok: false; error: string } {
  const b = body as { key?: unknown; enabled?: unknown } | null;
  if (!b || typeof b !== 'object') return { ok: false, error: 'Send a feature key and on or off.' };
  if (!isBetaFeatureKey(b.key)) return { ok: false, error: 'This server does not know that beta feature.' };
  if (typeof b.enabled !== 'boolean') return { ok: false, error: 'Say whether the feature is on or off.' };
  return { ok: true, value: { key: b.key, enabled: b.enabled } };
}

/** What a route answers when a beta feature is off (HTTP 403). */
export const FEATURE_OFF_CODE = 'feature_off';

export function featureOffMessage(key: BetaFeatureKey): string {
  const title = betaFeature(key)?.title ?? 'This feature';
  return `${title} is switched off for this organization. An admin can switch it on under Beta features.`;
}
