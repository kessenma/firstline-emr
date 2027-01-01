// apps/web/lib/demo/setupMissions.test.ts
//
// The seeded surgical missions a telehealth demo visitor's lists leave out (setupMissions.ts):
// the list names every mission the seed writes, and off a demo nothing changes. The lists
// themselves, against a real database: lib/demo/spaces.db.test.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SURGICAL_SEED_MISSION_KEYS,
  missionIdsForSetup,
  rowsForSetup,
  setupMissionFilter,
  surgicalSeedMissionIds,
  withLeftOutMissions,
} from "./setupMissions";
import { seedId } from "./seed";

describe("the seeded surgical missions", () => {
  test("are every mission the seed writes (a new seeded mission must be named here, or said not to be surgical)", () => {
    const seed = readFileSync(join(import.meta.dir, "seed.ts"), "utf8");
    const keys = new Set([...seed.matchAll(/\b(?:id|seedId)\("missions",\s*"([^"]+)"\)/g)].map((m) => m[1]));
    expect([...keys].sort()).toEqual([...SURGICAL_SEED_MISSION_KEYS].sort());
    expect(surgicalSeedMissionIds()).toEqual(SURGICAL_SEED_MISSION_KEYS.map((k) => seedId("missions", k)));
  });

  test("the profile names them only for a telehealth visitor with a space", () => {
    const base = { roles: [], notice: "x" } as const;
    expect(withLeftOutMissions({ ...base, roles: [], setup: "telehealth" }, { demoSpace: "s" }).leftOutMissions).toEqual(
      surgicalSeedMissionIds(),
    );
    for (const [setup, space] of [
      ["surgical", "s"],
      [null, "s"],
      [undefined, "s"],
      ["telehealth", null],
      ["telehealth", undefined],
    ] as const) {
      const demo = { ...base, roles: [], ...(setup === undefined ? {} : { setup }) };
      expect(withLeftOutMissions(demo, { demoSpace: space })).toBe(demo);
    }
  });

  test("off a demo every list is as it was, with nothing read", async () => {
    const before = process.env.DEMO_MODE;
    delete process.env.DEMO_MODE;
    try {
      const ids = surgicalSeedMissionIds();
      expect(await setupMissionFilter({ demoSpace: "00000000-0000-4000-8000-000000000000" })).toBeUndefined();
      expect(await setupMissionFilter(null)).toBeUndefined();
      expect(await missionIdsForSetup(ids, { demoSpace: "00000000-0000-4000-8000-000000000000" })).toBe(ids);
      const rows = [{ missionId: ids[0] }];
      expect(await rowsForSetup(rows, { demoSpace: "00000000-0000-4000-8000-000000000000" })).toBe(rows);
    } finally {
      if (before === undefined) delete process.env.DEMO_MODE;
      else process.env.DEMO_MODE = before;
    }
  });
});
