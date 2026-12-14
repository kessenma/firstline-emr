import { describe, expect, test } from "bun:test";
import { applyRemoval, deletedResourceIds } from "./deletions";
import { DRAFT_NOTE_ID, FIXTURE_CTX, VISIT_ID, chartFixture } from "../export/__fixtures__/chart";
import { patientResources } from "../export/patientBundle";
import { bmiObservationId } from "../mappers/observation";
import { rxLineId } from "../ids";

const RX_ID = "bbbbbbbb-0000-4000-8000-000000000001";
const MISSION = "5e0d0e5e-0000-4000-8000-00000000000a";
const keys = (rs: Array<{ resourceType: string; resourceId: string }>) =>
  rs.map((r) => `${r.resourceType}/${r.resourceId}`).sort();
const served = patientResources(chartFixture, FIXTURE_CTX);

describe("deletedResourceIds (RD18)", () => {
  test("a deleted patient: every resource it was served with, derived ones included, no Location", () => {
    const out = deletedResourceIds(chartFixture, { patient: true }, MISSION);
    const expected = served
      .filter((r) => r.resourceType !== "Location")
      .map((r) => `${r.resourceType}/${r.id}`)
      .sort();
    expect(keys(out)).toEqual(expected);
    expect(out.length).toBe(39);
    expect(out.every((r) => r.patientId === chartFixture.patient.id && r.missionId === MISSION)).toBe(true);
    expect(keys(out)).toContain(`Observation/${bmiObservationId(VISIT_ID)}`);
    expect(keys(out)).toContain("CareTeam/" + served.find((r) => r.resourceType === "CareTeam")!.id);
    expect(keys(out).some((k) => k.endsWith(DRAFT_NOTE_ID))).toBe(false);
  });

  test("a deleted visit takes its readings and its BMI; its notes and prescriptions stay", () => {
    const readings = (chartFixture.observations ?? []).filter((o) => o.encounterId === VISIT_ID).map((o) => o.id);
    expect(readings.length).toBeGreaterThan(0);
    const out = deletedResourceIds(chartFixture, { encounterIds: [VISIT_ID] }, MISSION);
    expect(keys(out)).toEqual(
      [`Encounter/${VISIT_ID}`, `Observation/${bmiObservationId(VISIT_ID)}`, ...readings.map((id) => `Observation/${id}`)].sort(),
    );
    const after = applyRemoval(chartFixture, { encounterIds: [VISIT_ID] })!;
    expect(after.notes.find((n) => n.id === "77777777-0000-4000-8000-000000000001")?.encounterId).toBeNull();
  });

  test("one list item, one note, one prescription line: just that resource", () => {
    const item = chartFixture.listItems[0];
    expect(keys(deletedResourceIds(chartFixture, { listItemIds: [item.id] }, null))).toHaveLength(1);
    const note = "77777777-0000-4000-8000-000000000002";
    expect(keys(deletedResourceIds(chartFixture, { noteIds: [note] }, null))).toEqual([`DocumentReference/${note}`]);
    const line = rxLineId(RX_ID, 1);
    expect(keys(deletedResourceIds(chartFixture, { rxItemIds: [line] }, null))).toEqual([`MedicationRequest/${line}`]);
  });

  test("a reading that held up the BMI takes the BMI with it", () => {
    const height = (chartFixture.observations ?? []).find(
      (o) => o.encounterId === VISIT_ID && o.code === "8302-2",
    );
    expect(height).toBeDefined();
    expect(keys(deletedResourceIds(chartFixture, { observationIds: [height!.id] }, null))).toEqual(
      [`Observation/${height!.id}`, `Observation/${bmiObservationId(VISIT_ID)}`].sort(),
    );
  });

  test("a draft was never served: nothing; an empty removal: nothing", () => {
    expect(deletedResourceIds(chartFixture, { noteIds: [DRAFT_NOTE_ID] }, null)).toEqual([]);
    expect(deletedResourceIds(chartFixture, {}, null)).toEqual([]);
    expect(deletedResourceIds(chartFixture, { listItemIds: ["not-a-row"] }, null)).toEqual([]);
  });
});
