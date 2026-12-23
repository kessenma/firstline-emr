// apps/web/app/api/telegram-intake-form/[token]/intakeMission.test.ts
import { describe, expect, test } from "bun:test";
import { intakeMissionTag } from "./intakeMission";

const active = { id: "mission-intake", defaultIntakeHospital: "Al-Amal Field Hospital" };

describe("intakeMissionTag", () => {
  test("a patient without a mission joins the active intake mission and its hospital", () => {
    expect(intakeMissionTag(null, active)).toEqual({ missionId: "mission-intake", hospital: "Al-Amal Field Hospital" });
    expect(intakeMissionTag(undefined, { id: "m2", defaultIntakeHospital: null })).toEqual({ missionId: "m2" });
  });

  test("a patient who already has a mission keeps it (a portal mission keeps them on the portal)", () => {
    expect(intakeMissionTag("mission-portal", active)).toEqual({});
  });

  test("no active intake mission: nothing changes", () => {
    expect(intakeMissionTag(null, null)).toEqual({});
  });
});
