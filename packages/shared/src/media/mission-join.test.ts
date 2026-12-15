import { describe, expect, test } from "bun:test";
import {
  canOpenMissionFiles,
  DEFAULT_MISSION_FILE_ACCESS,
  isMissionFileAccess,
  missionFileAccessOrDefault,
  MISSION_FILES_MEMBERS_ONLY,
  missionJoinRequestResult,
  isMissionOpenToJoin,
} from "./mission-join";

describe("missionJoinRequestResult", () => {
  test("a created request is sent", () => {
    const r = missionJoinRequestResult(201, "1 request(s) submitted");
    expect(r.sent).toBe(true);
    expect(r.text).toBe("Request sent. An admin will review it.");
  });

  test("an earlier request still waiting counts as sent", () => {
    const r = missionJoinRequestResult(
      400,
      "You already have pending requests for all selected missions",
    );
    expect(r.sent).toBe(true);
    expect(r.text).toBe("You already asked to join. An admin will review it.");
  });

  test("a mission that is over can't be joined", () => {
    const r = missionJoinRequestResult(400, "No valid planned or active missions found");
    expect(r.sent).toBe(false);
    expect(r.text).toBe("This mission isn't taking new members.");
  });

  test("already a member: try opening the file again", () => {
    const r = missionJoinRequestResult(
      400,
      "You are already a member of all requested missions",
    );
    expect(r.sent).toBe(false);
    expect(r.text).toBe("You're already a member. Try opening the file again.");
  });

  test("anything else is a plain failure", () => {
    expect(missionJoinRequestResult(500, "Failed to create mission requests")).toEqual({
      sent: false,
      text: "Couldn't send the request. Try again.",
    });
    expect(missionJoinRequestResult(0).sent).toBe(false);
  });

  test("the members-only sentence", () => {
    expect(MISSION_FILES_MEMBERS_ONLY).toBe("Only this mission's members can open its files.");
  });

  test("missions open to join are the planned and active ones (Available Missions)", () => {
    expect(isMissionOpenToJoin("planned")).toBe(true);
    expect(isMissionOpenToJoin("active")).toBe(true);
    expect(isMissionOpenToJoin("completed")).toBe(false);
    expect(isMissionOpenToJoin("archived")).toBe(false);
    expect(isMissionOpenToJoin(null)).toBe(false);
  });
});

describe("canOpenMissionFiles", () => {
  const outsider = { isAdmin: false, isMember: false };

  test("members and admins open every mission's files with either setting", () => {
    for (const access of ["open_missions", "members"] as const) {
      for (const missionStatus of ["planned", "active", "completed", "archived"]) {
        expect(canOpenMissionFiles({ isAdmin: false, isMember: true, missionStatus, access })).toBe(true);
        expect(canOpenMissionFiles({ isAdmin: true, isMember: false, missionStatus, access })).toBe(true);
      }
    }
  });

  test("\"open_missions\": others open planned and active missions' files only", () => {
    const access = "open_missions" as const;
    expect(canOpenMissionFiles({ ...outsider, missionStatus: "planned", access })).toBe(true);
    expect(canOpenMissionFiles({ ...outsider, missionStatus: "active", access })).toBe(true);
    expect(canOpenMissionFiles({ ...outsider, missionStatus: "completed", access })).toBe(false);
  });

  test("\"members\": others open no mission's files", () => {
    const access = "members" as const;
    for (const missionStatus of ["planned", "active", "completed"]) {
      expect(canOpenMissionFiles({ ...outsider, missionStatus, access })).toBe(false);
    }
  });

  test("a missing or unknown setting counts as the default", () => {
    expect(DEFAULT_MISSION_FILE_ACCESS).toBe("open_missions");
    expect(missionFileAccessOrDefault(null)).toBe("open_missions");
    expect(missionFileAccessOrDefault("everyone")).toBe("open_missions");
    expect(missionFileAccessOrDefault("members")).toBe("members");
    expect(isMissionFileAccess("members")).toBe(true);
    expect(isMissionFileAccess("")).toBe(false);
    expect(canOpenMissionFiles({ ...outsider, missionStatus: "active", access: null })).toBe(true);
  });
});
