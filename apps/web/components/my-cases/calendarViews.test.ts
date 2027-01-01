// apps/web/components/my-cases/calendarViews.test.ts
// Month grid (next.md §2), faces (§1), and the Day view's "about" times and time display (Q33).
import { describe, expect, test } from "bun:test";
import type { AssignmentRow } from "@firstline/shared/my-cases";
import { addMonths, inMission, monthGrid, monthWord, rangeFor } from "./caseListView";
import { callAnswerers, caseSlots, faceSrc, imageOf, peopleOn, roleForDrop, stackLabel } from "./Faces";
import {
  DEFAULT_TIME_PREFS,
  clockToMinutes,
  displayZone,
  formatClock,
  indexForStart,
  instantToWall,
  minutesToClock,
  missionToInput,
  prefsWords,
  roomSlots,
  roundAbout,
  samePrefs,
  showTime,
  typedToMission,
  wallToInstant,
} from "./dayTimes";

const row = (over: Partial<AssignmentRow> & { image?: string | null }): AssignmentRow => ({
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
      row({ id: "2", name: "Tariq Hamdan", localStaffId: "l1", role: "anesthesia_provider", via: "call" }),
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

  test("people on cases: unique, surgeons first, the viewer left out, pictures kept", () => {
    const other = { assignments: [row({ id: "4", userId: "u1", name: "Omar Khalil", role: "assistant" }), row({ id: "5", userId: "u3", name: "Lina Mansour", role: "surgeon" })] };
    const people = peopleOn([c, other]);
    expect(people.map((p) => p.name)).toEqual(["Lina Mansour", "Omar Khalil", "Tariq Hamdan"]);
    expect(people.find((p) => p.userId === "u1")?.image).toBe("/assets/demo/staff/omar.png");
    expect(peopleOn([c, other], { leaveOut: "u1" }).map((p) => p.name)).toEqual(["Lina Mansour", "Tariq Hamdan"]);
  });

  test("who answered a call: live rows that came through a call", () => {
    expect(callAnswerers(c).map((p) => p.name)).toEqual(["Tariq Hamdan"]);
    expect(callAnswerers({ assignments: [row({ via: "call", removedAt: "2026-12-28T08:00:00.000Z" })] })).toEqual([]);
  });

  test("only loadable pictures are shown; a bare storage key falls back to initials", () => {
    expect(faceSrc("/assets/demo/staff/omar.png")).toBe("/assets/demo/staff/omar.png");
    expect(faceSrc("https://example.test/a.png")).toBe("https://example.test/a.png");
    expect(faceSrc("profile-photos/abc.jpg")).toBeUndefined();
    expect(faceSrc("//evil.test/a.png")).toBeUndefined();
    expect(faceSrc(null)).toBeUndefined();
    expect(imageOf({ image: "" })).toBeNull();
    expect(imageOf({})).toBeNull();
  });

  test("a dropped face takes anesthesia, else the free surgeon place, else assistant", () => {
    expect(roleForDrop({ role: "Anesthesia" }, c)).toBe("anesthesia_provider");
    expect(roleForDrop({ role: "Surgeon" }, c)).toBe("assistant");
    expect(roleForDrop({ role: "Surgeon" }, { assignments: [] })).toBe("surgeon");
  });
});

describe("about times", () => {
  const room = [
    { id: "a", plannedMinutes: 90 },
    { id: "b", plannedMinutes: null },
    { id: "c", plannedMinutes: 45 },
  ];

  test("each case starts when the one before it ends, from the day's start", () => {
    const s = roomSlots(room, "08:30");
    expect([...s.values()].map((x) => [minutesToClock(x.start), x.minutes, x.guessed])).toEqual([
      ["08:30", 90, false],
      ["10:00", 60, true],
      ["11:00", 45, false],
    ]);
    // No day start: 08:00. A fallback (learned minutes) fills a case without planned minutes.
    expect(minutesToClock(roomSlots(room, null).get("b")!.start)).toBe("09:30");
    expect(roomSlots(room, "08:00", () => 30).get("c")!.start).toBe(8 * 60 + 120);
  });

  test("clock strings and rounding", () => {
    expect(clockToMinutes("07:05")).toBe(425);
    expect(clockToMinutes("24:00")).toBeNull();
    expect(clockToMinutes("nine")).toBeNull();
    expect(minutesToClock(1500)).toBe("01:00");
    expect(roundAbout(512)).toBe(510);
    expect(roundAbout(513)).toBe(515);
  });

  test("a typed start puts the case before the first case starting at or after it", () => {
    // Without b: a 08:00-09:30, c 09:30-10:15.
    expect(indexForStart(room, "b", 7 * 60, "08:00")).toBe(0);
    expect(indexForStart(room, "b", 9 * 60, "08:00")).toBe(1);
    expect(indexForStart(room, "b", 9 * 60 + 30, "08:00")).toBe(1);
    expect(indexForStart(room, "b", 12 * 60, "08:00")).toBe(2);
    expect(indexForStart(room, "a", 9 * 60, "08:00")).toBe(1);
  });
});

