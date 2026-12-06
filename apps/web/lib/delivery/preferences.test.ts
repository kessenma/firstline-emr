// apps/web/lib/delivery/preferences.test.ts
// Run: pnpm --filter web test
import { describe, expect, test } from "bun:test";
import { filterByPreferences, type DeliveryPreferences } from "./preferences";

const base: Omit<DeliveryPreferences, "userId"> = {
  pushNotificationsEnabled: true,
  notifyInternalMessages: true,
  notifyPatientMessages: true,
  notifyPatientActions: true,
  notifyCalls: true,
  quietHoursEnabled: false,
  quietHoursStart: null,
  quietHoursEnd: null,
  quietHoursTimezone: null,
};

const user = (
  userId: string,
  overrides: Partial<DeliveryPreferences> = {},
): DeliveryPreferences => ({ ...base, userId, ...overrides });

// 22:00–07:00 in UTC, so the tests don't depend on the machine's time zone.
const overnight = {
  quietHoursEnabled: true,
  quietHoursStart: "22:00",
  quietHoursEnd: "07:00",
  quietHoursTimezone: "UTC",
};
const at = (hhmm: string) => new Date(`2026-12-06T${hhmm}:00Z`);

describe("filterByPreferences", () => {
  test("no settings row means everything on", () => {
    expect(filterByPreferences(["a"], [], "internal_message")).toEqual(["a"]);
  });

  test("keeps the caller's order", () => {
    const settings = [user("a"), user("b"), user("c")];
    expect(filterByPreferences(["c", "a", "b"], settings)).toEqual(["c", "a", "b"]);
  });

  test("master toggle off blocks every category", () => {
    const settings = [user("a", { pushNotificationsEnabled: false })];
    for (const category of [
      undefined,
      "internal_message",
      "patient_message",
      "patient_action",
      "call",
      "missed_call",
    ] as const) {
      expect(filterByPreferences(["a"], settings, category)).toEqual([]);
    }
  });

  test("null toggles count as on", () => {
    const settings = [
      user("a", {
        pushNotificationsEnabled: null,
        notifyInternalMessages: null,
        notifyCalls: null,
      }),
    ];
    expect(filterByPreferences(["a"], settings, "internal_message")).toEqual(["a"]);
    expect(filterByPreferences(["a"], settings, "call")).toEqual(["a"]);
  });

  test.each([
    ["internal_message", "notifyInternalMessages"],
    ["patient_message", "notifyPatientMessages"],
    ["patient_action", "notifyPatientActions"],
    ["call", "notifyCalls"],
    ["missed_call", "notifyCalls"],
  ] as const)("%s is blocked by %s only", (category, toggle) => {
    const settings = [user("off", { [toggle]: false }), user("on")];
    expect(filterByPreferences(["off", "on"], settings, category)).toEqual(["on"]);
    // The same toggle doesn't affect uncategorised notifications.
    expect(filterByPreferences(["off"], settings)).toEqual(["off"]);
  });

  test("quiet hours across midnight", () => {
    const settings = [user("a", overnight)];
    expect(filterByPreferences(["a"], settings, undefined, at("23:30"))).toEqual([]);
    expect(filterByPreferences(["a"], settings, undefined, at("03:00"))).toEqual([]);
    expect(filterByPreferences(["a"], settings, undefined, at("07:00"))).toEqual(["a"]);
    expect(filterByPreferences(["a"], settings, undefined, at("12:00"))).toEqual(["a"]);
  });

  test("a live call rings through quiet hours, a missed-call notice doesn't", () => {
    const settings = [user("a", overnight)];
    expect(filterByPreferences(["a"], settings, "call", at("03:00"))).toEqual(["a"]);
    expect(filterByPreferences(["a"], settings, "missed_call", at("03:00"))).toEqual([]);
  });

  test("a live call still respects the calls toggle during quiet hours", () => {
    const settings = [user("a", { ...overnight, notifyCalls: false })];
    expect(filterByPreferences(["a"], settings, "call", at("03:00"))).toEqual([]);
  });

  test("half-configured quiet hours fail open", () => {
    const settings = [user("a", { ...overnight, quietHoursTimezone: null })];
    expect(filterByPreferences(["a"], settings, undefined, at("03:00"))).toEqual(["a"]);
  });

  test("an invalid time zone fails open", () => {
    const settings = [user("a", { ...overnight, quietHoursTimezone: "Mars/Olympus" })];
    expect(filterByPreferences(["a"], settings, undefined, at("03:00"))).toEqual(["a"]);
  });
});
