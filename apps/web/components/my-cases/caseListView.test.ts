// apps/web/components/my-cases/caseListView.test.ts
import { describe, expect, test } from "bun:test";
import { emptyDraft, type DraftData } from "@firstline/shared/my-cases";
import {
  NO_FILTERS,
  NO_ROOM,
  caseToStart,
  daysToPublish,
  emptyMyCasesText,
  filterCases,
  filterOptions,
  groupByDay,
  groupDay,
  movedLine,
  myRemoval,
  myRoles,
  orderRooms,
  overlayDrafts,
  plannedTimes,
  publishLabel,
  rangeFor,
  rememberPlaces,
  rowStatus,
  takenOffLine,
  unpublishedCount,
  unpublishedLine,
  anesthesiaQueueTitle,
  casesWithGap,
  dayWord,
} from "./caseListView";
import { ME, OTHER, aCase, nextId, person } from "./testing/fixtures";

const stamp = (at = "2026-12-28T18:00:00.000Z") => ({ by: OTHER, byName: "Planner", at });

describe("grouping and order", () => {
  test("rooms follow the mission's order, others by name, No room last", () => {
    expect(orderRooms(["Room 3", NO_ROOM, "Annex", "Room 1"], ["Room 1", "Room 2", "Room 3"])).toEqual([
      "Room 1",
      "Room 3",
      "Annex",
      NO_ROOM,
    ]);
  });

  test("a day groups by room in list order, standby and cancelled apart, done folded", () => {
    const a = aCase({ room: "Room 2", listPosition: 2 });
    const b = aCase({ room: "Room 2", listPosition: 1 });
    const c = aCase({ room: null, listPosition: null });
    const s = aCase({ standby: true });
    const x = aCase({ cancelledAt: "2026-12-28T09:00:00.000Z" });
    const d = aCase({ status: "signed" });
    const g = groupDay([a, b, c, s, x, d], { missionRooms: ["Room 1", "Room 2"], foldDone: true });
    expect(g.rooms.map((r) => r.room)).toEqual(["Room 2", NO_ROOM]);
    expect(g.rooms[0].cases.map((k) => k.id)).toEqual([b.id, a.id]);
    expect(g.standby.map((k) => k.id)).toEqual([s.id]);
    expect(g.cancelled.map((k) => k.id)).toEqual([x.id]);
    expect(g.done.map((k) => k.id)).toEqual([d.id]);
  });

  test("same place: the earlier made case comes first", () => {
    const late = aCase({ listPosition: null, createdAt: "2026-12-28T10:00:00.000Z" });
    const early = aCase({ listPosition: null, createdAt: "2026-12-27T10:00:00.000Z" });
    expect(groupDay([late, early]).rooms[0].cases.map((k) => k.id)).toEqual([early.id, late.id]);
  });

  test("days in order, cases without a day last", () => {
    const g = groupByDay([aCase({ plannedOn: "2026-12-30" }), aCase({ plannedOn: null }), aCase({ plannedOn: "2026-12-29" })]);
    expect(g.map((d) => d.day)).toEqual(["2026-12-29", "2026-12-30", ""]);
  });

  test("planned times add each case's minutes per room", () => {
    const a = aCase({ plannedMinutes: 90 });
    const b = aCase({ plannedMinutes: 30 });
    const times = plannedTimes([{ room: "Room 1", cases: [a, b] }], "08:00");
    expect(times.get(a.id)).toBe("08:00");
    expect(times.get(b.id)).toBe("09:30");
  });
});

describe("status", () => {
  test("order of precedence", () => {
    const id = nextId();
    expect(rowStatus(aCase({ cancelledAt: "x" }))).toBe("cancelled");
    expect(rowStatus(aCase({ status: "running" }))).toBe("running");
    expect(rowStatus(aCase({ id, assignments: [person({ caseId: id, role: "surgeon", userId: ME, state: "asked", publishedAt: null })] }), ME)).toBe(
      "asked",
    );
    expect(rowStatus(aCase({ confirmedAt: null }))).toBe("to_confirm");
    expect(rowStatus(aCase({ gaps: ["anesthesia"] }))).toBe("planned");
    expect(rowStatus(aCase({ gaps: ["assistant"] }))).toBe("ready");
  });

  test("my roles count live rows only", () => {
    const id = nextId();
    const c = aCase({
      id,
      assignments: [
        person({ caseId: id, role: "surgeon", userId: ME }),
        person({ caseId: id, role: "nurse", userId: ME, removedAt: "2026-12-28T08:00:00.000Z" }),
      ],
    });
    expect(myRoles(c, ME)).toEqual(["surgeon"]);
  });

  test("taken off by someone else, or by yourself", () => {
    const id = nextId();
    const c = aCase({
      id,
      assignments: [person({ caseId: id, role: "surgeon", userId: ME, removedAt: "2026-12-28T08:00:00.000Z", removedByName: "Amira" })],
    });
    const r = myRemoval(c, ME)!;
    expect(takenOffLine(r, "Omar")).toBe("Taken off by Amira");
    expect(takenOffLine(r, "Amira")).toBe("You took yourself off");
    // Back on the case: no line.
    const again = aCase({ id, assignments: [...c.assignments, person({ caseId: id, role: "surgeon", userId: ME })] });
    expect(myRemoval(again, ME)).toBeNull();
  });
});

