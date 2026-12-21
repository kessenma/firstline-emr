// Removing the authenticator app (lib/authenticatorRemoval.ts): what counts as
// the confirmation, and when the last second step must stay.
import { describe, expect, test } from "bun:test";
import {
  LAST_SECOND_STEP,
  authenticatorRemovalProblem,
  removalProofFrom,
} from "./authenticatorRemoval";

describe("removalProofFrom", () => {
  test("a code, with spaces taken out, wins over a password", () => {
    expect(removalProofFrom({ code: "123 456", password: "secret-pass" })).toEqual({
      kind: "code",
      code: "123456",
    });
  });

  test("the password when no code is sent", () => {
    expect(removalProofFrom({ code: "", password: "secret-pass" })).toEqual({
      kind: "password",
      password: "secret-pass",
    });
  });

  test("nothing usable", () => {
    for (const body of [null, undefined, "text", {}, { code: 123456 }, { password: "" }]) {
      expect(removalProofFrom(body)).toEqual({ kind: "missing" });
    }
  });
});

describe("authenticatorRemovalProblem", () => {
  const none = { hasPasskey: false, hasTelegram: false };

  test("allowed whenever the server doesn't require the second step", () => {
    expect(authenticatorRemovalProblem({ enforced: false, others: none })).toBeNull();
  });

  test("required: another second step must remain", () => {
    expect(authenticatorRemovalProblem({ enforced: true, others: none })).toBe(LAST_SECOND_STEP);
    expect(
      authenticatorRemovalProblem({ enforced: true, others: { hasPasskey: true, hasTelegram: false } }),
    ).toBeNull();
    expect(
      authenticatorRemovalProblem({ enforced: true, others: { hasPasskey: false, hasTelegram: true } }),
    ).toBeNull();
  });
});
