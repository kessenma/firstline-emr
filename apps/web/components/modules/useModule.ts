// apps/web/components/modules/useModule.ts
"use client";
//
// The organization modules seam for client components (docs/features/org-modules/README.md, D1,
// D2). The root layout puts `modules` into the organization profile (lib/modules.ts,
// profileSwitches); these hooks read it through `useOrg()`. A profile without `modules` means
// the defaults (surgery on), so a screen never decides on its own whether a module is on.

import { isModuleOn, modulesOn, type ModuleKey } from "@firstline/shared/modules";
import { useOrg } from "@/components/org/OrgProvider";

export { ANESTHESIA_RECORD_MODULE, SURGERY_MODULE, type ModuleKey } from "@firstline/shared/modules";

/** Is this module on for the organization? */
export function useModule(key: ModuleKey): boolean {
  return isModuleOn(useOrg(), key);
}

/** Every module that is on, in list order. */
export function useModules(): ModuleKey[] {
  return modulesOn(useOrg());
}
