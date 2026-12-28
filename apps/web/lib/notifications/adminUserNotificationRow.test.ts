import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  recipientName,
  toAdminUserNotificationRow,
  type AdminUserNotificationJoin,
} from "./adminUserNotificationRow";

const join: AdminUserNotificationJoin = {
  id: "un-1",
  notificationId: "n-1",
  userId: "u-1",
  read: false,
  message: "Lab results are ready",
  notificationType: "alert",
  subject: null,
  patientId: "p-1",
  redirectTo: null,
  notificationCreatedAt: new Date("2026-12-20T10:30:00.000Z"),
  userEmail: "amira@demo.firstline.local",
  userFirstName: "Amira",
  userLastName: "Haddad",
  userAccountType: "doctor",
};

describe("admin user notification row", () => {
  test("has the shape the admin table reads", () => {
    const row = toAdminUserNotificationRow(join, "Cardiology");
    expect(row).toEqual({
      id: "un-1",
      notificationId: "n-1",
      message: "Lab results are ready",
      type: "alert",
      subject: null,
      read: false,
      createdAt: "2026-12-20T10:30:00.000Z",
      patientId: "p-1",
      redirectTo: null,
      recipient: {
        id: "u-1",
        name: "Amira Haddad",
        email: "amira@demo.firstline.local",
        accountType: "doctor",
      },
      specialty: "Cardiology",
    });
    // The old table read these; the route never sent them.
    expect(row).not.toHaveProperty("methods");
    expect(row).not.toHaveProperty("_id");
    expect(row).not.toHaveProperty("userId");
  });

  test("a missing specialty reads Unknown", () => {
    expect(toAdminUserNotificationRow(join, undefined).specialty).toBe("Unknown");
    expect(toAdminUserNotificationRow(join, "").specialty).toBe("Unknown");
  });

  test("names fall back to the email, never 'null null'", () => {
    expect(recipientName("Amira", "Haddad", "a@x.test")).toBe("Amira Haddad");
    expect(recipientName(" Amira ", "", "a@x.test")).toBe("Amira");
    expect(recipientName(null, null, "a@x.test")).toBe("a@x.test");
    expect(recipientName("", "  ", "a@x.test")).toBe("a@x.test");
  });

  test("a string time passes through", () => {
    const row = toAdminUserNotificationRow(
      { ...join, notificationCreatedAt: "2026-12-21T08:00:00.000Z" },
      "x",
    );
    expect(row.createdAt).toBe("2026-12-21T08:00:00.000Z");
  });

  test("the table renders a row with the recipient's name and email", async () => {
    const { UserNotificationsTable } = await import(
      "@/components/adminDashboard/sections/notifications/AdminUserNotificationsTable"
    );
    const row = toAdminUserNotificationRow(join, "Cardiology");
    const html = renderToStaticMarkup(
      React.createElement(UserNotificationsTable, { notifications: [row] }),
    );
    expect(html).toContain("Lab results are ready");
    expect(html).toContain("Amira Haddad");
    expect(html).toContain("amira@demo.firstline.local");
    expect(html).toContain("Recipient");
    expect(html).not.toContain("Method");
    expect(html).not.toContain("u-1</");
  });
});
