// apps/web/lib/notifications/pushData.test.ts
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rowPushData } from "./pushData";

const ID = "aaaaaaaa-0000-4000-8000-0000000000f3";

describe("push data for a notice with a row", () => {
  test("always carries notificationId and redirectTo, as strings", () => {
    expect(rowPushData({ id: ID, type: "alert" })).toEqual({ type: "alert", notificationId: ID, redirectTo: "" });
    expect(rowPushData({ id: ID, type: "message", redirectTo: "/messages/t1" })).toEqual({
      type: "message",
      notificationId: ID,
      redirectTo: "/messages/t1",
    });
  });

  test("the sender's push type and fields go in, as strings; empty ones are left out", () => {
    const data = rowPushData(
      { id: ID, type: "patient_update", patientId: "p1", redirectTo: "/my-cases" },
      { type: "case_list", kind: "put_on", missionId: "org", count: 3, ok: true, day: undefined, gone: null },
    );
    expect(data).toEqual({
      type: "case_list",
      patientId: "p1",
      kind: "put_on",
      missionId: "org",
      count: "3",
      ok: "true",
      notificationId: ID,
      redirectTo: "/my-cases",
    });
    for (const v of Object.values(data)) expect(typeof v).toBe("string");
  });

  test("an extra field never replaces the row's id or link, and an empty type keeps the row type", () => {
    const data = rowPushData(
      { id: ID, type: "alert", redirectTo: "/patient/p1" },
      { notificationId: "other", redirectTo: "/elsewhere", type: undefined },
    );
    expect(data).toEqual({ type: "alert", notificationId: ID, redirectTo: "/patient/p1" });
  });

  test("NotificationService.send builds its push data here", () => {
    const service = readFileSync(join(import.meta.dir, "..", "NotificationService.ts"), "utf8");
    expect(service).toContain("data: rowPushData(");
  });
});
