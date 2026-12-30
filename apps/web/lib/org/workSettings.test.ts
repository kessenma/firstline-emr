// The organisation's work settings as the profile reads them (programs groundwork, PRG6):
// today's behaviour by default, the stored keys when they are known, the defaults otherwise.
import { describe, expect, test } from "bun:test";
import { DEFAULT_WORK_SETTINGS } from "@firstline/shared/org";
import type { OrganizationProfileRow } from "@/db/schema";
import { profileFromRow } from "./profile";

const row = (over: Partial<OrganizationProfileRow> = {}) => ({ id: 1, ...over }) as OrganizationProfileRow;

describe("profileFromRow: work settings", () => {
  test("no row (a fresh install) and a row with the column defaults: today's behaviour", () => {
    expect(profileFromRow(null).work).toEqual(DEFAULT_WORK_SETTINGS);
    expect(profileFromRow(row({ workStyle: "missions", missionWord: "mission", cycleStartMonth: 1, timeZone: null })).work).toEqual({
      workStyle: "missions",
      missionWord: "mission",
      cycleStartMonth: 1,
      timeZone: null,
    });
  });

  test("stored keys come through", () => {
    expect(profileFromRow(row({ workStyle: "programs", missionWord: "project", cycleStartMonth: 7, timeZone: "Asia/Gaza" })).work).toEqual({
      workStyle: "programs",
      missionWord: "project",
      cycleStartMonth: 7,
      timeZone: "Asia/Gaza",
    });
  });

  test("a value the lists don't know falls back to the default", () => {
    expect(profileFromRow(row({ workStyle: "seasons", missionWord: "Expedition", cycleStartMonth: 13, timeZone: "Nowhere/Here" })).work).toEqual(
      DEFAULT_WORK_SETTINGS,
    );
  });
});
