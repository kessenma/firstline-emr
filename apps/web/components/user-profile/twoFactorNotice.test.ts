import { describe, expect, test } from "bun:test";
import {
  profilePathAfterRecovery,
  setUpAgainProfilePath,
  twoFactorNoticeFromSearch,
} from "./twoFactorNotice";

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

  test("a backup code with days left names the date (D10)", () => {
    const by = "2026-12-19T10:00:00.000Z";
    const path = profilePathAfterRecovery({ kind: "backup", setUpAgain: true, remaining: 9, setUpBy: by });
    expect(path).toBe(`/my-profile?twoFactor=backup&left=9&by=${encodeURIComponent(by)}`);
    const notice = twoFactorNoticeFromSearch("?" + path.split("?")[1], () => "Sat 19");
    expect(notice?.kind).toBe("backup");
    expect(notice?.text).toBe(
      "You signed in with a backup code. You have 9 left. Set up your authenticator app again by Sat 19, and make a new set of codes.",
    );
    expect(twoFactorNoticeFromSearch("?twoFactor=backup&left=2&by=nope")?.text).toContain(
      "If your phone is lost",
    );
  });

  test("a backup code after the days are over goes to setup", () => {
    const path = profilePathAfterRecovery({ kind: "backup", setUpAgain: true, remaining: 3, setUpBy: null });
    expect(path).toBe("/my-profile?twoFactor=again");
    expect(twoFactorNoticeFromSearch("?twoFactor=again")?.text).toStartWith(
      "Set up your authenticator again to go on.",
    );
  });

  test("the banner's link", () => {
    const by = "2026-12-19T10:00:00.000Z";
    expect(setUpAgainProfilePath({ setUpBy: by, overdue: true })).toBe("/my-profile?twoFactor=again");
    const path = setUpAgainProfilePath({ setUpBy: by, overdue: false });
    const notice = twoFactorNoticeFromSearch("?" + path.split("?")[1], () => "Sat 19");
    expect(notice?.kind).toBe("again");
    expect(notice?.text).toStartWith("Set up your authenticator again by Sat 19.");
  });
});
