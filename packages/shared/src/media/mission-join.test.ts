import { describe, expect, test } from "bun:test";
import {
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
