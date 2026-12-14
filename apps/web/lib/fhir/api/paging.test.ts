import { describe, expect, test } from "bun:test";
import {
  boundsEmpty,
  boundsWindow,
  combineBounds,
  dateValueRange,
  decodeCursor,
  encodeCursor,
  lastUpdatedBounds,
  queryHash,
  searchsetBundle,
  searchUrl,
  withinBounds,
} from "./paging";

const T = (iso: string) => Date.parse(iso);

describe("dateValueRange: the range a search value covers, by precision", () => {
  test("year, month, day (UTC)", () => {
    expect(dateValueRange("2026")).toEqual({ start: T("2026-01-01T00:00:00Z"), end: T("2027-01-01T00:00:00Z") });
    expect(dateValueRange("2026-02")).toEqual({ start: T("2026-02-01T00:00:00Z"), end: T("2026-03-01T00:00:00Z") });
    expect(dateValueRange("2026-12-31")).toEqual({ start: T("2026-12-31T00:00:00Z"), end: T("2027-01-01T00:00:00Z") });
  });
  test("minute, second, fractions, with zones", () => {
    expect(dateValueRange("2026-12-01T10:00Z")).toEqual({ start: T("2026-12-01T10:00:00Z"), end: T("2026-12-01T10:01:00Z") });
    expect(dateValueRange("2026-12-01T10:00:05+02:00")).toEqual({ start: T("2026-12-01T08:00:05Z"), end: T("2026-12-01T08:00:06Z") });
    expect(dateValueRange("2026-12-01T10:00:05.5Z")).toEqual({ start: T("2026-12-01T10:00:05.500Z"), end: T("2026-12-01T10:00:05.600Z") });
    expect(dateValueRange("2026-12-01T10:00:05.123456Z")).toEqual({ start: T("2026-12-01T10:00:05.123Z"), end: T("2026-12-01T10:00:05.124Z") });
  });
  test("invalid values", () => {
    for (const v of ["", "26", "2026-13", "2026-02-30", "2026-12-01T10:00:00", "2026-12-01T25:00:00Z", "yesterday"]) {
      expect([v, dateValueRange(v)]).toEqual([v, null]);
    }
  });
});

describe("_lastUpdated bounds", () => {
  const day = "2026-12-01";
  test("each prefix", () => {
    expect(lastUpdatedBounds(day)).toEqual({ lower: T("2026-12-01T00:00:00Z"), upper: T("2026-12-02T00:00:00Z") });
    expect(lastUpdatedBounds(`eq${day}`)).toEqual(lastUpdatedBounds(day));
    expect(lastUpdatedBounds(`gt${day}`)).toEqual({ lower: T("2026-12-02T00:00:00Z") });
    expect(lastUpdatedBounds(`ge${day}`)).toEqual({ lower: T("2026-12-01T00:00:00Z") });
    expect(lastUpdatedBounds(`lt${day}`)).toEqual({ upper: T("2026-12-01T00:00:00Z") });
    expect(lastUpdatedBounds(`le${day}`)).toEqual({ upper: T("2026-12-02T00:00:00Z") });
  });
  test("unsupported prefixes and values", () => {
    for (const v of [`sa${"2026"}`, "ne2026", "ap2026", "ge", "gtsoon"]) expect([v, lastUpdatedBounds(v)]).toEqual([v, null]);
  });
  test("ANDed values: the tightest window; an empty window", () => {
    const b = combineBounds([lastUpdatedBounds("ge2026-12-01")!, lastUpdatedBounds("lt2026-12-03")!, lastUpdatedBounds("ge2026-11-01")!]);
    expect(b).toEqual({ lower: T("2026-12-01T00:00:00Z"), upper: T("2026-12-03T00:00:00Z") });
    expect(boundsEmpty(b)).toBe(false);
    expect(boundsEmpty(combineBounds([lastUpdatedBounds("ge2026-12-03")!, lastUpdatedBounds("lt2026-12-03")!]))).toBe(true);
  });
  test("boundaries on meta.lastUpdated: lower inclusive, upper exclusive", () => {
    const b = combineBounds([lastUpdatedBounds("ge2026-12-01T10:00:00Z")!, lastUpdatedBounds("lt2026-12-01T11:00:00Z")!]);
    const at = (iso: string) => ({ meta: { lastUpdated: iso } });
    expect(withinBounds(at("2026-12-01T10:00:00.000Z"), b)).toBe(true);
    expect(withinBounds(at("2026-12-01T09:59:59.999Z"), b)).toBe(false);
    expect(withinBounds(at("2026-12-01T10:59:59.999Z"), b)).toBe(true);
    expect(withinBounds(at("2026-12-01T11:00:00.000Z"), b)).toBe(false);
    expect(withinBounds({}, b)).toBe(false);
    expect(withinBounds({}, {})).toBe(true);
  });
  test("the database window is a superset of the bounds", () => {
    const w = boundsWindow({ lower: T("2026-12-01T10:00:00Z"), upper: T("2026-12-01T11:00:00Z") });
    expect(w.since!.getTime()).toBe(T("2026-12-01T10:00:00Z") - 1);
    expect(w.until!.getTime()).toBe(T("2026-12-01T11:00:00Z"));
  });
});

