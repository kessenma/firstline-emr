// Docs: https://docs.firstline.care/admin/beta-features/
// apps/web/lib/betaFeatures.ts
//
// Beta features on this server (anesthesia plan, D21): which ones an admin has switched on, and
// the switch itself. The list of features is BETA_FEATURES in @firstline/shared/beta-features;
// `org_feature_flags` holds one row per feature that was ever switched, with who did it and
// when. No row means off.
//
// Read on every request that asks, with no cache: a switch takes effect at once, and the read is
// one small primary-key lookup.

import { eq } from "drizzle-orm";
import {
  BETA_FEATURES,
  FEATURE_OFF_CODE,
  enabledBetaFeatureKeys,
  featureOffMessage,
  type BetaFeatureKey,
  type BetaFeatureState,
} from "@firstline/shared/beta-features";
import { db } from "@/db";
import { orgFeatureFlags, users } from "@/db/schema";
import { errorSummary } from "@/lib/errorSummary";

/** Every beta feature with its switch, for the admin section. */
export async function listBetaFeatures(): Promise<BetaFeatureState[]> {
  const rows = await db.select().from(orgFeatureFlags);
  return BETA_FEATURES.map((feature) => {
    const row = rows.find((r) => r.key === feature.key);
    return {
      ...feature,
      enabled: row?.enabled === true,
      changedAt: row ? row.changedAt.toISOString() : null,
      changedById: row?.changedById ?? null,
      changedByName: row?.changedByName ?? null,
    };
  });
}

/**
 * The keys that are on, for the organization profile every client reads. Never throws: on a
 * database without the table yet, or a database hiccup, every beta feature reads as off.
 */
export async function enabledBetaFeatures(): Promise<BetaFeatureKey[]> {
  try {
    const rows = await db
      .select({ key: orgFeatureFlags.key, enabled: orgFeatureFlags.enabled })
      .from(orgFeatureFlags);
    return enabledBetaFeatureKeys(rows);
  } catch (error) {
    console.error("[beta-features] Could not read the switches:", errorSummary(error));
    return [];
  }
}

/** Is one feature on? Used by the routes of that feature before every write. */
export async function isBetaFeatureEnabled(key: BetaFeatureKey): Promise<boolean> {
  const [row] = await db
    .select({ enabled: orgFeatureFlags.enabled })
    .from(orgFeatureFlags)
    .where(eq(orgFeatureFlags.key, key))
    .limit(1);
  return row?.enabled === true;
}

/** What a route answers when its feature is off: 403 with a plain sentence and a code. */
export function featureOffBody(key: BetaFeatureKey): { error: string; code: typeof FEATURE_OFF_CODE } {
  return { error: featureOffMessage(key), code: FEATURE_OFF_CODE };
}

/**
 * Switches a feature on or off and records who did it and when. Switching to the state it
 * already has changes nothing (the record of who switched it last stays).
 */
export async function setBetaFeature(
  key: BetaFeatureKey,
  enabled: boolean,
  userId: string,
): Promise<BetaFeatureState[]> {
  await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ enabled: orgFeatureFlags.enabled })
      .from(orgFeatureFlags)
      .where(eq(orgFeatureFlags.key, key))
      .for("update")
      .limit(1);
    if (current && current.enabled === enabled) return;
    if (!current && !enabled) return;
    const [user] = await tx
      .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const name = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email : null;
    const now = new Date();
    await tx
      .insert(orgFeatureFlags)
      .values({ key, enabled, changedById: userId, changedByName: name, changedAt: now })
      .onConflictDoUpdate({
        target: orgFeatureFlags.key,
        set: { enabled, changedById: userId, changedByName: name, changedAt: now },
      });
  });
  return listBetaFeatures();
}
