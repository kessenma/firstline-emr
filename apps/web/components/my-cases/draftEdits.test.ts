// apps/web/components/my-cases/draftEdits.test.ts
import { describe, expect, test } from "bun:test";
import { draftChangeCount, emptyDraft } from "@firstline/shared/my-cases";
import {
  acceptAsk,
  addNewCase,
  addPerson,
  cancelCase,
  closeGap,
  openCasesOf,
  placeCase,
  removePerson,
  revertCase,
  setFields,
  stampOf,
} from "./draftEdits";
import { ME, OTHER, aCase, nextId, person } from "./testing/fixtures";

const st = stampOf(OTHER, "Planner", new Date("2026-12-28T18:00:00.000Z"));

describe("draft edits", () => {
  test("a field set back to the published value leaves nothing to publish", () => {
    const c = aCase({ room: "Room 1" });
    const d1 = setFields(null, c, c.id, { room: "Room 2" }, st);
    expect(draftChangeCount(d1)).toBe(1);
    const d2 = setFields(d1, c, c.id, { room: "Room 1" }, st);
    expect(draftChangeCount(d2)).toBe(0);
    expect(d2.cases[c.id]).toBeUndefined();
  });

  test("the input draft is never changed", () => {
    const c = aCase();
    const d0 = emptyDraft("2026-12-28T17:00:00.000Z");
    setFields(d0, c, c.id, { room: "Room 9" }, st);
    expect(d0.cases).toEqual({});
  });

  test("new case, people, cancel", () => {
    const id = nextId();
    let d = addNewCase(null, id, { patientId: nextId(), operation: "ORIF wrist", plannedOn: "2026-12-29", room: "Room 1", listPosition: 2 }, st);
    expect(d.cases[id].new?.operation).toBe("ORIF wrist");
    expect(d.cases[id].fields).toEqual({ plannedOn: "2026-12-29", room: "Room 1", listPosition: 2 });
    const pid = nextId();
    d = addPerson(d, pid, { caseId: id, role: "surgeon", userId: ME, name: "Me" }, st);
    expect(d.assignments[pid].op).toBe("add");
    // Taking off someone added in the same draft drops the add.
    d = removePerson(d, pid, id, st);
    expect(d.assignments[pid]).toBeUndefined();
    // Cancelling a case made in the draft drops it and its people.
    d = addPerson(d, pid, { caseId: id, role: "surgeon", userId: ME, name: "Me" }, st);
    d = cancelCase(d, id, "Did not come", st);
    expect(d.cases[id]).toBeUndefined();
    expect(d.assignments[pid]).toBeUndefined();
  });

  test("cancel and remove on published rows; accept; revert one case", () => {
    const c = aCase();
    const a = person({ caseId: c.id, role: "assistant", userId: ME, state: "asked", publishedAt: null });
    let d = cancelCase(null, c.id, "Patient unwell", st);
    expect(d.cases[c.id].cancel?.reason).toBe("Patient unwell");
    d = acceptAsk(d, a.id, c.id, st);
    expect(d.assignments[a.id]).toMatchObject({ op: "accept", caseId: c.id });
    d = removePerson(d, a.id, c.id, st);
    expect(d.assignments[a.id].op).toBe("remove");
    d = revertCase(d, c.id, st.at);
    expect(draftChangeCount(d)).toBe(0);
  });
});

describe("placing cases", () => {
  const day = "2026-12-29";
  const a = aCase({ plannedOn: day, room: "Room 1", listPosition: 1 });
  const b = aCase({ plannedOn: day, room: "Room 1", listPosition: 2 });
  const c = aCase({ plannedOn: day, room: "Room 1", listPosition: 3 });
  const x = aCase({ plannedOn: "2026-12-30", room: "Room 2", listPosition: 1 });

  test("move up within a room renumbers only what changes", () => {
    expect(placeCase([a, b, c], c.id, day, "Room 1", 0)).toEqual([
      { caseId: c.id, fields: { listPosition: 1 } },
      { caseId: a.id, fields: { listPosition: 2 } },
      { caseId: b.id, fields: { listPosition: 3 } },
    ]);
  });

  test("move to another day and room", () => {
    expect(placeCase([a, b, c, x], x.id, day, "Room 1", 1)).toEqual([
      { caseId: x.id, fields: { listPosition: 2, plannedOn: day, room: "Room 1" } },
      { caseId: b.id, fields: { listPosition: 3 } },
      { caseId: c.id, fields: { listPosition: 4 } },
    ]);
  });

  test("did not come: later cases move up", () => {
    expect(closeGap([a, b, c], a.id)).toEqual([
      { caseId: b.id, fields: { listPosition: 1 } },
      { caseId: c.id, fields: { listPosition: 2 } },
    ]);
  });

  test("a person's open cases from a day on", () => {
    const mine = aCase({ plannedOn: day, assignments: [] });
    mine.assignments = [person({ caseId: mine.id, role: "surgeon", userId: ME })];
    const past = aCase({ plannedOn: "2026-12-27" });
    past.assignments = [person({ caseId: past.id, role: "surgeon", userId: ME })];
    const started = aCase({ plannedOn: day, status: "running" });
    started.assignments = [person({ caseId: started.id, role: "surgeon", userId: ME })];
    expect(openCasesOf([mine, past, started], { userId: ME }, "2026-12-28").map((k) => k.id)).toEqual([mine.id]);
  });
});
