// Which account a new passkey may go to (lib/passkeyRegistration.ts): the
// challenge token, and the access rule both register routes use (the setup
// token itself: lib/secondStepSetup.test.ts).
import { describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import {
  ALREADY_HAS_PASSKEY,
  OWN_ACCOUNT_ONLY,
  SIGN_IN_TO_ADD_PASSKEY,
  readRegistrationChallenge,
  registrationAccess,
  signRegistrationChallenge,
} from "./passkeyRegistration";
import { readSecondStepSetupToken, signSecondStepSetupToken } from "./secondStepSetup";

const SECRET = "test-secret-for-passkey-registration-0123456789";
const NOOR = "aaaaaaaa-1111-4111-8111-111111111111";
const SAMI = "bbbbbbbb-2222-4222-8222-222222222222";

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
    expect(readSecondStepSetupToken(token, SECRET)).toBeNull();
  });

  test("a challenge token without its purpose is refused", () => {
    const earlier = jwt.sign({ challenge: "abc", userId: NOOR, email: "x@example.test" }, SECRET);
    expect(readRegistrationChallenge(earlier, SECRET)).toBeNull();
    expect(readRegistrationChallenge(signSecondStepSetupToken(NOOR, SECRET), SECRET)).toBeNull();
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

  test("setup token: only while the account has no passkey", async () => {
    expect(
      await registrationAccess({ targetUserId: NOOR, sessionUserId: null, tokenUserId: NOOR, hasActivePasskey: none }),
    ).toEqual({ kind: "account", userId: NOOR, via: "setup-token" });
    expect(
      await registrationAccess({ targetUserId: NOOR, sessionUserId: null, tokenUserId: NOOR, hasActivePasskey: some }),
    ).toEqual({ kind: "refused", status: 403, error: ALREADY_HAS_PASSKEY });
  });
});
