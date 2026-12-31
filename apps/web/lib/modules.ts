// apps/web/lib/modules.ts
//
// The organization modules seam on the server (docs/features/org-modules/README.md, D1, D2, D10,
// D12). Every server-side check of "is surgery on?" or "is the anesthesia record on?" asks this
// file; nothing reads the Beta switches or a module list on its own (lib/modules.guard.test.ts).
//
// Phase 0: there is no table of module switches yet, so every module with its own switch reads
// as its default (surgery on). The anesthesia record is a Beta module: on = surgery on and its
// Beta switch on (`org_feature_flags`, lib/betaFeatures.ts). With today's data every answer is
// the one the code gave before this file existed.

import {
  MODULE_OFF,
  SURGERY_MODULE,
  modulesFromSwitches,
  moduleOffMessage,
  orgModule,
  type ModuleKey,
} from "@firstline/shared/modules";
import type { BetaFeatureKey } from "@firstline/shared/beta-features";
import { CASE_LIST_CATEGORY } from "@firstline/shared/my-cases";
import { enabledBetaFeatures, isBetaFeatureEnabled } from "@/lib/betaFeatures";

export { ANESTHESIA_RECORD_MODULE, SURGERY_MODULE, type ModuleKey } from "@firstline/shared/modules";

/** One stored module switch (an admin switched a module on or off). */
export interface ModuleSwitchRow {
  key: string;
  enabled: boolean;
}

/**
 * The stored module switches. Phase 0 has no table: no rows, so every module reads as its
 * default. Phase 1 reads `org_modules` here (and only here).
 */
async function moduleSwitchRows(): Promise<ModuleSwitchRow[]> {
  return [];
}

/**
 * Where the seam reads from. Tests swap a reader for a stand-in and put it back afterwards
 * (lib/modules.test.ts); nothing else touches this.
 */
export const moduleReaders = {
  /** The Beta keys that are on; never throws. */
  betaFeatures: enabledBetaFeatures as () => Promise<BetaFeatureKey[]>,
  /** One Beta switch, read like the Beta gates read it. */
  betaFeature: isBetaFeatureEnabled as (key: BetaFeatureKey) => Promise<boolean>,
  switchRows: moduleSwitchRows,
};

/** What the organization profile carries about switches: the Beta keys and the modules on. */
export interface ProfileSwitches {
  betaFeatures: BetaFeatureKey[];
  modules: ModuleKey[];
}

/**
 * The switch fields of the organization profile, for the one profile builder pair that exists
 * (GET /api/org/profile in lib/org and the root layout's `useOrg()`): both call this, so the
 * web and the API can't answer differently. Never throws: a database hiccup reads the Beta
 * switches as off and the module switches as their defaults.
 */
export async function profileSwitches(): Promise<ProfileSwitches> {
  const [betaFeatures, rows] = await Promise.all([
    moduleReaders.betaFeatures().catch(() => [] as BetaFeatureKey[]),
    moduleReaders.switchRows().catch(() => [] as ModuleSwitchRow[]),
  ]);
  return { betaFeatures, modules: modulesFromSwitches(rows, betaFeatures) };
}

/** The keys of the modules that are on, in list order. Never throws (see profileSwitches). */
export async function enabledModules(): Promise<ModuleKey[]> {
  return (await profileSwitches()).modules;
}

/**
 * Is one module on? For gates, pages, the sweep and the notice sender. A module whose required
 * modules are off is off. A Beta module reads its own switch row like the Beta gates always
 * have (one primary-key read; a database error throws, as before). A module with its own
 * switch costs no read in Phase 0.
 */
export async function isModuleEnabled(key: ModuleKey): Promise<boolean> {
  const m = orgModule(key);
  if (!m) return false;
  for (const required of m.requires) {
    if (!(await isModuleEnabled(required as ModuleKey))) return false;
  }
  if (m.beta) return moduleReaders.betaFeature(key as BetaFeatureKey);
  return modulesFromSwitches(await moduleReaders.switchRows()).includes(key);
}

/** What a route answers (HTTP 403) when a module is off: the module's sentence and `feature_off`. */
export function moduleOffBody(key: ModuleKey): { error: string; code: typeof MODULE_OFF.code } {
  return { error: moduleOffMessage(key), code: MODULE_OFF.code };
}

/**
 * Null while the module is on; otherwise the refusal, naming the module an admin has to switch
 * on first (the anesthesia record needs surgery).
 */
export async function moduleOffRefusal(
  key: ModuleKey,
): Promise<{ error: string; code: typeof MODULE_OFF.code } | null> {
  const m = orgModule(key);
  for (const required of m?.requires ?? []) {
    if (!(await isModuleEnabled(required as ModuleKey))) return moduleOffBody(required as ModuleKey);
  }
  return (await isModuleEnabled(key)) ? null : moduleOffBody(key);
}

/**
 * The module a notice belongs to (D12), from what the sender already passes. Every My cases and
 * anesthesia request notice goes out in the case-list category; the anesthesia record needs
 * surgery, so `surgery` covers both until the notice catalog names each kind's module (Phase 2).
 */
export function noticeModule(notice: { category?: string | null }): ModuleKey | null {
  return notice.category === CASE_LIST_CATEGORY ? SURGERY_MODULE : null;
}
