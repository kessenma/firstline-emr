import { describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import {
  SECOND_STEP_TOKEN_MAX_AGE_SECONDS,
  readSecondStepToken,
} from "./secondStepToken";

const secret = "test-secret-for-second-step-tokens-0123456789";
const now = new Date("2026-12-14T12:00:00Z");
const nowS = Math.floor(now.getTime() / 1000);

function sign(claims: Record<string, unknown>, opts: jwt.SignOptions = {}) {
  return jwt.sign({ iat: nowS - 10, ...claims }, secret, { expiresIn: "5m", ...opts });
}

const base = { userId: "u-1", email: "rana@example.test" };

describe("readSecondStepToken", () => {
  test("accepts tokens from the passkey, authenticator-code and Telegram steps", () => {
    for (const authMethod of ["passkey", "totp", "telegram"]) {
      const proof = readSecondStepToken(sign({ ...base, authMethod }), { secret, now });
      expect(proof).toEqual({ ...base, authMethod, issuedAt: nowS - 10 } as never);
    }
  });

  test("the 'password was right' token is not a second step", () => {
    const loginToken = sign({ ...base, purpose: "2fa_login" });
    expect(readSecondStepToken(loginToken, { secret, now })).toBeNull();
    // Even if someone adds an authMethod to it.
    const mixed = sign({ ...base, purpose: "2fa_login", authMethod: "totp" });
    expect(readSecondStepToken(mixed, { secret, now })).toBeNull();
  });

  test("other tokens signed with the same secret are refused", () => {
    const challenge = sign({ challenge: "abc", userId: "u-1", mode: "targeted" });
    expect(readSecondStepToken(challenge, { secret, now })).toBeNull();
    const session = sign({ id: "u-1", email: base.email });
    expect(readSecondStepToken(session, { secret, now })).toBeNull();
    const unknownMethod = sign({ ...base, authMethod: "sms" });
    expect(readSecondStepToken(unknownMethod, { secret, now })).toBeNull();
  });

  test("tokens older than 5 minutes are refused", () => {
    const old = jwt.sign(
      { ...base, authMethod: "passkey", iat: nowS - SECOND_STEP_TOKEN_MAX_AGE_SECONDS - 1 },
      secret,
      { expiresIn: "1h" },
    );
    expect(readSecondStepToken(old, { secret, now })).toBeNull();
  });

  test("wrong secret, another algorithm or no signature are refused", () => {
    const wrongSecret = jwt.sign({ ...base, authMethod: "passkey", iat: nowS }, "other-secret");
    expect(readSecondStepToken(wrongSecret, { secret, now })).toBeNull();
    const hs512 = sign({ ...base, authMethod: "passkey" }, { algorithm: "HS512" });
    expect(readSecondStepToken(hs512, { secret, now })).toBeNull();
    const unsigned = jwt.sign({ ...base, authMethod: "passkey", iat: nowS }, "", {
      algorithm: "none",
    });
    expect(readSecondStepToken(unsigned, { secret, now })).toBeNull();
  });

  test("non-strings and an empty secret are refused", () => {
    expect(readSecondStepToken(undefined, { secret, now })).toBeNull();
    expect(readSecondStepToken({}, { secret, now })).toBeNull();
    const ok = sign({ ...base, authMethod: "passkey" });
    expect(readSecondStepToken(ok, { secret: "", now })).toBeNull();
  });
});