describe("filters", () => {
  const id1 = nextId();
  const id2 = nextId();
  const one = aCase({
    id: id1,
    room: "Room 1",
    patient: { ...aCase().patient, specialties: ["Hand"] } as never,
    assignments: [person({ caseId: id1, role: "surgeon", userId: ME, name: "Me" })],
    gaps: ["anesthesia"],
  });
  const two = aCase({
    id: id2,
    room: "Room 2",
    assignments: [person({ caseId: id2, role: "surgeon", userId: OTHER, name: "Other" })],
    gaps: [],
  });

  test("room, role, status, specialty, surgeon", () => {
    expect(filterCases([one, two], { ...NO_FILTERS, room: "Room 2" }).map((c) => c.id)).toEqual([id2]);
    expect(filterCases([one, two], { ...NO_FILTERS, role: "surgeon" }, ME).map((c) => c.id)).toEqual([id1]);
    expect(filterCases([one, two], { ...NO_FILTERS, status: "ready" }, ME).map((c) => c.id)).toEqual([id2]);
    expect(filterCases([one, two], { ...NO_FILTERS, specialty: "hand" }).map((c) => c.id)).toEqual([id1]);
    expect(filterCases([one, two], { ...NO_FILTERS, surgeon: OTHER }).map((c) => c.id)).toEqual([id2]);
  });

  test("options come from the cases in view", () => {
    const o = filterOptions([one, two], ["Room 2", "Room 1"]);
    expect(o.rooms).toEqual(["Room 2", "Room 1"]);
    expect(o.specialties).toEqual(["Hand"]);
    expect(o.surgeons.map((s) => s.label)).toEqual(["Me", "Other"]);
  });

  test("queues leave out cancelled and started cases", () => {
    const started = aCase({ status: "running", gaps: ["anesthesia"] });
    expect(casesWithGap([one, two, started], "anesthesia").map((c) => c.id)).toEqual([id1]);
    expect(anesthesiaQueueTitle("local_staff")).toContain("local staff");
  });
});

describe("views and words", () => {
  test("ranges", () => {
    expect(rangeFor("day", "2026-12-29", "2026-12-28")).toEqual({ from: "2026-12-29", to: "2026-12-29" });
    expect(rangeFor("week", "2026-12-29", "2026-12-28")).toEqual({ from: "2026-12-29", to: "2027-01-04" });
    expect(rangeFor("mission", "2026-12-29", "2026-12-28", { startDate: "2027-01-10T00:00:00.000Z", endDate: "2027-01-20" })).toEqual({
      from: "2027-01-10",
      to: "2027-01-20",
    });
    // Never more than 62 days.
    expect(rangeFor("mission", "x", "2026-12-28", { startDate: "2027-01-01", endDate: "2027-06-01" }).to).toBe("2027-03-03");
  });

  test("day words", () => {
    expect(dayWord("2026-12-28", "2026-12-28")).toBe("Today");
    expect(dayWord("2026-12-29", "2026-12-28")).toBe("Tomorrow");
    expect(dayWord("2026-12-31", "2026-12-28")).toBe("Thu 31 Dec");
  });

  test("empty state per style", () => {
    expect(emptyMyCasesText("pick_own")).toContain("Put me on");
    expect(emptyMyCasesText("picks_need_ok")).toContain("Asked for");
    expect(emptyMyCasesText("planner_assigns")).toContain("planners put people on cases");
  });
});

