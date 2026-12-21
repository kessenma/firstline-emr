// Which account a new passkey may go to (lib/passkeyRegistration.ts): the
// registration and challenge tokens, and the access rule both register routes use.
import { describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import {
  ALREADY_HAS_PASSKEY,
  OWN_ACCOUNT_ONLY,
  PASSKEY_REGISTRATION_PURPOSE,
  SIGN_IN_TO_ADD_PASSKEY,
  readPasskeyRegistrationToken,
  readRegistrationChallenge,
  registrationAccess,
  signPasskeyRegistrationToken,
  signRegistrationChallenge,
} from "./passkeyRegistration";
import { readSecondStepToken } from "./secondStepToken";

const SECRET = "test-secret-for-passkey-registration-0123456789";
const NOOR = "aaaaaaaa-1111-4111-8111-111111111111";
const SAMI = "bbbbbbbb-2222-4222-8222-222222222222";

describe("registration token", () => {
  test("names the account it was issued for", () => {
    const token = signPasskeyRegistrationToken(NOOR, SECRET)!;
    expect(readPasskeyRegistrationToken(token, SECRET)).toBe(NOOR);
  });

  test("lasts ten minutes", () => {
    const token = signPasskeyRegistrationToken(NOOR, SECRET)!;
    const claims = jwt.decode(token) as { iat: number; exp: number };
    expect(claims.exp - claims.iat).toBe(600);
  });

  test("is refused with another secret, expired, or for another purpose", () => {
    const token = signPasskeyRegistrationToken(NOOR, SECRET)!;
    expect(readPasskeyRegistrationToken(token, "another-secret-0123456789")).toBeNull();
    const old = jwt.sign(
      { userId: NOOR, purpose: PASSKEY_REGISTRATION_PURPOSE, iat: 1000 },
      SECRET,
      { expiresIn: 600 },
    );
    expect(readPasskeyRegistrationToken(old, SECRET)).toBeNull();
    for (const purpose of [undefined, "2fa_login", "totp_setup", "api_session"]) {
      expect(readPasskeyRegistrationToken(jwt.sign({ userId: NOOR, purpose }, SECRET), SECRET)).toBeNull();
    }
    expect(readPasskeyRegistrationToken(undefined, SECRET)).toBeNull();
    expect(readPasskeyRegistrationToken("not-a-token", SECRET)).toBeNull();
  });

  test("is not a sign-in second step", () => {
    const token = signPasskeyRegistrationToken(NOOR, SECRET)!;
    expect(readSecondStepToken(token, { secret: SECRET })).toBeNull();
  });

  test("is not minted without a secret", () => {
    expect(signPasskeyRegistrationToken(NOOR, "")).toBeNull();
  });
});

describe("registration challenge", () => {
  test("round-trips and is not a registration token", () => {
    const token = signRegistrationChallenge(
      { challenge: "abc", userId: NOOR, email: "noor@example.test", newAccount: false },
      SECRET,
    );
    expect(readRegistrationChallenge(token, SECRET)).toEqual({
      challenge: "abc",
      userId: NOOR,
      email: "noor@example.test",
      newAccount: false,
    });
    expect(readPasskeyRegistrationToken(token, SECRET)).toBeNull();
  });

  test("a challenge token without its purpose is refused", () => {
    const earlier = jwt.sign({ challenge: "abc", userId: NOOR, email: "x@example.test" }, SECRET);
    expect(readRegistrationChallenge(earlier, SECRET)).toBeNull();
    expect(readRegistrationChallenge(signPasskeyRegistrationToken(NOOR, SECRET), SECRET)).toBeNull();
  });
});

describe("registrationAccess", () => {
  const none = async () => false;
  const some = async () => true;

  test("no account involved: temporary id flow", async () => {
    expect(
      await registrationAccess({ targetUserId: null, sessionUserId: null, tokenUserId: null, hasActivePasskey: none }),
    ).toEqual({ kind: "new-email" });
    expect(
      await registrationAccess({ targetUserId: null, sessionUserId: SAMI, tokenUserId: null, hasActivePasskey: none }),
    ).toEqual({ kind: "new-email" });
  });

  test("existing account without a session or token: sign in first", async () => {
    expect(
      await registrationAccess({ targetUserId: NOOR, sessionUserId: null, tokenUserId: null, hasActivePasskey: none }),
    ).toEqual({ kind: "refused", status: 401, error: SIGN_IN_TO_ADD_PASSKEY });
  });

  test("the account's own session", async () => {
    expect(
      await registrationAccess({ targetUserId: NOOR, sessionUserId: NOOR, tokenUserId: null, hasActivePasskey: some }),
    ).toEqual({ kind: "account", userId: NOOR, via: "session" });
  });

  test("another account's session or token is refused", async () => {
    for (const input of [
      { sessionUserId: SAMI, tokenUserId: null },
      { sessionUserId: null, tokenUserId: SAMI },
    ]) {
      expect(
        await registrationAccess({ targetUserId: NOOR, ...input, hasActivePasskey: none }),
      ).toEqual({ kind: "refused", status: 403, error: OWN_ACCOUNT_ONLY });
    }
  });

  test("registration token: only while the account has no passkey", async () => {
    expect(
      await registrationAccess({ targetUserId: NOOR, sessionUserId: null, tokenUserId: NOOR, hasActivePasskey: none }),
    ).toEqual({ kind: "account", userId: NOOR, via: "registration-token" });
    expect(
      await registrationAccess({ targetUserId: NOOR, sessionUserId: null, tokenUserId: NOOR, hasActivePasskey: some }),
    ).toEqual({ kind: "refused", status: 403, error: ALREADY_HAS_PASSKEY });
  });
});
