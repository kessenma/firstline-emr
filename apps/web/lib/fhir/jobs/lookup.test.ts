import { describe, expect, test } from "bun:test";
import { LOOKUP_LIMITS, lookup, parsePatientRef, resolvePatientRef, type LookupStore } from "./lookup";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const M1 = "33333333-3333-4333-8333-333333333333";
const M2 = "44444444-4444-4444-8444-444444444444";

function store(): LookupStore & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async patientIdsByIds(ids) {
      calls.push(`ids:${ids.join(",")}`);
      return ids.filter((i) => i === P1);
    },
    async patientIdsByMrns(mrns) {
      calls.push(`mrns:${mrns.join(",")}`);
      return mrns.filter((m) => m === 68).map(() => ({ id: P2, mrn: 68 }));
    },
    async missionsByIds(ids) {
      return ids.filter((i) => i === M1).map((id) => ({ id, name: "Clinic A" }));
    },
    async missionsByNames(names) {
      const all = [
        { id: M1, name: "Clinic A" },
        { id: M2, name: "Twin" },
        { id: P1, name: "Twin" },
      ];
      return all.filter((m) => names.includes(m.name));
    },
  };
}

describe("parsePatientRef", () => {
  test("ids, padded and plain record numbers", () => {
    expect(parsePatientRef(P1.toUpperCase())).toEqual({ kind: "id", id: P1 });
    expect(parsePatientRef("000068")).toEqual({ kind: "mrn", mrn: 68 });
    expect(parsePatientRef(" 68 ")).toEqual({ kind: "mrn", mrn: 68 });
  });
  test("anything else is refused", () => {
    for (const bad of ["", "0", "000000", "-1", "6.8", "1234567890", "Olena", "68; select"]) {
      expect(parsePatientRef(bad)).toBeNull();
    }
  });
});

describe("lookup", () => {
  test("patients by id and record number, unknown ones as null, in the order asked", async () => {
    const s = store();
    const answer = await lookup({ patients: ["000068", P1, P2, "7"], missions: [] }, s);
    expect(answer.patients).toEqual([
      { ref: "000068", id: P2 },
      { ref: P1, id: P1 },
      { ref: P2, id: null },
      { ref: "7", id: null },
    ]);
    expect(s.calls).toEqual([`ids:${P1},${P2}`, "mrns:68,7"]);
  });
  test("missions by exact name or id; a shared name lists every match", async () => {
    const answer = await lookup({ patients: [], missions: ["Clinic A", "clinic a", "Twin", M1, M2] }, store());
    expect(answer.missions).toEqual([
      { name: "Clinic A", matches: [{ id: M1, name: "Clinic A" }] },
      { name: "clinic a", matches: [] },
      { name: "Twin", matches: [{ id: M2, name: "Twin" }, { id: P1, name: "Twin" }] },
      { name: M1, matches: [{ id: M1, name: "Clinic A" }] },
      { name: M2, matches: [] },
    ]);
  });
  test("bad refs and too many values are 400", async () => {
    await expect(lookup({ patients: ["Olena"], missions: [] }, store())).rejects.toMatchObject({ status: 400 });
    const many = Array.from({ length: LOOKUP_LIMITS.patients + 1 }, (_, i) => String(i + 1));
    await expect(lookup({ patients: many, missions: [] }, store())).rejects.toMatchObject({ status: 400 });
  });
  test("resolvePatientRef", async () => {
    expect(await resolvePatientRef("68", store())).toBe(P2);
    expect(await resolvePatientRef(P2, store())).toBeNull();
    await expect(resolvePatientRef("x", store())).rejects.toMatchObject({ status: 400 });
  });
});
