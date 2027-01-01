// apps/web/lib/modules.ts
//
// The organization modules seam on the server (docs/features/org-modules/README.md, D1, D2, D10,
// D12). Every server-side check of "is surgery on?" or "is the anesthesia record on?" asks this
// file; nothing reads the Beta switches or a module list on its own (lib/modules.guard.test.ts).
//
// Phase 1: the module switches are rows of `org_modules` (one per module an admin has switched);
// a module without a row reads as its default (surgery on). The anesthesia record is a Beta
// module: on = surgery on and its Beta switch on (`org_feature_flags`, lib/betaFeatures.ts). On a
// server where nobody has switched a module, every answer is the one the code gave before this
// file existed.

import {
  MODULE_OFF,
  SURGERY_MODULE,
  modulesFromSwitches,
  moduleOffMessage,
  orgModule,
  type ModuleKey,
  type OrgModule,
} from "@firstline/shared/modules";
import type { BetaFeatureKey } from "@firstline/shared/beta-features";
import { CASE_LIST_CATEGORY } from "@firstline/shared/my-cases";
import { noticeModuleOf, type NoticeKindId } from "@firstline/shared/notifications";
import { db } from "@/db";
import { orgModules } from "@/db/schema";
import { enabledBetaFeatures, isBetaFeatureEnabled } from "@/lib/betaFeatures";
import { narrowModules } from "@firstline/shared/demo";
import { setupOfScope, type SetupScope } from "@/lib/demo/visitorSetup";

export { ANESTHESIA_RECORD_MODULE, SURGERY_MODULE, type ModuleKey } from "@firstline/shared/modules";

/** One stored module switch (an admin switched a module on or off). */
export interface ModuleSwitchRow {
  key: string;
  enabled: boolean;
}

/**
 * The stored module switches (`org_modules`), read here and only here; lib/moduleSwitches.ts
 * writes them. No rows: every module reads as its default. One small read of a table with a
 * row per module; a database error throws (profileSwitches catches it).
 */
async function moduleSwitchRows(): Promise<ModuleSwitchRow[]> {
  return db.select({ key: orgModules.key, enabled: orgModules.enabled }).from(orgModules);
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
export async function profileSwitches(viewer?: SetupScope | null): Promise<ProfileSwitches> {
  const [betaFeatures, rows, setup] = await Promise.all([
    moduleReaders.betaFeatures().catch(() => [] as BetaFeatureKey[]),
    moduleReaders.switchRows().catch(() => [] as ModuleSwitchRow[]),
    viewerSetup(viewer),
  ]);
  return { betaFeatures, modules: narrowModules(modulesFromSwitches(rows, betaFeatures), setup) };
}

/**
 * A demo visitor's answer to "Surgical missions or telehealth?" (org-modules D14): it narrows the
 * modules that visitor sees and the checks of their own requests, never the server's switches.
 * Null at once without a viewer with a space (every organization's server). Never throws.
 */
async function viewerSetup(viewer: SetupScope | null | undefined) {
  if (!viewer?.demoSpace) return null;
  return setupOfScope(viewer).catch(() => null);
}

/** The keys of the modules that are on, in list order. Never throws (see profileSwitches). */
export async function enabledModules(viewer?: SetupScope | null): Promise<ModuleKey[]> {
  return (await profileSwitches(viewer)).modules;
}

/**
 * Is one module on? For gates, pages, the sweep and the notice sender. A module whose required
 * modules are off is off. A Beta module reads its own switch row like the Beta gates always
 * have (one primary-key read; a database error throws, as before). A module with its own
 * switch reads the stored switches (one small read; a database error throws, like the Beta gate).
 */
export async function isModuleEnabled(key: ModuleKey, viewer?: SetupScope | null): Promise<boolean> {
  return (await firstModuleOff(key, viewer)) === null;
}

/**
 * The module that keeps `key` off: a required module that is off (checked first), or `key`
 * itself; null while it is on. Reads the stored switches at most once.
 */
async function firstModuleOff(key: ModuleKey, viewer?: SetupScope | null): Promise<ModuleKey | null> {
  const m = orgModule(key);
  if (!m) return key;
  // A demo visitor's narrowing (D14): what it leaves out reads as off for their own requests.
  if (viewer?.demoSpace) {
    const setup = await viewerSetup(viewer);
    if (setup) {
      for (const k of [...m.requires, key]) {
        if (narrowModules([k as ModuleKey], setup).length === 0) return k as ModuleKey;
      }
    }
  }
  let rows: ModuleSwitchRow[] | null = null;
  const switchOn = async (mod: OrgModule): Promise<boolean> => {
    if (mod.beta) return moduleReaders.betaFeature(mod.key as BetaFeatureKey);
    rows ??= await moduleReaders.switchRows();
    return modulesFromSwitches(rows).includes(mod.key as ModuleKey);
  };
  for (const required of m.requires) {
    const r = orgModule(required);
    if (!r || r.requires.length > 0) {
      // A required module that needs others in turn: ask it whole.
      const off = await firstModuleOff(required as ModuleKey);
      if (off) return off;
    } else if (!(await switchOn(r))) {
      return required as ModuleKey;
    }
  }
  return (await switchOn(m)) ? null : key;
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
  viewer?: SetupScope | null,
): Promise<{ error: string; code: typeof MODULE_OFF.code } | null> {
  const off = await firstModuleOff(key, viewer);
  return off ? moduleOffBody(off) : null;
}

/**
 * The module a notice belongs to (D12). A sender that names its catalog kind (`notice`) gets that
 * kind's module from the catalog (`case_list.*` surgery, `anesthesia.*` the anesthesia record).
 * A case-list notice that names no kind still counts as surgery, as before the catalog said.
 */
export function noticeModule(notice: { notice?: NoticeKindId | null; category?: string | null }): ModuleKey | null {
  if (notice.notice) return noticeModuleOf(notice.notice);
  return notice.category === CASE_LIST_CATEGORY ? SURGERY_MODULE : null;
}
