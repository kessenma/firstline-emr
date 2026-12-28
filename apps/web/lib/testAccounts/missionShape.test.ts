// The made-up My cases missions of a set of test accounts (missionShape.ts), without a database:
// what each shape plans, and that the rows to import match, miss and clash as they say.
// The database side (written, listed, removed with the set) is in sets.db.test.ts.
import { describe, expect, test } from "bun:test";
import { importClashes, importRowsCsv, matchImportRow, parseImportCsv } from "@firstline/shared/my-cases";
import { planMissionShape, SHAPE_ANESTHETIST, SHAPE_DAY_END, SHAPE_DAY_START, type ShapeAccount } from "./missionShape";
import { planFromRequest } from "./recipe";

const NOW = new Date("2026-12-28T09:30:00Z");
const account = (n: number, over: Partial<ShapeAccount> = {}): ShapeAccount => ({
  id: `u${n}`,
  email: `run-1.clinician${n}@testaccount.invalid`,
  firstName: "Test",
  lastName: `Clinician ${n} (run-1)`,
  kind: "clinician",
  admin: false,
  state: "approved",
  held: [n % 2 ? "Spine" : "Hand"],
  ...over,
});
const SET: ShapeAccount[] = [
  account(0, { kind: "triage", admin: true, held: [], email: "run-1.admin1@testaccount.invalid", lastName: "Admin 1 (run-1)" }),
  account(1),
  account(2),
  account(3, { state: "pending" }),
];
let n = 0;
const ids = () => `id-${++n}`;

