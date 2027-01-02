// Admin Management: the Start Date column reads adminStartDate (what
// GET /api/admin/GET/existing-admins sends), and an empty list shows an empty state
// instead of a spinner that never stops.
import { describe, expect, mock, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { clinicalDateOr, stripIsolates } from "@firstline/shared/i18n";

let state: Record<string, unknown> = {};
mock.module("./AdminManagementViewModel", () => ({
  useAdminManagementViewModel: () => state,
}));

const base = {
  adminsData: [],
  isLoading: false,
  loadFailed: false,
  searchQuery: "",
  setSearchQuery: () => {},
  searchResults: [],
  handleAddAdmin: async () => {},
  handleRemoveAdmin: async () => {},
  fetchAllAdmins: async () => {},
  searchUsers: async () => {},
};

async function render(over: Record<string, unknown>) {
  state = { ...base, ...over };
  const { default: View } = await import("./AdminManagementView");
  return renderToStaticMarkup(React.createElement(View));
}

/** A row with exactly the keys the route sends. */
const admin = {
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  userId: "aaaaaaaa-0000-4000-8000-000000000002",
  firstName: "Amira",
  lastName: "Nasser",
  email: "amira@example.test",
  adminStartDate: "2026-03-14T09:00:00.000Z",
};

describe("Admin Management list", () => {
  test("Start Date shows the admin start date, not Invalid Date", async () => {
    const html = await render({ adminsData: [admin] });
    expect(html).toContain("Amira");
    expect(html).not.toContain("Invalid Date");
    // Languages branch: the clinical date ("14 Mar 2026", Q12) instead of the device's form.
    const d = new Date(admin.adminStartDate);
    expect(stripIsolates(html)).toContain(stripIsolates(clinicalDateOr(d.toLocaleDateString("en-US"), d)));
  });

  test("an empty list shows the empty state and the Add Admin button, no spinner", async () => {
    const html = await render({ adminsData: [] });
    expect(html).toContain("No admins to show");
    expect(html).toContain("Add Admin");
    expect(html).not.toContain("animate-spin");
  });

  test("while the first load runs it shows the spinner", async () => {
    const html = await render({ adminsData: [], isLoading: true });
    expect(html).toContain("animate-spin");
  });

  test("a failed load says so instead of spinning", async () => {
    const html = await render({ adminsData: [], loadFailed: true });
    expect(html).toContain("load the admin list");
    expect(html).not.toContain("animate-spin");
  });
});
