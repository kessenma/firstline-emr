// Profile requests: a decided request shows who decided it and their notes, as the phone's
// request details ("Reviewed By", "Review Notes", "No notes"). A waiting one shows a dash.
import { describe, expect, mock, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { reviewedByLine } from "./reviewedBy";

const base = {
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  userId: "aaaaaaaa-0000-4000-8000-000000000002",
  fieldName: "doctorSpecialty",
  currentValue: ["Surgery"],
  requestedValue: ["Anesthesia"],
  userEmail: "pat@example.test",
  userName: "Pat Person",
  requestedAt: "2026-12-01T09:00:00.000Z",
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
};

const approved = {
  ...base,
  status: "approved",
  reviewedByName: "Amira Nasser",
  reviewedByEmail: "amira@example.test",
  reviewedAt: "2026-12-02T10:00:00.000Z",
  reviewNotes: "Licence checked.",
};
const deniedNoNotes = {
  ...base,
  id: "aaaaaaaa-0000-4000-8000-000000000003",
  status: "denied",
  reviewedByEmail: "omar@example.test",
  reviewedAt: "2026-12-03T10:00:00.000Z",
  reviewNotes: null,
};
const pending = { ...base, id: "aaaaaaaa-0000-4000-8000-000000000004", status: "pending" };

describe("who decided a profile request", () => {
  test("name, date and notes of a decided request", () => {
    expect(reviewedByLine(approved)).toEqual({
      by: "Amira Nasser",
      at: "2026-12-02T10:00:00.000Z",
      notes: "Licence checked.",
      hasNotes: true,
    });
  });

  test("falls back to the email, then Unknown; empty notes read No notes", () => {
    expect(reviewedByLine(deniedNoNotes)).toMatchObject({ by: "omar@example.test", notes: "No notes", hasNotes: false });
    expect(reviewedByLine({ status: "approved", reviewedAt: "2026-12-02T10:00:00.000Z", reviewNotes: "  " })).toMatchObject({
      by: "Unknown",
      notes: "No notes",
    });
  });

  test("nothing while it waits, or when no decision time was kept", () => {
    expect(reviewedByLine(pending)).toBeNull();
    expect(reviewedByLine({ status: "approved", reviewedByName: "Amira Nasser" })).toBeNull();
  });
});

let state: Record<string, unknown> = {};
mock.module("./ProfileUpdateRequestsViewModel", () => ({
  useProfileUpdateRequestsViewModel: () => state,
}));

describe("the requests table", () => {
  test("shows the reviewer and notes on decided rows only", async () => {
    const requests = [approved, deniedNoNotes, pending];
    state = {
      requests,
      requestsByStatus: { pending: [pending], approved: [approved], declined: [deniedNoNotes], withdrawn: [], closed: [] },
      isLoading: false,
      searchTerm: "",
      setSearchTerm: () => {},
      filterStatus: "all",
      setFilterStatus: () => {},
      selectedRequest: null,
      setSelectedRequest: () => {},
      handleApprove: () => {},
      handleDeny: () => {},
      handleDelete: () => {},
      formatValue: (v: unknown) => String(v),
      getFieldDisplayName: (f: string) => f,
      refetch: () => {},
      isProcessing: false,
    };
    const { default: View } = await import("./ProfileUpdateRequestsView");
    const html = renderToStaticMarkup(React.createElement(View));
    expect(html).toContain("Reviewed By");
    const cells = html.match(/data-testid="reviewed-by"/g) ?? [];
    expect(cells).toHaveLength(2);
    expect(html).toContain("Amira Nasser");
    expect(html).toContain("Licence checked.");
    expect(html).toContain("omar@example.test");
    expect(html).toContain("No notes");
  });
});