describe("before the team arrives", () => {
  const plan = planMissionShape("before_arrival", "run-1", SET, NOW, ids);

  test("a week ahead, five days, a planner, twelve cleared patients, eight planned", () => {
    expect(plan.startDay).toBe("2027-01-04");
    expect(plan.endDay).toBe("2027-01-08");
    expect(plan.status).toBe("planned");
    expect(plan.creator.id).toBe("u0");
    expect(plan.planner?.id).toBe("u1");
    expect(plan.members.map((m) => m.id)).toEqual(["u0", "u1", "u2", "u3"]);
    expect(plan.patients.filter((p) => p.status === "Pre-Op / Cleared")).toHaveLength(12);
    expect(plan.patients.filter((p) => p.status === "Pre-Op / Cleared").every((p) => p.lastName === "Testpatient (run-1)")).toBe(true);
    expect(new Set(plan.patients.map((p) => `${p.firstName}|${p.dob}`)).size).toBe(15);
    expect(plan.cases.map((c) => c.day)).toEqual(["2027-01-04", "2027-01-04", "2027-01-05", "2027-01-05", "2027-01-06", "2027-01-06", "2027-01-07", "2027-01-08"]);
    // Every day has a list, places count per room, and every case has a surgeon from the set.
    expect(new Set(plan.cases.map((c) => c.day)).size).toBe(5);
    expect(plan.cases.every((c) => c.people.some((p) => p.role === "surgeon" && p.account?.kind === "clinician"))).toBe(true);
    expect(plan.cases.filter((c) => c.people.some((p) => p.name === SHAPE_ANESTHETIST))).toHaveLength(4);
    const places = plan.cases.map((c) => `${c.day}|${c.room}|${c.position}`);
    expect(new Set(places).size).toBe(places.length);
    // Nobody is on two cases of one day: the made-up list carries no warning of its own.
    for (const day of plan.days) {
      const people = plan.cases.filter((c) => c.day === day).flatMap((c) => c.people.flatMap((p) => (p.account ? [p.account.id] : [])));
      expect(`${day}: ${new Set(people).size}`).toBe(`${day}: ${people.length}`);
    }
    expect(plan.cases.some((c) => c.people.some((p) => p.role === "assistant"))).toBe(true);
  });

  test("the rows to import: the four waiting patients match, one row matches nobody, one clashes", () => {
    const mrns = new Map(plan.patients.map((p) => [p.key, String(2000 + p.key)]));
    const rows = plan.importRows((k) => mrns.get(k) ?? null);
    expect(rows).toHaveLength(6);
    // Through a file and back, as `firstline cases import` reads it.
    const back = parseImportCsv(importRowsCsv(rows));
    expect(back.problems).toEqual([]);
    const candidates = plan.patients.map((p) => ({ id: `p${p.key}`, mrn: mrns.get(p.key)!, firstName: p.firstName, lastName: p.lastName, dob: p.dob }));
    const results = back.rows.map((r) => matchImportRow(r, candidates));
    expect(results.map((r) => (r.ok ? `${r.patientId}:${r.matchedBy}` : r.reason))).toEqual(["p8:mrn", "p9:mrn", "p10:name_dob", "p11:name_dob", "no_match", "p0:mrn"]);
    const matched = results.flatMap((r, index) => (r.ok ? [{ index, patientId: r.patientId, initials: "X." }] : []));
    const existing = plan.cases.map((c) => ({ id: c.id, patientId: `p${c.patientKey}`, plannedOn: c.day, room: c.room, listPosition: c.position, operation: c.operation, cancelled: false }));
    expect(importClashes(back.rows, matched, existing).map((c) => `${c.index}:${c.kind}`)).toEqual(["5:patient_has_case", "5:place_taken"]);
  });

  test("round 2: day start, clearing plans, the first day's Room 1 team, three finished cases", () => {
    expect([plan.dayStart, plan.dayEnd]).toEqual([SHAPE_DAY_START, SHAPE_DAY_END]);
    // Every cleared patient has what was planned at clearing; the waiting ones match their rows.
    const cleared = plan.patients.filter((p) => p.status === "Pre-Op / Cleared");
    expect(cleared.every((p) => p.plannedOperation && p.plannedMinutes)).toBe(true);
    const rows = plan.importRows(() => null);
    expect(plan.patients.find((p) => p.key === 10)?.plannedOperation).toBe(rows[2]!.operation);
    // The team is the people of the first day's Room 1 case.
    const first = plan.cases[0]!;
    expect(plan.roomTeam).toMatchObject({ day: "2027-01-04", room: "Room 1" });
    expect(first.room).toBe("Room 1");
    const teamPeople = plan.roomTeam!.slots.map((s) => s.account?.id ?? s.name).sort();
    expect(teamPeople).toEqual(first.people.map((p) => p.account?.id ?? p.name).sort());
    // Finished before the trip, one operation by one surgeon, 55, 65 and 60 minutes.
    expect(plan.finished.map((f) => f.day)).toEqual(["2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(new Set(plan.finished.map((f) => `${f.operation}|${f.surgeon.id}`)).size).toBe(1);
    expect(plan.finished.map((f) => (f.endedAt.getTime() - f.startedAt.getTime()) / 60_000)).toEqual([55, 65, 60]);
    expect(plan.finished.every((f) => f.endedAt.getTime() < NOW.getTime())).toBe(true);
    const donePatients = plan.patients.filter((p) => plan.finished.some((f) => f.patientKey === p.key));
    expect(donePatients.map((p) => p.status)).toEqual(["Post-Op / Discharged", "Post-Op / Discharged", "Post-Op / Discharged"]);
    expect(donePatients.every((p) => p.plannedOperation === null)).toBe(true);
  });
});

describe("on the ground", () => {
  const plan = planMissionShape("on_ground", "run-1", SET, NOW, ids);

  test("started two days ago, two patients a day so far, today's not cleared, nothing planned, no planner", () => {
    expect(plan.startDay).toBe("2026-12-26");
    expect(plan.endDay).toBe("2026-12-30");
    expect(plan.status).toBe("active");
    expect(plan.planner).toBeNull();
    expect(plan.cases).toEqual([]);
    expect(plan.importRows(() => "1")).toEqual([]);
    expect(plan.patients.slice(0, 6).map((p) => p.createdAt.toISOString().slice(0, 10))).toEqual(["2026-12-26", "2026-12-26", "2026-12-27", "2026-12-27", "2026-12-28", "2026-12-28"]);
    expect(plan.patients.slice(0, 6).map((p) => p.status)).toEqual([
      "Pre-Op / Cleared",
      "Pre-Op / Cleared",
      "Pre-Op / Cleared",
      "Pre-Op / Cleared",
      "Pre-Op / Not Cleared",
      "Pre-Op / Not Cleared",
    ]);
    // Nobody arrives later than now.
    expect(plan.patients.every((p) => p.createdAt.getTime() <= NOW.getTime())).toBe(true);
  });

  test("round 2: every account a member (the pending one too), today's Room 1 team, finished cases on the first two days", () => {
    expect(plan.members.map((m) => m.id)).toEqual(["u0", "u1", "u2", "u3"]);
    expect(plan.roomTeam?.day).toBe("2026-12-28");
    expect(plan.roomTeam?.slots.map((s) => `${s.role}:${s.account?.id ?? s.name}`)).toEqual(["surgeon:u1", `anesthesia:${SHAPE_ANESTHETIST}`, "assistant:u2"]);
    expect(plan.finished.map((f) => f.day)).toEqual(["2026-12-26", "2026-12-27", "2026-12-27"]);
    expect(plan.patients).toHaveLength(9);
    // Cleared patients carry a clearing plan; the others don't.
    expect(plan.patients.map((p) => !!p.plannedOperation)).toEqual([true, true, true, true, false, false, false, false, false]);
  });
});

describe("the request", () => {
  test("missionShape asks for patients too, needs an approved account, and takes only the two shapes", () => {
    const ok = planFromRequest({ accounts: [{ kind: "clinician" }], missionShape: "on_ground" });
    expect(ok.ok && ok.plan.missionShape).toBe("on_ground");
    expect(ok.ok && ok.plan.patients).toBe(true);
    const none = planFromRequest({ accounts: [{ kind: "clinician" }] });
    expect(none.ok && none.plan.missionShape).toBeNull();
    expect(planFromRequest({ accounts: [{ kind: "clinician" }], missionShape: "sideways" })).toEqual({ ok: false, error: "missionShape is one of: before_arrival, on_ground." });
    expect(planFromRequest({ accounts: [{ kind: "clinician", state: "pending" }], missionShape: "before_arrival" }).ok).toBe(false);
  });

  test("a set with no approved account can't plan one", () => {
    expect(() => planMissionShape("before_arrival", "run-1", [account(1, { state: "pending" })], NOW, ids)).toThrow();
  });
});
