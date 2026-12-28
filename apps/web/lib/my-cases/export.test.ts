// The planned cases in a patient's export (contract: Backup, export, delete, demo): Full keeps
// the people, Anonymous leaves them out and keeps day, room, operation and status.
import { describe, expect, test } from "bun:test";
import { serializePlannedCases, type ExportPlannedCase } from "./export";

const row: ExportPlannedCase = {
  id: "c1",
  plannedOn: "2026-12-29",
  room: "OR 1",
  operation: "Total knee replacement",
  status: "planned",
  cancelledAt: null,
  cancelReason: null,
  people: [
    { name: "James Whitfield", role: "surgeon" },
    { name: "Salma Qasem", role: "anesthesia_provider" },
  ],
};

describe("serializePlannedCases", () => {
  test("full: as loaded, a copy", () => {
    const out = serializePlannedCases([row], "full");
    expect(out).toEqual([row]);
    expect(out[0].people).not.toBe(row.people);
  });

  test("anonymous: no people, the rest kept", () => {
    expect(serializePlannedCases([row], "anon")).toEqual([{ ...row, people: [] }]);
  });

  test("none: an empty list", () => {
    expect(serializePlannedCases(null, "full")).toEqual([]);
    expect(serializePlannedCases(undefined, "anon")).toEqual([]);
  });
});
