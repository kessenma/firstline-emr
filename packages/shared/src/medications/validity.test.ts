import { describe, expect, test } from "bun:test";
import {
  isPrescriptionExpired,
  PRESCRIPTION_EXPIRED_MESSAGE,
  readValidTill,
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

  test("the refusal is one plain sentence", () => {
    expect(VALID_TILL_REQUIRED_MESSAGE).toBe(
      "A prescription needs a valid-till date: choose the last day it may be dispensed, then save again.",
    );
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
