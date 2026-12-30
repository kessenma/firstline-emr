// The account-type tabs as the two lists draw them: All, Clinicians, Triage with counts, the
// open tab pressed, and the denied list's tabs fed by the route's counts.
import { describe, expect, mock, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TRIAGE } from "@firstline/shared/user";

let denied: Record<string, unknown> = {};
mock.module("../sections/denied-users/DeniedDoctorsTriageEvacViewModel", () => ({
  useDeniedDoctorsAndTriageViewModel: () => denied,
}));

function tabs(html: string) {
  return [...html.matchAll(/data-account-tab="(\w+)"[^>]*>([^<]+)(?:<span[^>]*>(\d+)<\/span>)?/g)].map((m) => ({
    tab: m[1],
    label: m[2],
    count: m[3],
  }));
}

describe("account-type tabs", () => {
  test("labels, counts and the pressed tab", async () => {
    const { AccountTabs } = await import("./AccountTabs");
    const html = renderToStaticMarkup(
      React.createElement(AccountTabs, {
        value: "triage",
        onChange: () => {},
        counts: { all: 5, clinicians: 2, triage: 3 },
        label: "Show existing users",
      }),
    );
    expect(tabs(html)).toEqual([
      { tab: "all", label: "All", count: "5" },
      { tab: "clinicians", label: "Clinicians", count: "2" },
      { tab: "triage", label: "Triage", count: "3" },
    ]);
    expect(html).toContain('aria-label="Show existing users"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*data-account-tab="triage"/);
  });

  test("no counts yet: labels only", async () => {
    const { AccountTabs } = await import("./AccountTabs");
    const html = renderToStaticMarkup(
      React.createElement(AccountTabs, { value: "all", onChange: () => {}, label: "x" }),
    );
    expect(tabs(html).map((t) => t.count)).toEqual([undefined, undefined, undefined]);
  });

  test("denied users show the route's counts and say which tab is empty", async () => {
    denied = {
      deniedUsers: [],
      accountTab: "triage",
      setAccountTab: () => {},
      tabCounts: { all: 4, clinicians: 4, triage: 0 },
      loadingDeniedUsers: false,
      hasMoreDeniedUsers: false,
      nextDeniedUsers: () => {},
      selectedUsers: [],
      handleCheckboxChange: () => {},
      handleReApproveUsers: () => {},
      isCountryVisible: false,
      isDoctorSpecialtyVisible: false,
      toggleCountryVisibility: () => {},
      toggleDoctorSpecialtyVisibility: () => {},
    };
    const { default: View } = await import("../sections/denied-users/DeniedDoctorsTriageEvacView");
    const html = renderToStaticMarkup(React.createElement(View));
    expect(tabs(html).map((t) => [t.label, t.count])).toEqual([
      ["All", "4"],
      ["Clinicians", "4"],
      [TRIAGE, "0"],
    ]);
    expect(html).toContain("No triage accounts in this list.");
  });
});
