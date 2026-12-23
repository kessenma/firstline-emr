// apps/web/lib/delivery/templates.test.ts
// The privacy promise of the detail levels: below "full", a Telegram notice
// never carries the notification's body, and carries its title only for kinds
// whose titles we write and never mention a patient.
import { describe, expect, test } from "bun:test";
import {
  renderStaffBotCoalesced,
  renderStaffBotNotice,
  STAFF_BOT_TEMPLATES,
} from "@firstline/shared/staff-bot";
import { notificationTypeEnum } from "@/db/schema/notifications";

// Title and body as a careless sender might write them.
const PATIENT = "Fatima Al-Sayed";
const title = `New case: ${PATIENT}`;
const body = `${PATIENT}, 34, from Gaza, needs ortho review. DOB 1990-01-01.`;

/** Kinds that may show their title in standard (no patient ever in it). */
const SAFE_TITLE_KEYS = new Set([
  "mission_updated",
  "mission_deleted",
  "mission_member_added",
  "mission_member_removed",
  "mission_request_review",
  "new_user_signup",
  "profile_update_request",
  "system_notification",
  "two_factor_reset_request",
  "two_factor_reset_decided",
]);

const CATEGORIES = ["internal_message", "patient_message", "patient_action", "call", "missed_call"];

describe("staff bot templates", () => {
  test("every notification type and category has its own template", () => {
    for (const key of [...notificationTypeEnum.enumValues, ...CATEGORIES]) {
      expect(STAFF_BOT_TEMPLATES[key], key).toBeDefined();
    }
  });

  for (const key of [...Object.keys(STAFF_BOT_TEMPLATES), "some_future_kind"]) {
    test(`${key}: minimal and standard keep patient details out`, () => {
      const minimal = renderStaffBotNotice({ key, level: "minimal", title, body, senderName: "Dr. Amira" });
      expect(minimal).not.toContain(PATIENT);
      expect(minimal).not.toContain("Dr. Amira");

      const standard = renderStaffBotNotice({ key, level: "standard", title, body, senderName: "Dr. Amira" });
      if (key === "admin_notification") return; // admin-written, shown on purpose
      if (SAFE_TITLE_KEYS.has(key)) {
        expect(standard).not.toContain("Gaza");
        return;
      }
      expect(standard).not.toContain(PATIENT);
    });
  }

  test("patient messages never name anyone below full", () => {
    for (const level of ["minimal", "standard"] as const) {
      expect(
        renderStaffBotNotice({ key: "patient_message", level, title, body, senderName: "Dr. Amira" }),
      ).toBe("New patient message");
    }
  });

  test("standard names the colleague", () => {
    expect(
      renderStaffBotNotice({ key: "internal_message", level: "standard", title, body, senderName: "Dr. Amira" }),
    ).toBe("New message from Dr. Amira");
  });

  test("full is the push text", () => {
    expect(renderStaffBotNotice({ key: "internal_message", level: "full", title: "Dr. Amira", body: "See you at 3" })).toBe(
      "Dr. Amira\nSee you at 3",
    );
    expect(renderStaffBotNotice({ key: "x", level: "full", title: "Same", body: "Same" })).toBe("Same");
  });

  test("announcements: generic at minimal, the message itself above", () => {
    const i = { key: "admin_notification", title: "Alert Notification", body: "Theatre 2 is closed" };
    expect(renderStaffBotNotice({ ...i, level: "minimal" })).toBe("New announcement from your admin team");
    expect(renderStaffBotNotice({ ...i, level: "standard" })).toBe("Theatre 2 is closed");
  });
});

describe("folded notices", () => {
  const i = { key: "internal_message", title, body, senderName: "Dr. Amira", count: 3 };
  test("minimal and standard keep the message out", () => {
    expect(renderStaffBotCoalesced({ ...i, level: "minimal" })).toBe("3 new messages");
    const standard = renderStaffBotCoalesced({ ...i, level: "standard" });
    expect(standard).toBe("3 new messages, the latest from Dr. Amira");
    expect(standard).not.toContain(PATIENT);
  });
  test("full shows the latest", () => {
    expect(renderStaffBotCoalesced({ ...i, level: "full", title: "Ward 3", body: "See you at 3" })).toBe(
      "Ward 3\n3 new messages. Latest: See you at 3",
    );
  });
});