describe("time display", () => {
  const amman = "Asia/Amman"; // UTC+3 all year
  const prefs = DEFAULT_TIME_PREFS;

  test("wall times round-trip through an instant, also across a clock change", () => {
    const i = wallToInstant("2026-12-28", 8 * 60, amman);
    expect(i.toISOString()).toBe("2026-12-28T05:00:00.000Z");
    expect(instantToWall(i, "America/New_York")).toEqual({ day: "2026-12-28", minutes: 0 });
    // New York moves its clocks on 8 March 2026: 09:00 that day is UTC-4.
    expect(wallToInstant("2026-03-08", 9 * 60, "America/New_York").toISOString()).toBe("2026-03-08T13:00:00.000Z");
  });

  test("12, 24 hour and the locale's habit", () => {
    const i = wallToInstant("2026-12-28", 13 * 60 + 5, amman);
    expect(formatClock(i, amman, "24h", "en-US")).toBe("13:05");
    expect(formatClock(i, amman, "12h", "en-GB").replace(/\s/g, " ").toLowerCase()).toBe("1:05 pm");
    expect(formatClock(i, amman, "auto", "en-US").replace(/\s/g, " ")).toBe("1:05 PM");
    expect(formatClock(i, amman, "auto", "de-DE")).toBe("13:05");
  });

  test("mission, device or home zone; the zone named when it isn't the mission's", () => {
    const o = { missionZone: amman, device: "America/New_York", locale: "en-US" };
    expect(showTime("2026-12-28", 9 * 60 + 32, { ...o, prefs: { ...prefs, timeFormat: "24h" } })).toEqual({ text: "09:30", dayShift: null, zoneLabel: null });
    const dev = showTime("2026-12-28", 9 * 60 + 30, { ...o, prefs: { timeFormat: "24h", timeZoneMode: "device", homeTimeZone: null } });
    expect(dev.text).toBe("01:30");
    expect(dev.zoneLabel).toBe("EST");
    const early = showTime("2026-12-28", 6 * 60, { ...o, prefs: { timeFormat: "24h", timeZoneMode: "home", homeTimeZone: "America/Los_Angeles" } });
    expect(early).toEqual({ text: "19:00", dayShift: "−1 day", zoneLabel: "PST" });
    // An unknown home zone falls back to the device's (the shared rule).
    expect(displayZone({ timeFormat: "auto", timeZoneMode: "home", homeTimeZone: "Not/AZone" }, amman, "UTC")).toBe("UTC");
    // A mission without a zone shows device time.
    expect(displayZone(prefs, null, "Europe/Berlin")).toBe("Europe/Berlin");
  });

  test("a typed time in the shown zone becomes mission minutes, and back", () => {
    const o = { missionZone: amman, device: "America/New_York", prefs: { timeFormat: "24h" as const, timeZoneMode: "device" as const, homeTimeZone: null } };
    expect(typedToMission("2026-12-28", "02:00", o)).toBe(10 * 60);
    expect(missionToInput("2026-12-28", 10 * 60, o)).toBe("02:00");
    expect(typedToMission("2026-12-28", "10:00", { ...o, prefs })).toBe(10 * 60);
    expect(typedToMission("2026-12-28", "later", o)).toBeNull();
  });

  test("words and sameness", () => {
    expect(prefsWords({ timeFormat: "24h", timeZoneMode: "mission", homeTimeZone: null })).toBe("24-hour clock, mission time");
    expect(prefsWords({ timeFormat: "auto", timeZoneMode: "home", homeTimeZone: "Europe/Berlin" })).toBe("Automatic clock, home time (Europe/Berlin)");
    expect(samePrefs(prefs, { ...prefs, homeTimeZone: "Europe/Berlin" })).toBe(true);
    expect(samePrefs({ ...prefs, timeZoneMode: "home" }, { ...prefs, timeZoneMode: "home", homeTimeZone: "Europe/Berlin" })).toBe(false);
  });
});
