import { describe, expect, test } from "bun:test";
import {
  canOpenChart,
  chartAccessFor,
  dashboardRowView,
  isDashboardOnlyUpdate,
  isRefusedSpecialtyChange,
  type ChartFacts,
  type ChartViewer,
} from "./chartAccess";

const doctor = (over: Partial<ChartViewer> = {}): ChartViewer => ({
  userId: "u-doc",
  email: "doc@example.test",
  accountType: "Doctor",
  isAdmin: false,
  doctorSpecialty: ["Orthopedics"],
  ...over,
});

const facts = (over: Partial<ChartFacts> = {}): ChartFacts => ({
  specialties: ["Cardiology"],
  careTeam: [],
  careTeamUserIds: [],
  ...over,
});

describe("chart access rule", () => {
  test("non-doctor accounts open every chart", () => {
    for (const accountType of ["Triage", "Coordinator", "Evac", "Admin", null]) {
      expect(canOpenChart(doctor({ accountType }), facts())).toBe(true);
    }
  });

  test("a doctor in the patient's specialty opens the chart (case and spaces ignored)", () => {
    expect(canOpenChart(doctor({ doctorSpecialty: [" cardiology "] }), facts())).toBe(true);
  });

  test("a doctor on the care team (JSON, by email or id) opens the chart", () => {
    expect(
      canOpenChart(doctor(), facts({ careTeam: [{ email: "DOC@example.test", role: "surgeon" }] })),
    ).toBe(true);
    expect(canOpenChart(doctor(), facts({ careTeam: [{ userId: "u-doc" }] }))).toBe(true);
  });

  test("an active patient_care_team row counts even before the JSON copy has it", () => {
    expect(canOpenChart(doctor(), facts({ careTeamUserIds: ["u-doc"] }))).toBe(true);
  });

  test("admins open every chart", () => {
    expect(canOpenChart(doctor({ isAdmin: true }), facts())).toBe(true);
  });

  test("a doctor outside the specialty and the team gets the screens' join message", () => {
    const result = chartAccessFor(doctor(), facts({ careTeamUserIds: ["someone-else"] }));
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("specialty-mismatch");
    expect(result.message).toContain("Join their care team");
  });

  test("a doctor with no specialty and a patient with none is refused", () => {
    expect(canOpenChart(doctor({ doctorSpecialty: [] }), facts({ specialties: [] }))).toBe(false);
    expect(canOpenChart(doctor({ doctorSpecialty: null }), facts({ specialties: null }))).toBe(false);
  });
});

describe("dashboard-only patient updates", () => {
  test("list-row fields alone are dashboard edits", () => {
    expect(isDashboardOnlyUpdate({ priority: "High" })).toBe(true);
    expect(isDashboardOnlyUpdate({ status: "Pre-Op / Cleared", triagedBy: "x" })).toBe(true);
    expect(isDashboardOnlyUpdate({ dashboardNotes: "n", updatedAt: "2026-01-01" })).toBe(true);
    expect(isDashboardOnlyUpdate({ specialties: ["Cardiology"], id: "p" })).toBe(true);
  });

  test("any chart field makes it a chart edit", () => {
    expect(isDashboardOnlyUpdate({ priority: "High", diagnosis: "x" })).toBe(false);
    expect(isDashboardOnlyUpdate({ rxOrderId: "r", updatedRxOrder: {} })).toBe(false);
    expect(isDashboardOnlyUpdate({ firstName: "A" })).toBe(false);
  });

  test("empty, bookkeeping-only and non-object bodies are chart edits", () => {
    expect(isDashboardOnlyUpdate({})).toBe(false);
    expect(isDashboardOnlyUpdate({ id: "p", updatedAt: "x" })).toBe(false);
    expect(isDashboardOnlyUpdate(null)).toBe(false);
    expect(isDashboardOnlyUpdate([{ priority: "High" }])).toBe(false);
    expect(isDashboardOnlyUpdate("priority")).toBe(false);
  });

  test("the row view keeps the dashboard row's fields and drops the rest", () => {
    const view = dashboardRowView({
      id: "p",
      priority: "High",
      status: "Pre-Op / Cleared",
      specialties: ["Cardiology"],
      hospital: "Made-up Hospital",
      allergies: "Made-up allergy",
      pmhx: "Made-up history",
      phone: { countryCode: "+1", phoneNumber: "5550100" },
    });
    expect(view).toEqual({
      id: "p",
      priority: "High",
      status: "Pre-Op / Cleared",
      specialties: ["Cardiology"],
      hospital: "Made-up Hospital",
    });
  });
});

describe("specialty changes", () => {
  test("only triage, coordinators and admins change specialties", () => {
    for (const accountType of ["Triage", "Coordinator", "Admin"]) {
      expect(isRefusedSpecialtyChange({ accountType }, ["Cardiology"], ["Orthopedics"])).toBe(false);
    }
    expect(
      isRefusedSpecialtyChange({ accountType: "Doctor", isAdmin: true }, ["Cardiology"], ["Orthopedics"]),
    ).toBe(false);
    for (const accountType of ["Doctor", "Nurse", "Evac", null]) {
      expect(isRefusedSpecialtyChange({ accountType }, ["Cardiology"], ["Orthopedics"])).toBe(true);
    }
  });

  test("the same specialties sent back (any order, blanks ignored) are not a change", () => {
    const doctorViewer = { accountType: "Doctor" };
    expect(isRefusedSpecialtyChange(doctorViewer, ["A", "B"], ["B", "A", " "])).toBe(false);
    expect(isRefusedSpecialtyChange(doctorViewer, null, [])).toBe(false);
    expect(isRefusedSpecialtyChange(doctorViewer, ["A"], undefined)).toBe(false);
    expect(isRefusedSpecialtyChange(doctorViewer, ["A"], [])).toBe(true);
  });
});
