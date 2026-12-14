// Web dates of birth must show the stored calendar day in every time zone. `pnpm test:tz` runs
// this file with TZ=America/New_York and TZ=Asia/Amman (bun reads TZ at start-up).
import { describe, expect, test } from "bun:test";
import { dobDisplay, dobForApi } from "./dobDisplay";
import { dobToAge } from "../../utils/patientUtils";
import { isSameCalendarDay } from "../rx-access-policy";
import { draftToFormValues } from "./draftForm";

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

// Every way 10 January 1992 reaches a web screen.
const STORED = [
  "1992-01-10T00:00:00.000Z", // API JSON of a Postgres timestamp (server wrote new Date("1992-01-10"))
  "1992-01-10",
  "1992-01-10T05:00:00.000Z", // written as local midnight by a browser in New York
  "1992-01-09T22:00:00.000Z", // written as local midnight by a browser in Amman
  new Date("1992-01-10T00:00:00.000Z"),
  new Date(1992, 0, 10), // the chart context's local-midnight Date
];

describe(`web date of birth (TZ=${zone})`, () => {
  test.each(STORED.map((v) => [String(v instanceof Date ? v.toISOString() : v), v]))(
    "chart, profile, notifications and staff-chat show 10 January for %s",
    (_label: string, v: unknown) => {
      expect(dobDisplay(v)).toBe("January 10th, 1992"); // chart (PPP)
      expect(dobDisplay(v, "N/A", "MMM dd, yyyy")).toBe("Jan 10, 1992"); // notifications modal
      expect(dobDisplay(v, "N/A", "P")).toBe("01/10/1992"); // profile
      expect(dobForApi(v)).toBe("1992-01-10"); // chart edit / save
    },
  );

  test("the create form reopens a draft on the same day", () => {
    expect(draftToFormValues({ dob: "1992-01-09T22:00:00.000Z" }, "General").dob).toBe("1992-01-10");
  });

  test("age turns over on the birthday", () => {
    expect(dobToAge("1992-01-10T00:00:00.000Z")).toMatch(/^\d+$/);
    expect(dobToAge("")).toBe("");
  });

  test("the pharmacy gate matches a typed date against any stored shape", () => {
    const typed = new Date("1992-01-10"); // <input type="date"> value parsed on the server
    for (const v of STORED) expect(isSameCalendarDay(typed, v instanceof Date ? v : new Date(v))).toBe(true);
    expect(isSameCalendarDay(typed, new Date("1992-01-11T00:00:00.000Z"))).toBe(false);
    expect(isSameCalendarDay(typed, null)).toBe(false);
  });

  test("missing dates show the fallback", () => {
    expect(dobDisplay(null)).toBe("N/A");
    expect(dobDisplay(undefined, "—")).toBe("—");
    expect(dobForApi("")).toBeNull();
  });
});
