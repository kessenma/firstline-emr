// Room teams in the draft and what cases take from them; the input Suggest a plan gets.
import { describe, expect, test } from "bun:test";
import { emptyDraft, type CaseListItem, type DayRoomTeam, type WaitingPatient } from "@firstline/shared/my-cases";
import { setTeamSlot, teamFillOf, teamOf, teamsByDay, teamDrafted } from "./teamEdits";
import { addNewCase, revertCase, setFields } from "./draftEdits";
import { movedInto, withMovedIn } from "./movedIn";
import { GAP_LINE_MAX, gapOrder, shortDay } from "./DayQueues";
import { draftReasonsOf, learnedMinutes, suggestExisting, suggestPatients, suggestTeams, SUGGESTED_OPERATION } from "./suggestInput";

const D = "2027-01-25";
const T = "2027-01-26";
const stamp = { by: "u-plan", byName: "Pat Planner", at: "2027-01-24T10:00:00.000Z" };
const OMAR = "00000000-0000-4000-8000-000000000001";
const RANA = "00000000-0000-4000-8000-000000000002";

const published: DayRoomTeam[] = [
  { missionId: "m", day: D, room: "OR 1", surgeon: { userId: OMAR, localStaffId: null, name: "Omar Test" }, anesthesia: null, assistant: null, publishedAt: stamp.at, publishedByName: "Pat" },
];

const caseOn = (extra: Partial<CaseListItem> = {}): CaseListItem =>
  ({
    id: "c1",
    patientId: "p1",
    missionId: "m",
    operation: "Hip",
    hospital: null,
    status: "planned",
    plannedOn: D,
    room: "OR 1",
    listPosition: 1,
    plannedMinutes: 90,
    standby: false,
    confirmedAt: null,
    confirmedByName: null,
    cancelledAt: null,
    cancelledByName: null,
    cancelReason: null,
    createdAt: stamp.at,
    updatedAt: stamp.at,
    patient: { id: "p1", firstName: "A", lastName: "B", initials: "A.B.", mrn: "1", status: null },
    assignments: [],
    openCalls: [],
    gaps: ["surgeon", "anesthesia"],
    toConfirm: false,
    ...extra,
  }) as CaseListItem;

describe("room teams in the draft", () => {
  test("a drafted role is laid over the published team; a cleared one goes", () => {
    let d = setTeamSlot(emptyDraft(stamp.at), "OR 1", "anesthesia", { userId: RANA, name: "Rana Test" }, stamp);
    d = setTeamSlot(d, "OR 1", "surgeon", null, stamp);
    const byDay = teamsByDay(published, [{ day: D, data: d }], [D, T]);
    const team = teamOf(byDay.get(D), "OR 1");
    expect(team.surgeon).toBeUndefined();
    expect(team.anesthesia?.name).toBe("Rana Test");
    expect(byDay.get(T)).toEqual([]);
    expect(teamDrafted([{ day: D, data: d }], D, "OR 1")).toBe(true);
    expect(teamDrafted([{ day: D, data: d }], D, "OR 2")).toBe(false);
  });

  test("other draft edits keep the day's team changes (they once dropped them)", () => {
    let d = setTeamSlot(emptyDraft(stamp.at), "OR 1", "surgeon", { userId: OMAR, name: "Omar Test" }, stamp);
    d = addNewCase(d, "n1", { patientId: "p1", operation: "Hip", plannedOn: D }, stamp);
    d = setFields(d, null, "n1", { room: "OR 1" }, stamp);
    d = revertCase(d, "n1", d.baseAt);
    expect(d.roomTeams?.["OR 1"]?.slots.surgeon?.name).toBe("Omar Test");
  });

  test("a planned case takes the team for its empty roles; started, cancelled or roomless ones don't", () => {
    const byDay = teamsByDay(published, [], [D]);
    expect(teamFillOf(caseOn(), byDay).map((a) => [a.role, a.name])).toEqual([["surgeon", "Omar Test"]]);
    expect(teamFillOf(caseOn({ status: "running" }), byDay)).toEqual([]);
    expect(teamFillOf(caseOn({ cancelledAt: stamp.at }), byDay)).toEqual([]);
    expect(teamFillOf(caseOn({ room: null }), byDay)).toEqual([]);
    const withSurgeon = caseOn({
      assignments: [{ id: "a", caseId: "c1", patientId: "p1", missionId: "m", userId: RANA, name: "Rana Test", localStaffId: null, role: "surgeon", state: "on", via: "planner", addedById: null, addedByName: null, publishedAt: stamp.at, removedAt: null, removedByName: null, createdAt: stamp.at, updatedAt: stamp.at }],
    });
    expect(teamFillOf(withSurgeon, byDay)).toEqual([]);
  });
});

