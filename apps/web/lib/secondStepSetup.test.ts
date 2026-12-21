// The setup token for a second sign-in step (lib/secondStepSetup.ts) and the
// access rule the passkey and authenticator setup routes share.
import { describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import {
  SECOND_STEP_SETUP_PURPOSE,
  readSecondStepSetupToken,
  secondStepSetupAccess,
  signSecondStepSetupToken,
} from "./secondStepSetup";
import { readSecondStepToken } from "./secondStepToken";

const SECRET = "test-secret-for-second-step-setup-0123456789";
const NOOR = "aaaaaaaa-1111-4111-8111-111111111111";
const SAMI = "bbbbbbbb-2222-4222-8222-222222222222";

describe("setup token", () => {
  test("names the account it was issued for", () => {
    const token = signSecondStepSetupToken(NOOR, SECRET)!;
    expect(readSecondStepSetupToken(token, SECRET)).toBe(NOOR);
  });

  test("lasts ten minutes", () => {
    const token = signSecondStepSetupToken(NOOR, SECRET)!;
    const claims = jwt.decode(token) as { iat: number; exp: number };
    expect(claims.exp - claims.iat).toBe(600);
  });

  test("a token issued before the rename (passkey registration) still counts", () => {
    const earlier = jwt.sign({ userId: NOOR, purpose: "passkey_registration" }, SECRET, {
      expiresIn: 600,
    });
    expect(readSecondStepSetupToken(earlier, SECRET)).toBe(NOOR);
  });

  test("is refused with another secret, expired, or for another purpose", () => {
    const token = signSecondStepSetupToken(NOOR, SECRET)!;
    expect(readSecondStepSetupToken(token, "another-secret-0123456789")).toBeNull();
    const old = jwt.sign(
      { userId: NOOR, purpose: SECOND_STEP_SETUP_PURPOSE, iat: 1000 },
      SECRET,
      { expiresIn: 600 },
    );
    expect(readSecondStepSetupToken(old, SECRET)).toBeNull();
    for (const purpose of [undefined, "2fa_login", "totp_setup", "api_session"]) {
      expect(readSecondStepSetupToken(jwt.sign({ userId: NOOR, purpose }, SECRET), SECRET)).toBeNull();
    }
    expect(readSecondStepSetupToken(undefined, SECRET)).toBeNull();
    expect(readSecondStepSetupToken("not-a-token", SECRET)).toBeNull();
  });

  test("is not a sign-in second step", () => {
    const token = signSecondStepSetupToken(NOOR, SECRET)!;
    expect(readSecondStepToken(token, { secret: SECRET })).toBeNull();
  });

  test("is not minted without a secret", () => {
    expect(signSecondStepSetupToken(NOOR, "")).toBeNull();
  });
});

describe("secondStepSetupAccess", () => {
  const messages = { signIn: "sign in", ownAccountOnly: "own only", alreadySetUp: "already" };
  const none = async () => false;
  const some = async () => true;
  const access = (input: {
    targetUserId: string | null;
    sessionUserId: string | null;
    tokenUserId: string | null;
    hasActive?: (id: string) => Promise<boolean>;
  }) => secondStepSetupAccess({ hasActive: none, messages, ...input });

  test("no account involved: signup flow", async () => {
    expect(await access({ targetUserId: null, sessionUserId: null, tokenUserId: null })).toEqual({
      kind: "new-email",
    });
  });

  test("existing account without a session or token: sign in first", async () => {
    expect(await access({ targetUserId: NOOR, sessionUserId: null, tokenUserId: null })).toEqual({
      kind: "refused",
      status: 401,
      error: "sign in",
    });
  });

  test("own session, even when the account already has this kind of step", async () => {
    expect(
      await access({ targetUserId: NOOR, sessionUserId: NOOR, tokenUserId: null, hasActive: some }),
    ).toEqual({ kind: "account", userId: NOOR, via: "session" });
  });

  test("another account's session or token is refused", async () => {
    for (const input of [
      { sessionUserId: SAMI, tokenUserId: null },
      { sessionUserId: null, tokenUserId: SAMI },
    ]) {
      expect(await access({ targetUserId: NOOR, ...input })).toEqual({
        kind: "refused",
        status: 403,
        error: "own only",
      });
    }
  });

  test("setup token: only while the account has none of this kind", async () => {
    expect(await access({ targetUserId: NOOR, sessionUserId: null, tokenUserId: NOOR })).toEqual({
      kind: "account",
      userId: NOOR,
      via: "setup-token",
    });
    expect(
      await access({ targetUserId: NOOR, sessionUserId: null, tokenUserId: NOOR, hasActive: some }),
    ).toEqual({ kind: "refused", status: 403, error: "already" });
  });
});
