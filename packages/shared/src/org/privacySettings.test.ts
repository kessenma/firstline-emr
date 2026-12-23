import { describe, expect, test } from "bun:test";
import {
  DEFAULT_PRIVACY_SETTINGS,
  PUSH_DETAIL_LEVELS,
  PUSH_DETAIL_TEXT,
  isPushDetailLevel,
  pushDetailLevelOr,
  validatePrivacySettings,
} from "./privacySettings";
import type { StaffBotDetailLevel } from "../staff-bot/messages";

describe("organisation privacy settings", () => {
  test("defaults: minimal push, screenshots blocked, admins only delete", () => {
    expect(DEFAULT_PRIVACY_SETTINGS).toEqual({
      pushDetailLevel: "minimal",
      blockScreenshots: true,
      leadsDeletePatients: false,
    });
  });

  test("push levels are the staff bot's levels", () => {
    const asBot: StaffBotDetailLevel[] = [...PUSH_DETAIL_LEVELS];
    expect(asBot).toEqual(["minimal", "standard", "full"]);
    for (const level of PUSH_DETAIL_LEVELS) expect(PUSH_DETAIL_TEXT[level].label.length).toBeGreaterThan(0);
    expect(isPushDetailLevel("full")).toBe(true);
    expect(isPushDetailLevel("everything")).toBe(false);
    expect(pushDetailLevelOr(undefined)).toBe("minimal");
    expect(pushDetailLevelOr("standard")).toBe("standard");
  });

  test("validation keeps only the keys sent", () => {
    expect(validatePrivacySettings({ blockScreenshots: false })).toEqual({
      patch: { blockScreenshots: false },
      errors: {},
    });
    expect(validatePrivacySettings({ pushDetailLevel: "full", leadsDeletePatients: true }).patch).toEqual({
      pushDetailLevel: "full",
      leadsDeletePatients: true,
    });
  });

  test("validation refuses wrong values and empty bodies", () => {
    expect(validatePrivacySettings({ pushDetailLevel: "all" }).errors.pushDetailLevel).toBeDefined();
    expect(validatePrivacySettings({ blockScreenshots: "no" }).errors.blockScreenshots).toBeDefined();
    expect(validatePrivacySettings({}).errors.body).toBe("Nothing to change.");
    expect(validatePrivacySettings(null).errors.body).toBe("Expected an object.");
    expect(validatePrivacySettings([]).errors.body).toBe("Expected an object.");
  });
});
