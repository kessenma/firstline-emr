// apps/web/lib/demo/info.ts
//
// What a demo server tells its clients about itself: the `demo` field of the
// public organization profile (docs/features/demo-mode-contract.md, section 1).
// Both clients learn "this is a demo" from that field and nowhere else.
//
// Kept apart from lib/demo/session.ts so that reading the profile, which
// every page does, doesn't load the seed data.

import { DEMO_ENTRY_NOTE, DEMO_NOTICE, type DemoInfo, type DemoRole } from "@firstline/shared/demo";
import { isDemo } from "./config";

/**
 * Roles a visitor may enter as. The first is the default. This list is the whole choice: a
 * request names one of these words and nothing else about the account it gets
 * (lib/demo/session.ts maps each to one seeded account).
 */
export const DEMO_ROLES: readonly DemoRole[] = ["admin", "doctor"];

/** The `demo` field, or null when this server is not a demo. */
export async function demoInfo(): Promise<DemoInfo | null> {
  if (!(await isDemo())) return null;
  return { roles: [...DEMO_ROLES], notice: DEMO_NOTICE, entryNote: DEMO_ENTRY_NOTE };
}

/**
 * `{ demo }` on a demo and `{}` everywhere else, to spread into the public
 * profile: the field is absent, not null, on an organization's server, so
 * its answer is the same as before the demo existed.
 */
export async function demoProfileField(): Promise<{ demo?: DemoInfo }> {
  const demo = await demoInfo();
  return demo ? { demo } : {};
}
