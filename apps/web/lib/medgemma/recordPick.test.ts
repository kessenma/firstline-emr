// MedGemma's record of suggestions learns what triage picked from both routes that write a
// patient's specialties: PATCH /api/patient/[id]/triage (the web's Specialty cell) and
// PATCH /api/patient/[id] (the phone's Use and specialty picker). Before, only the first did, so
// a phone Use left the suggestion's outcome empty.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { recordPickAfterSave } from "./triageSpecialty";

const WEB = join(import.meta.dir, "..", "..");
const read = (path: string) => readFileSync(join(WEB, path), "utf8");

describe("recording a pick after a specialty save", () => {
  test("the first name written is the pick; nothing written, nothing recorded", async () => {
    const calls: unknown[][] = [];
    const record = async (...args: [string, string, string]) => {
      calls.push(args);
      return "taken" as const;
    };
    expect(await recordPickAfterSave("p1", ["Cardiology", "Internal medicine"], "u1", record)).toBe("taken");
    expect(calls).toEqual([["p1", "Cardiology", "u1"]]);
    expect(await recordPickAfterSave("p1", [], "u1", record)).toBeNull();
    expect(await recordPickAfterSave("p1", null, "u1", record)).toBeNull();
    expect(calls).toHaveLength(1);
  });

  test("a failure to record never fails the save", async () => {
    const quiet = console.error;
    console.error = () => {};
    try {
      const out = await recordPickAfterSave("p1", ["Cardiology"], "u1", async () => {
        throw new Error("no database");
      });
      expect(out).toBeNull();
    } finally {
      console.error = quiet;
    }
  });

  test("both routes that write specialties record the pick, after the list was checked and written", () => {
    for (const route of ["app/api/patient/[id]/triage/route.ts", "app/api/patient/[id]/route.ts"]) {
      const src = read(route);
      expect(`${route}: ${/if \(held\?\.ok\) await recordPickAfterSave\(/.test(src)}`).toBe(`${route}: true`);
      // After the write: the call comes after writePatientSpecialties.
      expect(src.indexOf("recordPickAfterSave(")).toBeGreaterThan(src.indexOf("writePatientSpecialties(tx"));
    }
  });
});
