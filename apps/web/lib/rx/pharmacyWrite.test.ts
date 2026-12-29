// What a pharmacy may not record on a prescription (PATCH /api/rx-order-qr-code/pharmacy/[uuid]).
//
// A cancelled prescription and one already dispensed were refused before; a prescription past
// its valid-till date is now refused too (Q17), with a sentence for the pharmacist.

import { describe, expect, test } from "bun:test";
import { PRESCRIPTION_EXPIRED_MESSAGE } from "@firstline/shared/medications";
import { refusePharmacyWrite } from "./pharmacyWrite";

const DAY = 24 * 60 * 60 * 1000;
const validTill = new Date("2027-01-10T05:00:00.000Z");
const live = { validTill, submitted: false, cancelledAt: null };

describe("a pharmacy recording what it dispensed", () => {
  test("a live prescription may be recorded", () => {
    expect(refusePharmacyWrite(live, validTill)).toBeNull();
    expect(refusePharmacyWrite(live, new Date(validTill.getTime() + DAY - 1))).toBeNull();
  });

  test("an expired prescription is refused with the sentence for the pharmacist", () => {
    expect(refusePharmacyWrite(live, new Date(validTill.getTime() + DAY))).toEqual({
      status: 409,
      body: { error: PRESCRIPTION_EXPIRED_MESSAGE, reason: "expired" },
    });
  });

  test("a cancelled prescription is refused as before, also when it has expired", () => {
    const cancelled = { ...live, cancelledAt: new Date("2027-01-02T00:00:00Z") };
    const answer = { status: 409, body: { error: "This prescription has been cancelled", reason: "cancelled" } };
    expect(refusePharmacyWrite(cancelled, validTill)).toEqual(answer);
    expect(refusePharmacyWrite(cancelled, new Date(validTill.getTime() + 5 * DAY))).toEqual(answer);
  });

  test("a dispensed prescription is refused as before, also when it has expired", () => {
    const dispensed = { ...live, submitted: true };
    const answer = { status: 409, body: { error: "This prescription has already been dispensed" } };
    expect(refusePharmacyWrite(dispensed, validTill)).toEqual(answer);
    expect(refusePharmacyWrite(dispensed, new Date(validTill.getTime() + 5 * DAY))).toEqual(answer);
  });
});
