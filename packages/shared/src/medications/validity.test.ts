import { describe, expect, test } from "bun:test";
import {
  isPrescriptionExpired,
  PRESCRIPTION_EXPIRED_MESSAGE,
  readValidTill,
  VALID_TILL_PAST_MESSAGE,
  VALID_TILL_REQUIRED_MESSAGE,
} from "./index";

const DAY = 24 * 60 * 60 * 1000;

describe("reading the valid-till date a prescription is saved with", () => {
  test("a date the forms send is read as that moment", () => {
    // The web form sends the picked day at the prescriber's local midnight; the phone sends
    // a moment 30 days ahead. Both arrive as ISO strings.
    expect(readValidTill("2027-01-10T05:00:00.000Z")?.toISOString()).toBe("2027-01-10T05:00:00.000Z");
    expect(readValidTill(new Date("2027-01-10T05:00:00.000Z"))?.toISOString()).toBe("2027-01-10T05:00:00.000Z");
  });

  test("no date, an empty one or one that is not a date is no valid-till", () => {
    for (const value of [undefined, null, "", "   ", "not a date", "2027-13-45", {}, [], true, 0, Number.NaN]) {
      expect(readValidTill(value)).toBeNull();
    }
    expect(readValidTill(new Date(Number.NaN))).toBeNull();
  });

  test("an ISO date or date-time is read", () => {
    expect(readValidTill("2027-01-10")?.toISOString()).toBe("2027-01-10T00:00:00.000Z");
    expect(readValidTill("2027-01-10T05:00Z")?.toISOString()).toBe("2027-01-10T05:00:00.000Z");
    expect(readValidTill("2027-01-10T00:00:00+04:30")?.toISOString()).toBe("2027-01-09T19:30:00.000Z");
    expect(readValidTill(" 2027-01-10T05:00:00.000Z ")?.toISOString()).toBe("2027-01-10T05:00:00.000Z");
    expect(readValidTill("2028-02-29")?.toISOString()).toBe("2028-02-29T00:00:00.000Z");
  });

  test("anything else that new Date would have read is no valid-till", () => {
    // "1" used to become 1 January 2001, "2027-02-30" 2 March 2027.
    for (const value of [
      "1",
      "2027",
      "2027-01",
      "2027-02-30",
      "2027-02-29",
      "2027-00-10",
      "2027-01-10T24:00:00Z",
      "2027-01-10T05:60Z",
      "2027-01-10T05:00:00+0430",
      "01/10/2027",
      "10 January 2027",
      "Jan 10 2027",
      "2027-01-10 05:00",
    ]) {
      expect(readValidTill(value)).toBeNull();
    }
  });

  test("the refusal is one plain sentence", () => {
    expect(VALID_TILL_REQUIRED_MESSAGE).toBe(
      "A prescription needs a valid-till date: choose the last day it may be dispensed, then save again.",
    );
  });
});

describe("a valid-till date already over when saving (PR-Q3, the pharmacy's rule)", () => {
  const realTz = process.env.TZ;
  const inZone = (tz: string, run: () => void) => {
    process.env.TZ = tz;
    try {
      run();
    } finally {
      if (realTz === undefined) delete process.env.TZ;
      else process.env.TZ = realTz;
    }
  };
  /** The web form's value for a picked day: that day at the prescriber's local midnight. */
  const pickedDay = (now: Date, daysFromToday: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday);

  // East and west of UTC, with the edges of the day: 00:01 and 23:59 where the prescriber is.
  const zones = ["Asia/Kabul", "Pacific/Kiritimati", "UTC", "America/New_York", "Pacific/Honolulu", "Pacific/Pago_Pago"];

  test("today is accepted in every time zone, at any hour of the day", () => {
    for (const tz of zones) {
      inZone(tz, () => {
        for (const [h, m] of [[0, 1], [12, 0], [23, 59]]) {
          const now = new Date(2026, 11, 28, h, m);
          expect(isPrescriptionExpired({ validTill: pickedDay(now, 0) }, now)).toBe(false);
          expect(isPrescriptionExpired({ validTill: pickedDay(now, 1) }, now)).toBe(false);
        }
      });
    }
  });

  test("yesterday is refused in every time zone, at any hour of the day", () => {
    for (const tz of zones) {
      inZone(tz, () => {
        for (const [h, m] of [[0, 1], [12, 0], [23, 59]]) {
          const now = new Date(2026, 11, 28, h, m);
          expect(isPrescriptionExpired({ validTill: pickedDay(now, -1) }, now)).toBe(true);
        }
      });
    }
  });

  test("Kabul (UTC+4:30), late evening: today's local midnight is the day before in UTC, still accepted", () => {
    inZone("Asia/Kabul", () => {
      const now = new Date("2026-12-28T19:00:00.000Z"); // 23:30 on 28 December in Kabul
      const today = pickedDay(now, 0);
      expect(today.toISOString()).toBe("2026-12-27T19:30:00.000Z");
      expect(isPrescriptionExpired({ validTill: today }, now)).toBe(false);
      expect(isPrescriptionExpired({ validTill: pickedDay(now, -1) }, now)).toBe(true);
    });
  });

  test("the refusal is one plain sentence and does not name encounterId", () => {
    expect(VALID_TILL_PAST_MESSAGE).toBe(
      "The valid-till date has already passed: choose today or a later day, then save again.",
    );
    expect(VALID_TILL_PAST_MESSAGE).not.toMatch(/encounterId/i);
  });
});

describe("a prescription past its valid-till date", () => {
  // Picked on the web as 10 January, by a prescriber in New York (local midnight = 05:00 UTC).
  const validTill = new Date("2027-01-10T05:00:00.000Z");

  test("is still valid during the whole day it names", () => {
    expect(isPrescriptionExpired({ validTill }, new Date(validTill.getTime() - DAY))).toBe(false);
    expect(isPrescriptionExpired({ validTill }, validTill)).toBe(false);
    // 23:59 in New York on 10 January
    expect(isPrescriptionExpired({ validTill }, new Date(validTill.getTime() + DAY - 60_000))).toBe(false);
  });

  test("has expired from the next day on", () => {
    expect(isPrescriptionExpired({ validTill }, new Date(validTill.getTime() + DAY))).toBe(true);
    expect(isPrescriptionExpired({ validTill }, new Date(validTill.getTime() + 40 * DAY))).toBe(true);
  });

  test("reads the date as the server sends it (an ISO string)", () => {
    expect(isPrescriptionExpired({ validTill: validTill.toISOString() }, new Date(validTill.getTime() + DAY))).toBe(true);
    expect(isPrescriptionExpired({ validTill: validTill.toISOString() }, validTill)).toBe(false);
  });

  test("a prescription with no readable valid-till is not called expired", () => {
    expect(isPrescriptionExpired({ validTill: null }, new Date())).toBe(false);
    expect(isPrescriptionExpired({}, new Date())).toBe(false);
    expect(isPrescriptionExpired(null, new Date())).toBe(false);
    expect(isPrescriptionExpired({ validTill: "not a date" }, new Date())).toBe(false);
  });

  test("the sentence for the pharmacist says what to do", () => {
    expect(PRESCRIPTION_EXPIRED_MESSAGE).toBe(
      "This prescription has expired. Do not dispense it: the patient needs a new prescription from their clinician.",
    );
  });
});
