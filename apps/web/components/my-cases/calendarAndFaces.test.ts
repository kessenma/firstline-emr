// apps/web/components/my-cases/calendarAndFaces.test.ts
// Month view (next.md §2), faces (§1) and what the Theatre list hands to Suggest a plan (§4).
import { describe, expect, test } from "bun:test";
import { suggestPlan, type AssignmentRow, type CaseListItem, type WaitingPatient } from "@firstline/shared/my-cases";
import { addMonths, inMission, monthGrid, monthWord, rangeFor } from "./caseListView";
import { caseSlots, faceSrc, peopleOn, roleForDrop, stackLabel } from "./Faces";
import { SUGGESTED_OPERATION, suggestInputFrom } from "./suggestInput";

const row = (over: Partial<AssignmentRow>): AssignmentRow => ({
  id: "a",
  caseId: "c",
  patientId: "p",
  missionId: null,
  userId: null,
  name: "Someone",
  localStaffId: null,
  role: "surgeon",
  state: "on",
  via: "planner",
  addedById: null,
  addedByName: null,
  publishedAt: "2026-12-27T10:00:00.000Z",
  removedAt: null,
  removedByName: null,
  createdAt: "2026-12-27T10:00:00.000Z",
  updatedAt: "2026-12-27T10:00:00.000Z",
  ...over,
});

describe("month grid", () => {
  test("whole weeks, Monday first, the 1st and the last day inside", () => {
    const g = monthGrid("2027-01-27");
    expect(g[0]).toBe("2026-12-28");
    expect(g[g.length - 1]).toBe("2027-01-31");
    expect(g.length % 7).toBe(0);
    const feb = monthGrid("2027-02-10");
    expect(feb[0]).toBe("2027-02-01");
    expect(feb.length).toBe(28);
  });

  test("rangeFor month asks for the grid's days (inside one request's 62)", () => {
    expect(rangeFor("month", "2027-01-27", "2026-12-28")).toEqual({ from: "2026-12-28", to: "2027-01-31" });
    for (const d of ["2027-03-31", "2027-08-01", "2026-02-15"]) {
      const r = rangeFor("month", d, d);
      expect(monthGrid(d).length).toBeLessThanOrEqual(42);
      expect(r.from <= `${d.slice(0, 7)}-01`).toBe(true);
    }
  });

  test("months step and clamp; words; mission dates", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-12-28", 1)).toBe("2027-01-28");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
    expect(monthWord("2027-01-27")).toBe("January 2027");
    expect(inMission("2027-01-26", { startDate: "2027-01-27", endDate: "2027-02-03" })).toBe(false);
    expect(inMission("2027-02-03", { startDate: "2027-01-27T00:00:00.000Z", endDate: "2027-02-03" })).toBe(true);
    expect(inMission("2027-05-01", null)).toBe(true);
  });
});

describe("faces", () => {
  const c = {
    assignments: [
      row({ id: "1", userId: "u1", name: "Omar Khalil", role: "surgeon", image: "/assets/demo/staff/omar.png" }),
      row({ id: "2", name: "Tariq Hamdan", localStaffId: "l1", role: "anesthesia_provider" }),
      row({ id: "3", userId: "u2", name: "Sara Nasser", role: "assistant", removedAt: "2026-12-28T08:00:00.000Z" }),
    ],
  };

  test("slots: surgeon, anesthesia, assistant; a removed row leaves its slot empty", () => {
    expect(caseSlots(c).map((s) => [s.label, s.people.map((p) => p.name)])).toEqual([
      ["Surgeon", ["Omar Khalil"]],
      ["Anesthesia", ["Tariq Hamdan"]],
      ["Assistant", []],
    ]);
    expect(stackLabel(c)).toBe("Surgeon: Omar Khalil · Anesthesia: Tariq Hamdan · Assistant: none");
    expect(stackLabel({ assignments: [] })).toBe("Surgeon: needed · Anesthesia: needed · Assistant: none");
  });

  test("people on cases: unique, surgeons first, the viewer left out", () => {
    const other = { assignments: [row({ id: "4", userId: "u1", name: "Omar Khalil", role: "assistant" }), row({ id: "5", userId: "u3", name: "Lina Mansour", role: "surgeon" })] };
    expect(peopleOn([c, other]).map((p) => p.name)).toEqual(["Lina Mansour", "Omar Khalil", "Tariq Hamdan"]);
    expect(peopleOn([c, other], { leaveOut: "u1" }).map((p) => p.name)).toEqual(["Lina Mansour", "Tariq Hamdan"]);
  });

  test("only loadable pictures are shown; a bare storage key falls back to initials", () => {
    expect(faceSrc("/assets/demo/staff/omar.png")).toBe("/assets/demo/staff/omar.png");
    expect(faceSrc("https://example.test/a.png")).toBe("https://example.test/a.png");
    expect(faceSrc("profile-photos/abc.jpg")).toBeUndefined();
    expect(faceSrc("//evil.test/a.png")).toBeUndefined();
    expect(faceSrc(null)).toBeUndefined();
  });

  test("a dropped face takes anesthesia, else the free surgeon place, else assistant", () => {
    expect(roleForDrop({ role: "Anesthesia" }, c)).toBe("anesthesia_provider");
    expect(roleForDrop({ role: "Surgeon" }, c)).toBe("assistant");
    expect(roleForDrop({ role: "Surgeon" }, { assignments: [] })).toBe("surgeon");
  });
});

describe("Suggest a plan from the Theatre list's data", () => {
  const waiting: WaitingPatient[] = [
    { id: "w1", firstName: "A", lastName: "B", initials: "A.B.", mrn: "1", specialties: ["Pediatric Orthopedics"], dob: "2020-01-01", weightKg: 15 },
    { id: "w2", firstName: "C", lastName: "D", initials: "C.D.", mrn: "2", specialties: ["Spine"], dob: "1990-01-01" },
  ];
  const planned = {
    id: "c1",
    patientId: "x",
    plannedOn: "2027-01-27",
    room: "Clinic room",
    listPosition: 1,
    plannedMinutes: 30,
    standby: false,
    cancelledAt: null,
    createdAt: "2026-12-27T10:00:00.000Z",
    assignments: [row({ userId: "u1", name: "Omar Khalil" })],
  } as unknown as CaseListItem;

  test("days from today, the mission's surgeons, no teams; past days and Anesthesia left out", () => {
    const input = suggestInputFrom({
      waiting,
      cases: [planned],
      missionDays: ["2027-01-26", "2027-01-27", "2027-01-28"],
      today: "2027-01-27",
      rooms: ["Clinic room"],
      firstMissionDay: "2027-01-26",
      missionSurgeons: [
        { userId: "u3", name: "Lina Mansour", specialties: ["Pediatric Orthopedics"] },
        { userId: "u9", name: "Rana Aziz", specialties: ["Anesthesia"] },
      ],
    });
    expect(input.days).toEqual(["2027-01-27", "2027-01-28"]);
    expect(input.missionSurgeons?.map((s) => s.name)).toEqual(["Lina Mansour"]);
    expect(input.existing[0]!.people).toEqual([{ userId: "u1", name: "Omar Khalil", role: "surgeon" }]);
    const out = suggestPlan(input);
    expect(out.placements.map((p) => [p.patientId, p.day, p.listPosition, p.operation])).toEqual([["w1", "2027-01-27", 2, SUGGESTED_OPERATION]]);
    expect(out.misses).toEqual([{ patientId: "w2", reason: "No Spine surgeon on this mission" }]);
  });
});
