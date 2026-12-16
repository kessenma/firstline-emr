import { describe, expect, test } from "bun:test";
import {
  DEFAULT_TWO_FACTOR_RESET_POLICY,
  canDecideRequest,
  canMakeResetCode,
  effectiveRequestStatus,
  isOpenRequest,
  isTwoFactorResetPolicy,
  requestStatusLine,
  twoFactorResetPolicyOrDefault,
  type TwoFactorResetRequestFacts,
  type TwoFactorResetRequestView,
} from "./resetPolicy";

// Made-up ids.
const PERSON = "p";
const ASKER = "a";
const APPROVER = "b";
const OTHER = "c";

const now = new Date("2026-12-16T12:00:00Z");
const later = new Date("2026-12-17T11:00:00Z");
const past = new Date("2026-12-16T11:00:00Z");

const row = (over: Partial<TwoFactorResetRequestFacts> = {}): TwoFactorResetRequestFacts => ({
  status: "pending",
  userId: PERSON,
  requestedBy: ASKER,
  approvedBy: null,
  expiresAt: later,
  ...over,
});

describe("policy values", () => {
  test("three choices, any_admin by default", () => {
    expect(DEFAULT_TWO_FACTOR_RESET_POLICY).toBe("any_admin");
    for (const v of ["any_admin", "two_admins", "off"]) expect(isTwoFactorResetPolicy(v)).toBe(true);
    for (const v of ["", "none", null, undefined, 2]) expect(isTwoFactorResetPolicy(v)).toBe(false);
    expect(twoFactorResetPolicyOrDefault("off")).toBe("off");
    expect(twoFactorResetPolicyOrDefault("something")).toBe("any_admin");
    expect(twoFactorResetPolicyOrDefault(null)).toBe("any_admin");
  });
});

describe("request status", () => {
  test("open requests past their time read expired", () => {
    expect(effectiveRequestStatus(row(), now)).toBe("pending");
    expect(effectiveRequestStatus(row({ expiresAt: past }), now)).toBe("expired");
    expect(effectiveRequestStatus(row({ status: "approved", expiresAt: past }), now)).toBe("expired");
    expect(effectiveRequestStatus(row({ expiresAt: now }), now)).toBe("expired");
  });

  test("decided requests keep their status", () => {
    for (const status of ["declined", "used", "expired"] as const) {
      expect(effectiveRequestStatus(row({ status, expiresAt: past }), now)).toBe(status);
      expect(isOpenRequest(row({ status }), now)).toBe(false);
    }
    expect(isOpenRequest(row(), now)).toBe(true);
    expect(isOpenRequest(row({ status: "approved" }), now)).toBe(true);
  });
});

describe("who may do what", () => {
  test("another administrator decides; not the one who asked, not the person", () => {
    expect(canDecideRequest(row(), APPROVER, now)).toBe(true);
    expect(canDecideRequest(row(), OTHER, now)).toBe(true);
    expect(canDecideRequest(row(), ASKER, now)).toBe(false);
    expect(canDecideRequest(row(), PERSON, now)).toBe(false);
    expect(canDecideRequest(row({ expiresAt: past }), APPROVER, now)).toBe(false);
    expect(canDecideRequest(row({ status: "approved", approvedBy: APPROVER }), OTHER, now)).toBe(false);
  });

  test("the asker or the approver makes the code once approved", () => {
    const approved = row({ status: "approved", approvedBy: APPROVER });
    expect(canMakeResetCode(approved, ASKER, now)).toBe(true);
    expect(canMakeResetCode(approved, APPROVER, now)).toBe(true);
    expect(canMakeResetCode(approved, OTHER, now)).toBe(false);
    expect(canMakeResetCode(approved, PERSON, now)).toBe(false);
    expect(canMakeResetCode(row(), ASKER, now)).toBe(false);
    expect(canMakeResetCode({ ...approved, expiresAt: past }, ASKER, now)).toBe(false);
    expect(canMakeResetCode({ ...approved, status: "used" }, ASKER, now)).toBe(false);
  });
});

describe("requestStatusLine", () => {
  const view = (over: Partial<TwoFactorResetRequestView>): TwoFactorResetRequestView => ({
    id: "r",
    status: "pending",
    requestedBy: { id: ASKER, name: "Amira Hassan" },
    decidedBy: null,
    createdAt: now.toISOString(),
    decidedAt: null,
    expiresAt: later.toISOString(),
    canDecide: false,
    canMakeCode: false,
    ...over,
  });
  const fmt = (iso: string) => iso.slice(0, 10);

  test("names who asked and who decided", () => {
    expect(requestStatusLine(view({ canDecide: true }), fmt)).toContain("Amira Hassan confirmed who this person is and asked");
    expect(requestStatusLine(view({}), fmt)).toContain("Waiting for another administrator");
    const approved = view({ status: "approved", decidedBy: { id: APPROVER, name: "Omar" } });
    expect(requestStatusLine({ ...approved, canMakeCode: true }, fmt)).toContain("Make the temporary code by 2026-12-17");
    expect(requestStatusLine(approved, fmt)).toContain("Approved by Omar");
    expect(requestStatusLine(view({ status: "declined", decidedBy: { id: APPROVER, name: "Omar" } }), fmt)).toBe(
      "Declined by Omar.",
    );
    expect(requestStatusLine(view({ status: "expired" }), fmt)).toContain("expired");
  });
});
