// apps/web/lib/demo/setupMissions.ts
//
// A telehealth visitor's mission lists (Gxza Health demo, org-modules D14;
// docs/features/demo-per-visitor.md, "Surgical missions or telehealth"). The seed's two missions
// are surgical (Amman Orthopedic Mission and its post-op follow-up clinic in Irbid), so a visitor
// who answered "Telehealth" read "Amman Orthopedic Mission" in Profile under My Programs. The
// same answer that leaves the seeded patients out of that visitor's lists (./setupPatients.ts;
// the rule is @firstline/shared/demo, setupPatients.ts and setupMissions.ts) leaves these
// missions out too. Missions have no space: every visitor shares the seeded rows, and nothing is
// changed or removed, so switching back to surgical lists them again. A mission opened by its id
// still opens; only the lists leave them out.
//
// Used by GET /api/missions (Profile, the dashboard filters, everything on the web that lists
// missions), GET /api/admin/GET/missions (the admin's list), GET /api/missions/request-join (the
// visitor's own requests) and GET /api/user/[id] (the profile's mission ids). The phone's lists
// come from sync: the profile a visitor's phone reads carries the same ids as
// `demo.leftOutMissions` (withLeftOutMissions, from lib/org/index.ts), and the phone leaves them
// out. Off a demo, for anyone without a space, a surgical visitor or no answer, every list is as
// before and nothing extra is read.

import { notInArray, type SQL } from "drizzle-orm";
import { missions } from "@/db/schema/missions";
import { setupLeavesOutSeedCopies, type DemoInfo, type DemoSetup } from "@firstline/shared/demo";
import { seedId } from "./seedId";
import { setupOfScope, type SetupScope } from "./visitorSetup";

/** The keys of the missions the seed writes (lib/demo/seed.ts); both are surgical. */
export const SURGICAL_SEED_MISSION_KEYS = ["amman", "irbid"] as const;

/** The ids of the seeded surgical missions (the same on every demo and after every reset). */
export function surgicalSeedMissionIds(): string[] {
  return SURGICAL_SEED_MISSION_KEYS.map((key) => seedId("missions", key));
}

/** The answer that leaves the seeded missions out for a viewer, or null. Never throws. */
async function leavingOut(viewer: SetupScope | null | undefined): Promise<DemoSetup | null> {
  if (!viewer?.demoSpace) return null;
  const setup = await setupOfScope(viewer).catch(() => null);
  return setupLeavesOutSeedCopies(setup) ? setup : null;
}

/**
 * The extra condition on `missions` for a viewer's lists: none (undefined) for everyone but a
 * telehealth visitor, for whom it is "not one of the seeded surgical missions".
 */
export async function setupMissionFilter(viewer: SetupScope | null | undefined): Promise<SQL | undefined> {
  return (await leavingOut(viewer)) ? notInArray(missions.id, surgicalSeedMissionIds()) : undefined;
}

/** A list of mission ids (a profile's `missions`) as the viewer's lists show it. */
export async function missionIdsForSetup(ids: string[], viewer: SetupScope | null | undefined): Promise<string[]> {
  if (ids.length === 0 || !(await leavingOut(viewer))) return ids;
  const out = new Set(surgicalSeedMissionIds());
  return ids.filter((id) => !out.has(id));
}

/** Rows with a mission id (requests, members) as the viewer's lists show them. */
export async function rowsForSetup<T extends { missionId: string | null }>(
  rows: T[],
  viewer: SetupScope | null | undefined,
): Promise<T[]> {
  if (rows.length === 0 || !(await leavingOut(viewer))) return rows;
  const out = new Set(surgicalSeedMissionIds());
  return rows.filter((row) => !row.missionId || !out.has(row.missionId));
}

/**
 * `demo` with `leftOutMissions` for the phone (the profile a visitor's own session reads), while
 * the visitor's answer (`demo.setup`) leaves the seed out. Unchanged for anyone without a space,
 * a surgical visitor and no answer.
 */
export function withLeftOutMissions(demo: DemoInfo, viewer: SetupScope | null | undefined): DemoInfo {
  if (!viewer?.demoSpace || !setupLeavesOutSeedCopies(demo.setup)) return demo;
  return { ...demo, leftOutMissions: surgicalSeedMissionIds() };
}
