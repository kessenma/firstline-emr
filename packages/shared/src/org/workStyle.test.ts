import { describe, expect, test } from "bun:test";
import {
  DEFAULT_WORK_SETTINGS,
  MISSION_WORD_KEYS,
  MISSION_WORDS,
  cycleFor,
  cycleStartMonthOr,
  isTimeZone,
  missionKindOr,
  missionWord,
  missionWordOr,
  orgTimeZoneOr,
  workStyleOr,
} from "./workStyle";

describe("programs groundwork: the stored keys and their defaults", () => {
  test("every default is today's behaviour", () => {
    expect(DEFAULT_WORK_SETTINGS).toEqual({ workStyle: "missions", missionWord: "mission", cycleStartMonth: 1, timeZone: null });
    expect(missionKindOr(undefined)).toBe("mission");
  });

  test("known keys pass, anything else falls back", () => {
    expect(missionKindOr("program")).toBe("program");
    expect(missionKindOr("Program")).toBe("mission");
    expect(workStyleOr("both")).toBe("both");
    expect(workStyleOr("")).toBe("missions");
    expect(missionWordOr("project")).toBe("project");
    expect(missionWordOr("Expedition")).toBe("mission");
    expect(cycleStartMonthOr(4)).toBe(4);
    for (const bad of [0, 13, 2.5, "4", null]) expect(cycleStartMonthOr(bad)).toBe(1);
  });

  test("time zones: a known zone, else null (UTC)", () => {
    expect(isTimeZone("Asia/Gaza")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
    expect(orgTimeZoneOr("Mars/Olympus")).toBeNull();
    expect(orgTimeZoneOr("")).toBeNull();
    expect(orgTimeZoneOr(undefined)).toBeNull();
  });
});

describe("missionWord", () => {
  test("the default key reads Mission and Missions", () => {
    expect(missionWord("mission")).toBe("Mission");
    expect(missionWord("mission", { plural: true })).toBe("Missions");
    expect(missionWord(undefined)).toBe("Mission");
  });

  test("each key of the list has both forms", () => {
    expect(MISSION_WORD_KEYS).toEqual(["mission", "program", "project", "deployment", "service"]);
    for (const key of MISSION_WORD_KEYS) {
      expect(MISSION_WORDS[key].one.length).toBeGreaterThan(0);
      expect(missionWord(key, { plural: true })).toBe(MISSION_WORDS[key].other);
    }
    expect(missionWord("project", { plural: true })).toBe("Projects");
  });
});

describe("cycleFor", () => {
  const at = (iso: string) => new Date(iso);

  test("calendar quarters by default, in UTC", () => {
    expect(cycleFor(at("2027-02-10T12:00:00Z"))).toEqual({ year: 2027, quarter: 1, start: "2027-01-01", end: "2027-03-31" });
    expect(cycleFor(at("2027-05-31T23:59:00Z"))).toEqual({ year: 2027, quarter: 2, start: "2027-04-01", end: "2027-06-30" });
    expect(cycleFor(at("2027-12-31T23:59:59Z"))).toEqual({ year: 2027, quarter: 4, start: "2027-10-01", end: "2027-12-31" });
  });

  test("a year starting in July: quarters run on into the next calendar year", () => {
    expect(cycleFor(at("2027-07-01T00:00:00Z"), 7)).toEqual({ year: 2027, quarter: 1, start: "2027-07-01", end: "2027-09-30" });
    expect(cycleFor(at("2027-12-15T00:00:00Z"), 7)).toEqual({ year: 2027, quarter: 2, start: "2027-10-01", end: "2027-12-31" });
    expect(cycleFor(at("2028-02-29T00:00:00Z"), 7)).toEqual({ year: 2028, quarter: 3, start: "2028-01-01", end: "2028-03-31" });
    expect(cycleFor(at("2028-06-30T00:00:00Z"), 7)).toEqual({ year: 2028, quarter: 4, start: "2028-04-01", end: "2028-06-30" });
  });

  test("a quarter that spans the new year (start month November)", () => {
    expect(cycleFor(at("2028-01-20T00:00:00Z"), 11)).toEqual({ year: 2027, quarter: 1, start: "2027-11-01", end: "2028-01-31" });
    expect(cycleFor(at("2027-11-01T00:00:00Z"), 11).quarter).toBe(1);
    expect(cycleFor(at("2027-10-31T00:00:00Z"), 11)).toEqual({ year: 2027, quarter: 4, start: "2027-08-01", end: "2027-10-31" });
  });

  test("the date is taken in the organisation's zone; an unknown zone or month falls back", () => {
    // 22:30 UTC on 31 March is already 1 April in Gaza (UTC+3 in summer time).
    const edge = at("2027-03-31T22:30:00Z");
    expect(cycleFor(edge).quarter).toBe(1);
    expect(cycleFor(edge, 1, "Asia/Gaza").quarter).toBe(2);
    expect(cycleFor(edge, 1, "Nowhere/Here")).toEqual(cycleFor(edge));
    expect(cycleFor(edge, 99)).toEqual(cycleFor(edge, 1));
  });
});
