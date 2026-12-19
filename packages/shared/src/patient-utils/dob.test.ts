// Run in several time zones: TZ=America/New_York, TZ=Asia/Amman, TZ=UTC (see package.json test).
import { describe, expect, test } from "bun:test";
import { ageFromDob, dobToDateOnly, dobToLocalDate, formatDob, localDateToDateOnly } from "./dob";
import { dobToAge } from "./formatting";

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

describe(`date of birth helpers (TZ=${tz})`, () => {
  test("every stored shape of 10 January 1992 gives the same calendar date", () => {
    for (const v of [
      "1992-01-10",
      "1992-01-10T00:00:00.000Z", // UTC midnight (server's new Date("1992-01-10"))
      "1992-01-10T05:00:00.000Z", // local midnight written from New York
      "1992-01-09T22:00:00.000Z", // local midnight written from Amman (winter)
      "1992-01-09T21:00:00.000Z", // local midnight from Amman (UTC+3)
      "1992-01-10 00:00:00+00", // Postgres text
      "1992-01-10 00:00:00.000Z", // PowerSync text (space, Hermes can't parse it)
      new Date("1992-01-10T00:00:00.000Z"),
      new Date(1992, 0, 10), // a local-midnight Date from a picker in this TZ
    ]) {
      expect(dobToDateOnly(v)).toBe("1992-01-10");
      expect(formatDob(v)).toBe("January 10, 1992");
    }
  });

  test("the draft API value reopens as the same day", () => {
    expect(dobToDateOnly("1985-03-14T05:00:00.000Z")).toBe("1985-03-14");
  });

  test("local Date for pickers is local midnight of the same day", () => {
    const d = dobToLocalDate("1992-01-10 00:00:00+00")!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([1992, 0, 10, 0]);
    expect(localDateToDateOnly(d)).toBe("1992-01-10");
  });

  test("custom format options keep the day", () => {
    expect(formatDob("1992-01-10T00:00:00Z", "en-US", { month: "short", day: "numeric" })).toBe("Jan 10");
  });

  test("age turns over on the birthday itself, in local calendar terms", () => {
    expect(ageFromDob("1992-01-10T00:00:00Z", new Date(2026, 0, 9))).toBe(33);
    expect(ageFromDob("1992-01-10T00:00:00Z", new Date(2026, 0, 10))).toBe(34);
    expect(dobToAge("1992-01-10T00:00:00Z")).toMatch(/^\d+$/);
  });

  test("missing or invalid values", () => {
    for (const v of [null, undefined, "", "not a date", NaN, {}]) {
      expect(dobToDateOnly(v)).toBeNull();
      expect(formatDob(v)).toBe("");
      expect(ageFromDob(v)).toBeNull();
    }
    expect(dobToAge("not a date")).toBe("");
  });
});
