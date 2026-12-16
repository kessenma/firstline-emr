import { describe, expect, test } from "bun:test";
import { profilePathAfterRecovery, twoFactorNoticeFromSearch } from "./twoFactorNotice";

describe("profile notice after a recovery code sign-in", () => {
  test("a temporary code leads to setup", () => {
    const path = profilePathAfterRecovery({ setUpAgain: true, remaining: 0 });
    expect(path).toBe("/my-profile?twoFactor=setup");
    expect(twoFactorNoticeFromSearch(path.split("?")[1])?.kind).toBe("setup");
  });

  test("a backup code says how many are left", () => {
    const path = profilePathAfterRecovery({ setUpAgain: false, remaining: 1 });
    const notice = twoFactorNoticeFromSearch("?" + path.split("?")[1]);
    expect(notice?.kind).toBe("backup");
    expect(notice?.text).toContain("You have 1 left.");
    expect(twoFactorNoticeFromSearch("?twoFactor=backup&left=7")?.text).toContain("7 left");
    expect(twoFactorNoticeFromSearch("?twoFactor=backup&left=x")?.text).not.toContain("left.");
  });

  test("anything else shows nothing", () => {
    expect(twoFactorNoticeFromSearch("")).toBeNull();
    expect(twoFactorNoticeFromSearch("?twoFactor=<b>")).toBeNull();
  });
});
