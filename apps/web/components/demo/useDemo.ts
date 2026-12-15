// apps/web/components/demo/useDemo.ts
"use client";

// Is this server a demo? Clients learn it from the `demo` field of the public
// organization profile and nowhere else (docs/features/demo-mode-contract.md,
// section 1): never from the address, never from the build.

import { isDemoProfile, type DemoInfo } from "@firstline/shared/demo";
import { useOrg } from "@/components/org/OrgProvider";

/** The demo's roles and notice, or null on an organization's server. */
export function useDemo(): DemoInfo | null {
  const org = useOrg();
  return isDemoProfile(org) ? org.demo : null;
}