describe("suggest input", () => {
  const waiting: WaitingPatient = {
    id: "p9",
    firstName: "Ana",
    lastName: "Test",
    initials: "A.T.",
    mrn: "9",
    specialties: ["Plastics"],
    plannedOperation: "Cleft lip repair",
    plannedMinutes: 75,
    priority: "Urgent",
    dob: "2020-03-01",
    weightKg: 14,
  };
  const durations = { operation: [{ operationKey: "cleft lip repair", surgeonId: null, minutes: 95, count: 4 }] };

  test("waiting patients carry the clearing plan and the usual minutes of its operation", () => {
    expect(learnedMinutes(" Cleft  LIP repair ", durations)).toBe(95);
    expect(learnedMinutes("Hip", durations)).toBeNull();
    expect(suggestPatients([waiting], durations)).toEqual([
      { id: "p9", dob: "2020-03-01", weightKg: 14, specialties: ["Plastics"], priority: "Urgent", plannedMinutes: null, clearingOperation: "Cleft lip repair", clearingMinutes: 75, learnedMinutes: 95, operation: SUGGESTED_OPERATION },
    ]);
  });

  test("existing cases count their planned minutes, else the expected ones", () => {
    const [e] = suggestExisting([caseOn({ plannedMinutes: null, expected: { minutes: 110, source: "operation", basedOn: 3 } })]);
    expect(e!.minutes).toBe(110);
  });

  test("teams keyed by day and room, with each account's specialties", () => {
    const byDay = teamsByDay(published, [], [D]);
    expect(suggestTeams(byDay, (id) => (id === OMAR ? ["Orthopedics"] : []))).toEqual({
      [`${D}|OR 1`]: { surgeon: { userId: OMAR, name: "Omar Test", specialties: ["Orthopedics"] } },
    });
  });

  test("reasons come from the draft that made the case", () => {
    const data = emptyDraft(stamp.at);
    data.cases["n1"] = { new: { patientId: "p9", operation: "x", reasons: ["Youngest first"], stamp }, fields: {}, stamps: {} };
    expect(draftReasonsOf([{ data }], "n1")).toEqual(["Youngest first"]);
    expect(draftReasonsOf([{ data }], "other")).toEqual([]);
  });
});

describe("cases a draft moves into the range", () => {
  test("found from days outside the range, merged once", () => {
    const today = setFields(emptyDraft(stamp.at), caseOn({ plannedOn: D }), "c1", { plannedOn: T, listPosition: 1 }, stamp);
    const elsewhere = setFields(emptyDraft(stamp.at), caseOn({ id: "c2", plannedOn: D }), "c2", { room: "OR 2" }, stamp);
    const m = movedInto([{ day: D, data: today }, { day: "2027-01-20", data: elsewhere }], { from: T, to: T });
    expect([...m.ids]).toEqual(["c1"]);
    expect([m.from, m.to]).toEqual([D, D]);
    expect(movedInto([{ day: T, data: today }], { from: T, to: T }).ids.size).toBe(0);
    const c1 = caseOn();
    expect(withMovedIn([c1], [c1, caseOn({ id: "c3" })], new Set(["c1", "c3"])).map((c) => c.id)).toEqual(["c1", "c3"]);
    expect(withMovedIn([c1], undefined, new Set(["c3"])).map((c) => c.id)).toEqual(["c1"]);
  });
});

describe("gaps in view", () => {
  test("ordered by day, room and place, the day said short", () => {
    const g = gapOrder([
      caseOn({ id: "b", plannedOn: T, room: "OR 2", listPosition: 1 }),
      caseOn({ id: "s", plannedOn: D, room: null, standby: true, listPosition: null }),
      caseOn({ id: "a2", plannedOn: D, room: "OR 1", listPosition: 2 }),
      caseOn({ id: "a1", plannedOn: D, room: "OR 1", listPosition: 1 }),
      caseOn({ id: "n", plannedOn: null, room: null, listPosition: null }),
    ]);
    expect(g.map((c) => c.id)).toEqual(["a1", "a2", "s", "b", "n"]);
    expect(shortDay("2026-12-29")).toBe("Tue 29");
    expect(GAP_LINE_MAX).toBe(4);
  });

  test("a role the room team fills is no gap", () => {
    const byDay = teamsByDay(published, [], [D]);
    const fills = (c: ReturnType<typeof caseOn>, role: string) => teamFillOf(c, byDay).some((a) => a.teamRole === role);
    expect(fills(caseOn(), "surgeon")).toBe(true);
    expect(fills(caseOn(), "anesthesia")).toBe(false);
  });
});
