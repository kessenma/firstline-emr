import { describe, expect, test } from "bun:test";
import { chartFixture } from "../export/__fixtures__/chart";
import { patientResources } from "../export/patientBundle";
import { patientFieldId, PATIENT_FIELD } from "../ids";
import { bmiObservationId } from "../mappers/observation";
import { DerivedIndex, DERIVED_INDEX_REFRESH_MS, derivedEntries } from "./derivedIndex";
import { missionToGroup } from "./group";

const P = "11111111-1111-4111-8111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";
const M = "33333333-3333-4333-8333-333333333333";

describe("derived ids (RD8)", () => {
  test("every id the chart download derives is in the index entries of its rows", () => {
    const data = chartFixture;
    const resources = patientResources(data, { serverUrl: "https://emr.example.org", now: () => new Date(0) });
    const entries = new Map(
      derivedEntries({
        patients: [data.patient.id],
        visits: (data.encounters ?? []).map((e) => ({ id: e.id, patient_id: data.patient.id })),
        medOrders: data.medOrders.map((o) => ({ id: o.id, patient_id: data.patient.id, n: (o.medications ?? []).length })),
        rxOrders: data.prescriptions.map((r) => ({
          id: r.id,
          patient_id: data.patient.id,
          n: Array.isArray(r.prescriptions) ? r.prescriptions.length : 0,
        })),
      }),
    );
    // Ids that aren't a row's own id must be found in the index.
    const rowIds = new Set<string>([
      data.patient.id,
      ...data.listItems.map((i) => i.id),
      ...data.notes.map((n) => n.id),
      ...(data.encounters ?? []).map((e) => e.id),
      ...(data.observations ?? []).map((o) => o.id),
      ...data.prescriptions.flatMap((r) => (r.items ?? []).map((i) => i.id)),
      ...(data.locations ?? []).map((l) => l.id),
      ...data.medOrders.flatMap((o) => (o.medications ?? []).map((l) => String(l.id ?? l._id ?? "").toLowerCase())),
    ]);
    const derived = resources.filter((r) => r.id && !rowIds.has(r.id));
    expect(derived.length).toBeGreaterThan(0);
    for (const r of derived) expect([r.resourceType, r.id, entries.get(r.id!)]).toEqual([r.resourceType, r.id, data.patient.id]);
  });

  test("patient fields, BMI and lines map to their patient", () => {
    const entries = new Map(derivedEntries({ patients: [P], visits: [{ id: V, patient_id: P }], medOrders: [], rxOrders: [] }));
    expect(entries.get(patientFieldId(P, PATIENT_FIELD.primaryDiagnosis))).toBe(P);
    expect(entries.get(patientFieldId(P, PATIENT_FIELD.smoking))).toBe(P);
    expect(entries.get(patientFieldId(P, "care-team"))).toBe(P);
    expect(entries.get(bmiObservationId(V))).toBe(P);
  });

  test("lookup: built on first use; a miss refreshes at most once per interval", async () => {
    let calls = 0;
    let reads = 0;
    let patients: string[] = [];
    // readOwners runs four queries per refresh, patients first.
    const fakeDb = {
      execute: async () => {
        if (calls++ % 4 === 0) {
          reads++;
          return { rows: patients.map((id) => ({ id })) };
        }
        return { rows: [] };
      },
    };
    const index = new DerivedIndex(fakeDb as never);
    const t0 = new Date("2026-12-14T10:00:00Z");
    expect(await index.lookup(patientFieldId(P, "smoking"), t0)).toBeNull();
    expect(reads).toBe(1);
    patients = [P];
    // Within the interval: no new read.
    expect(await index.lookup(patientFieldId(P, "smoking"), new Date(t0.getTime() + 1000))).toBeNull();
    expect(reads).toBe(1);
    // After it: extended.
    const later = new Date(t0.getTime() + DERIVED_INDEX_REFRESH_MS + 1);
    expect(await index.lookup(patientFieldId(P, "smoking").toUpperCase(), later)).toBe(P);
    expect(reads).toBe(2);
    // A hit never reads.
    expect(await index.lookup(patientFieldId(P, "drinking"), later)).toBe(P);
    expect(reads).toBe(2);
  });
});

describe("a mission as a Group (RD21)", () => {
  test("person, actual, name, quantity; no members", () => {
    const g = missionToGroup({ id: M, name: "Zz made-up mission", updatedAt: new Date("2026-12-01T10:00:00Z") }, 12, {
      serverUrl: "https://emr.example.org",
      now: () => new Date(0),
    });
    expect(g).toEqual({
      resourceType: "Group",
      id: M,
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-01T10:00:00.000Z" },
      type: "person",
      actual: true,
      name: "Zz made-up mission",
      quantity: 12,
    });
    expect("member" in g).toBe(false);
  });
});
