// apps/web/components/patient-portal/conversationState.test.ts
import { describe, expect, test } from "bun:test";
import type { PortalMessage } from "@firstline/shared/patient-portal";
import {
  countNew,
  dayLabel,
  initialsOf,
  isUnread,
  localDay,
  mergeMessages,
  newestAt,
  newestFromCareTeam,
  withDays,
} from "./conversationState";

function msg(id: string, at: string, from: PortalMessage["from"] = "care_team"): PortalMessage {
  return { id, at, from, senderName: from === "me" ? null : "Nurse Omar Saleh", type: "text", text: id, translatedText: null, mediaKey: null, via: null };
}

describe("merging pages and polls", () => {
  test("by id, oldest first, a later copy wins", () => {
    const a = msg("a", "2026-12-20T10:00:00.000Z");
    const b = msg("b", "2026-12-20T11:00:00.000Z");
    const b2 = { ...b, text: "edited" };
    const c = msg("c", "2026-12-20T09:00:00.000Z");
    const merged = mergeMessages([a, b], [b2, c]);
    expect(merged.map((m) => m.id)).toEqual(["c", "a", "b"]);
    expect(merged[2]!.text).toBe("edited");
  });

  test("the same instant orders by id, so the list doesn't jump", () => {
    const at = "2026-12-20T10:00:00.000Z";
    expect(mergeMessages([msg("z", at)], [msg("y", at)]).map((m) => m.id)).toEqual(["y", "z"]);
  });

  test("countNew and newestAt", () => {
    const a = msg("a", "2026-12-20T10:00:00.000Z");
    expect(countNew([a], [a, msg("b", "2026-12-20T11:00:00.000Z")])).toBe(1);
    expect(countNew([a], [a])).toBe(0);
    expect(newestAt([a, msg("b", "2026-12-20T11:00:00.000Z")])).toBe("2026-12-20T11:00:00.000Z");
    expect(newestAt([])).toBeNull();
  });
});

describe("days", () => {
  test("a separator before each new day", () => {
    const list = withDays([
      msg("a", new Date(2026, 11, 19, 9).toISOString()),
      msg("b", new Date(2026, 11, 19, 18).toISOString()),
      msg("c", new Date(2026, 11, 20, 8).toISOString()),
    ]);
    expect(list.map((x) => (x.kind === "day" ? `day ${x.day}` : x.message.id))).toEqual([
      "day 2026-12-19",
      "a",
      "b",
      "day 2026-12-20",
      "c",
    ]);
  });

  test("today, yesterday, else the date", () => {
    const now = new Date(2026, 11, 20, 12);
    expect(dayLabel(localDay(now), now)).toEqual({ kind: "today" });
    expect(dayLabel("2026-12-19", now)).toEqual({ kind: "yesterday" });
    const older = dayLabel("2026-12-01", now);
    expect(older.kind).toBe("date");
    if (older.kind === "date") expect(localDay(older.date)).toBe("2026-12-01");
    // Across a year end.
    expect(dayLabel("2026-12-31", new Date(2027, 0, 1, 8))).toEqual({ kind: "yesterday" });
  });
});

describe("read marker", () => {
  test("the newest care-team message, not the patient's own", () => {
    const list = [msg("a", "2026-12-20T10:00:00.000Z"), msg("b", "2026-12-20T11:00:00.000Z", "me")];
    expect(newestFromCareTeam(list)?.id).toBe("a");
    expect(newestFromCareTeam([msg("b", "2026-12-20T11:00:00.000Z", "me")])).toBeNull();
  });

  test("unread after the marker", () => {
    expect(isUnread("2026-12-20T10:00:00.000Z", null)).toBe(true);
    expect(isUnread("2026-12-20T10:00:00.000Z", "2026-12-20T10:00:00.000Z")).toBe(false);
    expect(isUnread("2026-12-20T10:00:01.000Z", "2026-12-20T10:00:00.000Z")).toBe(true);
  });
});

describe("initialsOf", () => {
  test("names as stored", () => {
    expect(initialsOf("Dr. Lena Brandt")).toBe("LB");
    expect(initialsOf("Nurse Omar Saleh")).toBe("OS");
    expect(initialsOf("amira")).toBe("A");
    expect(initialsOf("عمر صالح")).toBe("عص");
    expect(initialsOf(null)).toBe("?");
    expect(initialsOf("  ")).toBe("?");
  });
});