describe("drafts over the list and the Publish bar", () => {
  test("a moved case, a new case and a person added show as after Publish", () => {
    const live = aCase({ room: "Room 1", listPosition: 1, plannedOn: "2026-12-29" });
    const newId = nextId();
    const addId = nextId();
    const draft: DraftData = {
      ...emptyDraft("2026-12-28T17:00:00.000Z"),
      cases: {
        [live.id]: { fields: { room: "Room 2" }, stamps: { room: stamp() } },
        [newId]: {
          new: { patientId: live.patientId, operation: "Carpal tunnel release", stamp: stamp() },
          fields: { room: "Room 1", listPosition: 1 },
          stamps: { room: stamp(), listPosition: stamp() },
        },
      },
      assignments: { [addId]: { op: "add", caseId: live.id, userId: ME, name: "Me", role: "surgeon", stamp: stamp() } },
    };
    const out = overlayDrafts([live], [{ day: "2026-12-29", data: draft }], { now: "2026-12-28T18:05:00.000Z" });
    const moved = out.cases.find((c) => c.id === live.id)!;
    expect(moved.room).toBe("Room 2");
    expect(myRoles(moved, ME)).toEqual(["surgeon"]);
    expect(moved.gaps).toEqual(["anesthesia"]);
    const made = out.cases.find((c) => c.id === newId)!;
    expect(made.plannedOn).toBe("2026-12-29");
    expect(made.patient.initials).toBe("T.P.");
    expect([...out.changed].sort()).toEqual([live.id, newId].sort());
  });

  test("count, days and words", () => {
    const d1: DraftData = {
      ...emptyDraft("2026-12-28T17:00:00.000Z"),
      cases: { [nextId()]: { fields: { room: "Room 2", listPosition: 2 }, stamps: { room: stamp(), listPosition: stamp() } } },
    };
    const d2 = emptyDraft("2026-12-28T17:00:00.000Z");
    const drafts = [
      { day: "2026-12-29", data: d1 },
      { day: "2026-12-30", data: d2 },
    ];
    expect(unpublishedCount(drafts)).toBe(2);
    expect(unpublishedLine(1)).toBe("1 unpublished change");
    expect(daysToPublish(drafts)).toEqual(["2026-12-29"]);
    expect(publishLabel("on_ground", ["2026-12-29"], "2026-12-28")).toBe("Publish tomorrow's list");
    expect(publishLabel("on_ground", ["2026-12-28"], "2026-12-28")).toBe("Publish today's list");
    expect(publishLabel("on_ground", ["2026-12-29", "2026-12-30"], "2026-12-28")).toBe("Publish 2 days");
    expect(publishLabel("before_arrival", ["2026-12-29"], "2026-12-28")).toBe("Publish the mission's list");
  });

  test("a new case counts once, as publish counts it", () => {
    const d: DraftData = {
      ...emptyDraft("2026-12-28T17:00:00.000Z"),
      cases: {
        [nextId()]: {
          new: { patientId: "p-1", operation: "Lumbar decompression", stamp: stamp() },
          fields: { plannedOn: "2026-12-29", room: "Room 2", plannedMinutes: 120 },
          stamps: { plannedOn: stamp(), room: stamp(), plannedMinutes: stamp() },
        },
      },
    };
    expect(unpublishedCount([{ data: d }])).toBe(1);
  });
});

describe("moved lines", () => {
  test("room and day changes since first seen", () => {
    const c = aCase({ room: "Room 1", plannedOn: "2026-12-29" });
    const seen = rememberPlaces({}, [c]);
    expect(movedLine(seen[c.id], c)).toBeNull();
    expect(movedLine(seen[c.id], { ...c, room: "Room 2" })).toBe("Moved to Room 2");
    expect(movedLine(seen[c.id], { ...c, plannedOn: "2026-12-30" })).toBe("Moved to Wed 30 Dec");
    // The first sighting stays what a move is measured from.
    const later = rememberPlaces(seen, [{ ...c, room: "Room 2" }]);
    expect(later[c.id].room).toBe("Room 1");
  });
});

describe("the case the dashboard starts", () => {
  test("today's planned case first, then the nearest day, earlier first", () => {
    const pid = nextId();
    const yesterday = aCase({ patientId: pid, plannedOn: "2026-12-27" });
    const tomorrow = aCase({ patientId: pid, plannedOn: "2026-12-29" });
    const today = aCase({ patientId: pid, plannedOn: "2026-12-28" });
    const cancelled = aCase({ patientId: pid, plannedOn: "2026-12-28", cancelledAt: "2026-12-27T09:00:00.000Z" });
    const running = aCase({ patientId: pid, plannedOn: "2026-12-28", status: "running" });
    const someoneElse = aCase({ plannedOn: "2026-12-28" });
    expect(caseToStart([cancelled, running, someoneElse, tomorrow, yesterday, today], pid, "2026-12-28")?.id).toBe(today.id);
    expect(caseToStart([tomorrow, yesterday], pid, "2026-12-28")?.id).toBe(yesterday.id);
    expect(caseToStart([cancelled, running, someoneElse], pid, "2026-12-28")).toBeNull();
  });
});
