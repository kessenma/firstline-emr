// Date-only values (dates of birth, mission dates) must show the stored calendar day in every
// time zone. `pnpm test:tz` runs this folder with TZ=America/New_York and TZ=Asia/Amman (bun
// reads TZ at start-up).
import { describe, expect, test } from "bun:test";
import { formatDob } from "@firstline/shared/patient-utils";
import { dobDisplay, dobForApi } from "./dobDisplay";
import { dobToAge } from "../../utils/patientUtils";
import { isSameCalendarDay } from "../rx-access-policy";

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const NUMERIC: Intl.DateTimeFormatOptions = { year: "numeric", month: "numeric", day: "numeric" };

// Every way 11 February 1974 reaches a web screen.
const STORED: unknown[] = [
  "1974-02-11T00:00:00.000Z", // API JSON of the Postgres timestamp (server wrote new Date("1974-02-11"))
  "1974-02-11",
  "1974-02-11T05:00:00.000Z", // a browser's local midnight in New York
  "1974-02-10T22:00:00.000Z", // a browser's local midnight in Amman
  new Date("1974-02-11T00:00:00.000Z"),
  new Date(1974, 1, 11), // the chart context's local-midnight Date
];

describe(`web date-only display (TZ=${zone})`, () => {
  test.each(STORED.map((v) => [v instanceof Date ? v.toISOString() : String(v), v]))(
    "chart, Rx drawer and pharmacy page show 11 February for %s",
    (_label: string, v: unknown) => {
      expect(dobDisplay(v)).toBe("February 11th, 1974"); // chart header (PPP)
      expect(formatDob(v, undefined, NUMERIC)).toBe("2/11/1974"); // Rx drawer, patient Rx page, PDF
      expect(dobForApi(v)).toBe("1974-02-11"); // chart save
    },
  );

  test("the pharmacy check accepts the date the chart shows", () => {
    const typed = new Date("1974-02-11"); // <input type="date"> value parsed on the server
    for (const v of STORED) {
      expect(isSameCalendarDay(typed, v instanceof Date ? v : new Date(v as string))).toBe(true);
    }
    expect(isSameCalendarDay(new Date("1974-02-10"), new Date("1974-02-11T00:00:00.000Z"))).toBe(false);
    expect(isSameCalendarDay(typed, null)).toBe(false);
  });

  test("mission dates keep their day", () => {
    expect(formatDob("2026-03-01T00:00:00.000Z", "en-US", { month: "short", day: "numeric", year: "numeric" })).toBe(
      "Mar 1, 2026",
    );
  });

  test("age is a whole number; missing dates show the fallback", () => {
    expect(dobToAge("1974-02-11T00:00:00.000Z")).toMatch(/^\d+$/);
    expect(dobToAge("")).toBe("");
    expect(dobDisplay(null)).toBe("N/A");
    expect(formatDob(undefined, undefined, NUMERIC)).toBe("");
  });
});
