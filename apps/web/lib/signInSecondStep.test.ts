import { describe, expect, test } from "bun:test";
import {
  secondStepEnforced,
  secondStepMethods,
  secondStepRequired,
  secondStepSkippedInDev,
} from "./signInSecondStep";

const none = { hasTotp: false, hasPasskey: false, hasTelegram: false };

describe("secondStepRequired", () => {
  test("an authenticator app is always asked for", () => {
    expect(secondStepRequired({ ...none, hasTotp: true }, false)).toBe(true);
    expect(secondStepRequired({ ...none, hasTotp: true }, true)).toBe(true);
  });

  test("passkeys and Telegram approval follow the sign-in path's setting", () => {
    expect(secondStepRequired({ ...none, hasPasskey: true }, false)).toBe(false);
    expect(secondStepRequired({ ...none, hasPasskey: true }, true)).toBe(true);
    expect(secondStepRequired({ ...none, hasTelegram: true }, false)).toBe(false);
    expect(secondStepRequired({ ...none, hasTelegram: true }, true)).toBe(true);
  });

  test("an account with no second step is not asked", () => {
    expect(secondStepRequired(none, true)).toBe(false);
    expect(secondStepRequired(none, false)).toBe(false);
  });

  test("an administrator's temporary code waiting is always asked for", () => {
    expect(secondStepRequired({ ...none, hasPendingReset: true }, false)).toBe(true);
    expect(secondStepRequired({ ...none, hasPendingReset: true }, true)).toBe(true);
  });

  test("backup codes alone don't add a second step", () => {
    expect(secondStepRequired({ ...none, hasRecoveryCode: true }, false)).toBe(false);
  });

  test("after a backup code sign-in (D10, Q6) the second step is still asked; setup comes after it", () => {
    // The days to set up again don't change who is asked: an account that
    // still has its (lost) authenticator signs in with another backup code,
    // and lib/setUpAgain.ts then sends it to setup (setUpAgain, no setUpBy).
    const lostPhone = { ...none, hasTotp: true, hasRecoveryCode: true };
    expect(secondStepRequired(lostPhone, false)).toBe(true);
    expect(secondStepMethods(lostPhone)).toEqual(["totp", "recovery"]);
  });
});

describe("secondStepMethods", () => {
  test("lists what the account has, Telegram first", () => {
    expect(secondStepMethods({ hasTotp: true, hasPasskey: true, hasTelegram: true })).toEqual([
      "telegram",
      "totp",
      "passkey",
    ]);
    expect(secondStepMethods({ ...none, hasTotp: true })).toEqual(["totp"]);
  });

  test("offers a recovery code last when the account has one", () => {
    expect(secondStepMethods({ ...none, hasTotp: true, hasRecoveryCode: true })).toEqual([
      "totp",
      "recovery",
    ]);
    expect(secondStepMethods({ ...none, hasPendingReset: true })).toEqual(["recovery"]);
  });
});

describe("settings", () => {
  test("REQUIRE_2FA_LOGIN turns enforcement on, SKIP_2FA_IN_DEV off", () => {
    expect(secondStepEnforced({ REQUIRE_2FA_LOGIN: "true" } as NodeJS.ProcessEnv)).toBe(true);
    expect(secondStepEnforced({} as NodeJS.ProcessEnv)).toBe(false);
    expect(
      secondStepEnforced({ REQUIRE_2FA_LOGIN: "true", SKIP_2FA_IN_DEV: "true" } as NodeJS.ProcessEnv),
    ).toBe(false);
    expect(
      secondStepEnforced({ REQUIRE_2FA_LOGIN: "true", NODE_ENV: "development" } as NodeJS.ProcessEnv),
    ).toBe(false);
    expect(
      secondStepEnforced({
        REQUIRE_2FA_LOGIN: "true",
        NODE_ENV: "development",
        SKIP_2FA_IN_DEV: "false",
      } as NodeJS.ProcessEnv),
    ).toBe(true);
  });

  test("SKIP_2FA_IN_DEV defaults on in development only", () => {
    expect(secondStepSkippedInDev({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toBe(true);
    expect(secondStepSkippedInDev({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe(false);
    expect(secondStepSkippedInDev({ SKIP_2FA_IN_DEV: "true" } as NodeJS.ProcessEnv)).toBe(true);
  });
});
