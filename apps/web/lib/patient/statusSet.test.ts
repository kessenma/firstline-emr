// apps/web/lib/patient/statusSet.test.ts
// The server's status set (lib/patient/statusSet.ts, org-modules D5, D6): which set the
// organization's patients follow, what a create stores, what an update may store, and the
// telehealth triage move. The module readers are swapped for stand-ins in place and put back.
import { afterEach, describe, expect, test } from "bun:test";
import { ALL_PATIENT_STATUSES, SURGICAL_STATUSES, TELEHEALTH_STATUSES } from "@firstline/shared/patient";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { moduleReaders } from "@/lib/modules";
import { patients } from "@/db/schema";
import {
  START_STATUS_REFUSED,
  createStatusDecision,
  patientStatusSet,
  statusAfterPick,
  statusForCreate,
  statusUpdateProblem,
} from "./statusSet";

const real = { ...moduleReaders };
afterEach(() => Object.assign(moduleReaders, real));

function surgery(on: boolean | "throws") {
  moduleReaders.betaFeature = async () => false;
  moduleReaders.betaFeatures = async () => [];
  moduleReaders.switchRows = async () => {
    if (on === "throws") throw new Error("database down");
    return on ? [] : [{ key: "surgery", enabled: false }];
  };
}

describe("the organization's status set", () => {
  test("surgery on (no switch stored): the surgical set, as today", async () => {
    surgery(true);
    expect(await patientStatusSet()).toBe(SURGICAL_STATUSES);
  });

  test("surgery switched off (the Telehealth preset): the telehealth set", async () => {
    surgery(false);
    expect(await patientStatusSet()).toBe(TELEHEALTH_STATUSES);
  });

  test("a failed read keeps the surgical set, so nothing is refused for a hiccup", async () => {
    surgery("throws");
    const quiet = console.error;
    console.error = () => {};
    try {
      expect(await patientStatusSet()).toBe(SURGICAL_STATUSES);
    } finally {
      console.error = quiet;
    }
  });

  test("the database enum holds both sets, in the shared order", () => {
    expect([...patients.status.enumValues]).toEqual([...ALL_PATIENT_STATUSES]);
  });
});

describe("on create", () => {
  test("telehealth: missing or the surgical default becomes New", async () => {
    surgery(false);
    for (const sent of [undefined, null, "", "Pre-Op / Not Cleared"]) {
      expect(await statusForCreate(sent)).toEqual({ ok: true, status: "New" });
    }
    expect(await statusForCreate("Follow-up")).toEqual({ ok: true, status: "Follow-up" });
  });

  test("telehealth: another surgical value is refused with the set named", () => {
    expect(createStatusDecision(TELEHEALTH_STATUSES, "Pre-Op / Cleared")).toEqual({
      ok: false,
      error: "status must be one of: New, In care, Follow-up, Closed",
    });
  });

  test("surgical: today's answers", async () => {
    surgery(true);
    expect(await statusForCreate(undefined)).toEqual({ ok: true, status: "Pre-Op / Not Cleared" });
    expect(await statusForCreate("Pre-Op / Cleared")).toEqual({ ok: true, status: "Pre-Op / Cleared" });
    expect((await statusForCreate("New")).ok).toBe(false);
  });
});

describe("on update", () => {
  test("a value of the set, or the one the patient already has", () => {
    expect(statusUpdateProblem(TELEHEALTH_STATUSES, "Follow-up", "In care", TRIAGE)).toBeNull();
    expect(statusUpdateProblem(TELEHEALTH_STATUSES, "Pre-Op / Cleared", "Pre-Op / Cleared", CLINICIAN)).toBeNull();
    expect(statusUpdateProblem(TELEHEALTH_STATUSES, "Post-Op / Discharged", "In care", TRIAGE)).toBe(
      "status must be one of: New, In care, Follow-up, Closed",
    );
    expect(statusUpdateProblem(SURGICAL_STATUSES, "Closed", "Pre-Op / Cleared", TRIAGE)).not.toBeNull();
  });

  test("telehealth: a clinician can't set a patient back to New; triage can", () => {
    expect(statusUpdateProblem(TELEHEALTH_STATUSES, "New", "In care", CLINICIAN)).toBe(START_STATUS_REFUSED);
    expect(statusUpdateProblem(TELEHEALTH_STATUSES, "New", "New", CLINICIAN)).toBeNull();
    expect(statusUpdateProblem(TELEHEALTH_STATUSES, "New", "In care", TRIAGE)).toBeNull();
  });

  test("surgical: the server keeps today's answer for the start value", () => {
    expect(statusUpdateProblem(SURGICAL_STATUSES, "Pre-Op / Not Cleared", "Pre-Op / Cleared", CLINICIAN)).toBeNull();
  });
});

describe("the telehealth triage move (D6)", () => {
  test("New with a specialty picked becomes In care", () => {
    expect(statusAfterPick(TELEHEALTH_STATUSES, "New", ["Spine"])).toBe("In care");
  });
  test("nothing else moves", () => {
    expect(statusAfterPick(TELEHEALTH_STATUSES, "New", [])).toBeNull();
    expect(statusAfterPick(TELEHEALTH_STATUSES, "New", null)).toBeNull();
    expect(statusAfterPick(TELEHEALTH_STATUSES, "Follow-up", ["Spine"])).toBeNull();
    expect(statusAfterPick(SURGICAL_STATUSES, "Pre-Op / Cleared", ["Spine"])).toBeNull();
  });
});
