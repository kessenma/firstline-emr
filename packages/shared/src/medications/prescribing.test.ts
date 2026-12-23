import { describe, expect, test } from "bun:test";
import {
  canPrescribe,
  describePrescriptionSendFailure,
  PRESCRIBING_REFUSED_MESSAGE,
  prescriptionSendFailureFrom,
} from "./index";
import { CLINICIAN } from "../user/accountTypes";

describe("prescribing", () => {
  test("doctors prescribe; triage and unknown accounts don't", () => {
    expect(canPrescribe({ accountType: CLINICIAN })).toBe(true);
    expect(canPrescribe({ accountType: "Triage" })).toBe(false);
    expect(canPrescribe({ accountType: null })).toBe(false);
    expect(canPrescribe(undefined)).toBe(false);
  });

  test("a refused send reads as not-allowed and says why", () => {
    expect(prescriptionSendFailureFrom({ reason: "not-allowed" })).toBe("not-allowed");
    expect(describePrescriptionSendFailure("not-allowed")).toBe(PRESCRIBING_REFUSED_MESSAGE);
  });

  test("known reasons pass through, anything else is unknown", () => {
    for (const reason of ["no-channel", "no-thread", "missing-link"]) {
      expect(prescriptionSendFailureFrom({ reason })).toBe(reason as never);
    }
    expect(prescriptionSendFailureFrom({ reason: "offline" })).toBe("unknown");
    expect(prescriptionSendFailureFrom(null)).toBe("unknown");
    expect(prescriptionSendFailureFrom("text")).toBe("unknown");
  });
});
