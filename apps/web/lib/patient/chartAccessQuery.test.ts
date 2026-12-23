// Reading the chart access record: filters from the query string, rows, CSV, and where a
// request comes from. The database side: chartAccess.db.test.ts.
import { describe, expect, test } from "bun:test";
import {
  CHART_ACCESS_CSV_HEADER,
  chartAccessCsv,
  parseChartAccessFilters,
  toRecordRow,
} from "./chartAccessQuery";
import { requestSource } from "./chartAccessRecord";

const U = "11111111-1111-4111-8111-111111111111";
const P = "22222222-2222-4222-8222-222222222222";

describe("chart access record: filters", () => {
  test("keeps well-formed values and drops the rest", () => {
    const f = parseChartAccessFilters(
      new URLSearchParams({
        userId: U,
        patientId: "not-a-uuid",
        patient: " Barakat ",
        from: "2026-12-01T00:00:00.000Z",
        to: "garbage",
        action: "look",
      }),
    );
    expect(f.userId).toBe(U);
    expect(f.patientId).toBeNull();
    expect(f.patientName).toBe("Barakat");
    expect(f.from?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(f.to).toBeNull();
    expect(f.action).toBe("look");
    // One letter is too little to search by; an unknown action is ignored.
    const g = parseChartAccessFilters(new URLSearchParams({ patient: "B", action: "read" }));
    expect(g.patientName).toBeNull();
    expect(g.action).toBeNull();
  });
});

describe("chart access record: rows and CSV", () => {
  const raw = {
    id: "r1",
    occurredAt: new Date("2026-12-21T09:00:00Z"),
    recordedAt: new Date("2026-12-21T09:05:00Z"),
    action: "look",
    source: "phone",
    reason: 'Covering for Dr. A, "urgent"',
    userId: U,
    userFirstName: "James",
    userLastName: "Okafor",
    userEmail: "james@example.org",
    patientId: P,
    patientFirstName: "Layla",
    patientLastName: "Barakat",
  };

  test("patients show as initials; a deleted patient or account shows as missing", () => {
    const row = toRecordRow(raw);
    expect(row.patient).toEqual({ id: P, displayName: "L.B." });
    expect(row.user).toEqual({ id: U, name: "James Okafor", email: "james@example.org" });
    const gone = toRecordRow({
      ...raw,
      patientFirstName: null,
      patientLastName: null,
      userFirstName: null,
      userLastName: null,
      userEmail: null,
    });
    expect(gone.patient.displayName).toBeNull();
    expect(gone.user.name).toBeNull();
  });

  test("the CSV quotes what needs quoting and defuses formulas", () => {
    const csv = chartAccessCsv([
      toRecordRow(raw),
      toRecordRow({ ...raw, id: "r2", reason: "=HYPERLINK(\"x\")", action: "open", source: "web" }),
    ]);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe(CHART_ACCESS_CSV_HEADER.join(","));
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"Covering for Dr. A, ""urgent"""');
    expect(lines[1]).toContain("Started a 24-hour look");
    expect(lines[1]).toContain("L.B.");
    expect(lines[1]).not.toContain("Layla");
    expect(lines[2]).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe("where a request comes from", () => {
  test("a Bearer token is the phone, a cookie the web", () => {
    expect(requestSource(new Request("http://x", { headers: { authorization: "Bearer abc" } }))).toBe("phone");
    expect(requestSource(new Request("http://x", { headers: { cookie: "a=b" } }))).toBe("web");
  });
});