describe("cursors", () => {
  test("round trip; anything else is refused", () => {
    const c = { h: "abc", s: 2, n: "observations", a: "k1", p: "k2", o: 3 };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
    for (const bad of ["", "not a cursor!", Buffer.from("{}").toString("base64url"), Buffer.from('{"h":"x","s":-1}').toString("base64url"), Buffer.from('{"h":"x","a":5}').toString("base64url")]) {
      expect([bad, decodeCursor(bad)]).toEqual([bad, null]);
    }
  });
  test("query hash: order-independent, ignores paging, differs per client, type and parameters", () => {
    const p = (s: string) => new URLSearchParams(s);
    const h = queryHash("c1", "Observation", p("patient=a&category=laboratory"));
    expect(queryHash("c1", "Observation", p("category=laboratory&patient=a&_count=5&_cursor=zz"))).toBe(h);
    expect(queryHash("c2", "Observation", p("patient=a&category=laboratory"))).not.toBe(h);
    expect(queryHash("c1", "Condition", p("patient=a&category=laboratory"))).not.toBe(h);
    expect(queryHash("c1", "Observation", p("patient=b&category=laboratory"))).not.toBe(h);
  });
});

describe("searchset Bundles", () => {
  test("self and next links, fullUrls, match and outcome entries", () => {
    const params = new URLSearchParams("patient=Patient/x&_count=2&_cursor=old");
    const next = searchUrl("https://emr.example.org/api/fhir/", "Condition", params, "new");
    expect(next).toBe("https://emr.example.org/api/fhir/Condition?patient=Patient%2Fx&_count=2&_cursor=new");
    expect(searchUrl("https://emr.example.org/api/fhir", "Condition", new URLSearchParams(), null)).toBe(
      "https://emr.example.org/api/fhir/Condition",
    );
    const b = searchsetBundle({
      fhirBase: "https://emr.example.org/api/fhir",
      self: "s",
      next,
      resources: [{ resourceType: "Condition", id: "c1", subject: { reference: "Patient/x" } } as never],
      outcome: { resourceType: "OperationOutcome", issue: [{ severity: "warning", code: "not-supported" }] },
    });
    expect(b.type).toBe("searchset");
    expect(b.link).toEqual([{ relation: "self", url: "s" }, { relation: "next", url: next }]);
    expect(b.entry?.[0]).toMatchObject({ fullUrl: "https://emr.example.org/api/fhir/Condition/c1", search: { mode: "match" } });
    expect(b.entry?.[1].search).toEqual({ mode: "outcome" });
    expect("total" in b).toBe(false);
  });
});
