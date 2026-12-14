import { describe, expect, test } from "bun:test";
import type { ExportSource, SourceRow } from "../export/exportAll";
import type { FhirResource } from "../types";
import { decodeCursor } from "./paging";
import { CursorError, parseSearch, patientIdOf, runSearch, type ParsedSearch } from "./search";

const SERVER = "https://emr.example.org";
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const parse = (type: Parameters<typeof parseSearch>[0], q: string, lenient = false) =>
  parseSearch(type, new URLSearchParams(q), { lenient, serverUrl: SERVER });

describe("parseSearch", () => {
  test("patient references in every accepted form; ANDed parameters intersect", () => {
    const r = parse("Condition", `patient=Patient/${P1},${P2}&patient=${SERVER}/api/fhir/Patient/${P1}`);
    expect(r.ok && r.query.patients).toEqual([P1]);
    expect(patientIdOf(P1.toUpperCase())).toBe(P1);
    expect(patientIdOf("Practitioner/x")).toBe("wrong_type");
    expect(patientIdOf("Patient/not-a-uuid")).toBeNull();
    const wrong = parse("Condition", "patient=Group/abc");
    expect(wrong.ok ? "" : wrong.code).toBe("bad_request");
  });

  test("unknown parameters and modifiers: 400 naming them, or ignored when lenient", () => {
    for (const q of ["foo=1", "patient:missing=true", "_sort=date", "_include=Condition:patient", "category=laboratory"]) {
      const r = parse("Condition", q);
      expect([q, r.ok ? "ok" : r.code]).toEqual([q, "unsupported"]);
    }
    const r = parse("Condition", "foo=1&_summary=count", true);
    expect(r.ok && r.query.ignored).toEqual(["foo", "_summary"]);
    const odd = parse("Condition", "we%20ird%3Cname%3E=1");
    expect(odd.ok ? "" : odd.detail).toContain("(unreadable name)");
  });

  test("_count, _format, _cursor, _lastUpdated", () => {
    expect((parse("Patient", "") as { query: ParsedSearch }).query.count).toBe(50);
    expect((parse("Patient", "_count=1000") as { query: ParsedSearch }).query.count).toBe(200);
    expect((parse("Patient", "_count=0") as { query: ParsedSearch }).query.count).toBe(0);
    expect(parse("Patient", "_count=-1").ok).toBe(false);
    expect(parse("Patient", "_format=json&_format=application/fhir%2Bjson").ok).toBe(true);
    expect(parse("Patient", "_format=xml").ok).toBe(false);
    expect(parse("Patient", "_cursor=garbage!").ok).toBe(false);
    expect(parse("Patient", "_lastUpdated=sa2026-01-01").ok).toBe(false);
    const b = parse("Patient", "_lastUpdated=ge2026-12-01&_lastUpdated=lt2026-12-02");
    expect(b.ok && b.query.bounds).toEqual({ lower: Date.parse("2026-12-01T00:00:00Z"), upper: Date.parse("2026-12-02T00:00:00Z") });
  });

  test("Observation category with or without its system; Patient identifier by record number", () => {
    const c = parse("Observation", "category=http://terminology.hl7.org/CodeSystem/observation-category|vital-signs,laboratory&category=laboratory");
    expect(c.ok && c.query.categories).toEqual([["vital-signs", "laboratory"], ["laboratory"]]);
    const other = parse("Observation", "category=http://example.org/cats|laboratory");
    expect(other.ok && other.query.categories).toEqual([[]]);
    const i = parse("Patient", `identifier=${SERVER}/ns/mrn|000042,000043&identifier=000042`);
    expect(i.ok && i.query.mrns).toEqual([42]);
    const otherSystem = parse("Patient", "identifier=urn:other|000042");
    expect(otherSystem.ok && otherSystem.query.mrns).toEqual([]);
  });

  test("_id: at most 100 values", () => {
    const ids = Array.from({ length: 101 }, (_, n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`);
    expect(parse("Condition", `_id=${ids.join(",")}`).ok).toBe(false);
    expect(parse("Condition", `_id=${ids.slice(1).join(",")}`).ok).toBe(true);
  });
});

/** A made-up source: rows `<name>-NN`, each with `per(n)` resources. Rows can be added later. */
function fakeSource(name: string, resourceType: string, count: number, per: (n: number) => number) {
  const rows: SourceRow[] = [];
  const add = (n: number) => {
    const key = `${name}-${String(n).padStart(3, "0")}`;
    rows.push({
      key,
      resources: Array.from({ length: per(n) }, (_, j) => ({ resourceType, id: `${key}-${j}` }) as FhirResource),
    });
    rows.sort((a, b) => a.key.localeCompare(b.key));
  };
  for (let n = 0; n < count; n++) add(n * 10);
  const source: ExportSource = {
    name,
    resourceType,
    async fetch(after, limit) {
      return rows.filter((r) => after === null || r.key > after).slice(0, limit);
    },
  };
  return { source, add };
}

async function walk(sources: ExportSource[], count: number, between?: (page: number) => void) {
  const ids: string[] = [];
  let cursor = null as ReturnType<typeof decodeCursor>;
  let pages = 0;
  for (;;) {
    const query: ParsedSearch = { count, cursorRaw: null, cursor, bounds: {}, ignored: [] };
    const page = await runSearch({
      type: "Condition",
      query,
      filter: { missionIds: null },
      hash: "h",
      ctx: { serverUrl: SERVER, now: () => new Date() },
      sources,
    });
    pages++;
    expect(page.resources.length).toBeLessThanOrEqual(count);
    ids.push(...page.resources.map((r) => r.id!));
    if (!page.next) break;
    between?.(pages);
    cursor = page.next;
  }
  return { ids, pages };
}

describe("runSearch paging (keyset over the sources)", () => {
  test("rows with several resources split across pages; each resource once, in order", async () => {
    const a = fakeSource("a", "Condition", 4, (n) => (n === 10 ? 5 : 1)); // a-010 has 5
    const b = fakeSource("b", "Condition", 3, () => 2);
    const { ids, pages } = await walk([a.source, b.source], 3);
    const all = [
      "a-000-0", "a-010-0", "a-010-1", "a-010-2", "a-010-3", "a-010-4", "a-020-0", "a-030-0",
      "b-000-0", "b-000-1", "b-010-0", "b-010-1", "b-020-0", "b-020-1",
    ];
    expect(ids).toEqual(all);
    expect(pages).toBe(5);
  });

  test("rows added while paging: no repeats, no skips of rows that were there", async () => {
    const a = fakeSource("a", "Condition", 10, () => 1);
    const before = new Set(Array.from({ length: 10 }, (_, n) => `a-${String(n * 10).padStart(3, "0")}-0`));
    const { ids } = await walk([a.source], 3, (page) => {
      a.add(page * 10 + 5); // behind and ahead of the cursor
      a.add(5);
    });
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of before) expect(ids).toContain(id);
  });

  test("a row read in part that is deleted meanwhile: the next row starts in full", async () => {
    const rows: SourceRow[] = [
      { key: "k1", resources: [1, 2, 3].map((j) => ({ resourceType: "Condition", id: `k1-${j}` }) as FhirResource) },
      { key: "k2", resources: [1].map((j) => ({ resourceType: "Condition", id: `k2-${j}` }) as FhirResource) },
    ];
    const src: ExportSource = {
      name: "s",
      resourceType: "Condition",
      async fetch(after, limit) {
        return rows.filter((r) => after === null || r.key > after).slice(0, limit);
      },
    };
    const run = (cursor: ParsedSearch["cursor"]) =>
      runSearch({
        type: "Condition",
        query: { count: 2, cursorRaw: null, cursor, bounds: {}, ignored: [] },
        filter: { missionIds: null },
        hash: "h",
        ctx: { serverUrl: SERVER, now: () => new Date() },
        sources: [src],
      });
    const first = await run(null);
    expect(first.resources.map((r) => r.id)).toEqual(["k1-1", "k1-2"]);
    expect(first.next).toMatchObject({ p: "k1", o: 2, a: null });
    rows.shift();
    const second = await run(first.next);
    expect(second.resources.map((r) => r.id)).toEqual(["k2-1"]);
    expect(second.next).toBeNull();
  });

  test("a cursor of another query or another source list is refused", async () => {
    const a = fakeSource("a", "Condition", 3, () => 1);
    const ctx = { serverUrl: SERVER, now: () => new Date() };
    const query = (cursor: ParsedSearch["cursor"]): ParsedSearch => ({ count: 1, cursorRaw: null, cursor, bounds: {}, ignored: [] });
    await expect(
      runSearch({ type: "Condition", query: query({ h: "other", s: 0, n: "a", a: null }), filter: { missionIds: null }, hash: "h", ctx, sources: [a.source] }),
    ).rejects.toBeInstanceOf(CursorError);
    await expect(
      runSearch({ type: "Condition", query: query({ h: "h", s: 0, n: "renamed", a: null }), filter: { missionIds: null }, hash: "h", ctx, sources: [a.source] }),
    ).rejects.toBeInstanceOf(CursorError);
  });

  test("a page stops after MAX rows read with a next link (a narrow filter can't scan forever)", async () => {
    const a = fakeSource("a", "Condition", 50, () => 0);
    const b = fakeSource("b", "Condition", 1, () => 1);
    const page = await runSearch({
      type: "Condition",
      query: { count: 5, cursorRaw: null, cursor: null, bounds: {}, ignored: [] },
      filter: { missionIds: null },
      hash: "h",
      ctx: { serverUrl: SERVER, now: () => new Date() },
      sources: [a.source, b.source],
      maxRows: 20,
    });
    expect(page.resources).toHaveLength(0);
    expect(page.next).toMatchObject({ s: 0, n: "a", a: "a-190" });
  });

  test("only sources of the type; _count=0 and an empty window give nothing", async () => {
    const a = fakeSource("a", "Condition", 2, () => 1);
    const o = fakeSource("o", "Observation", 2, () => 1);
    const ctx = { serverUrl: SERVER, now: () => new Date() };
    const base = { cursorRaw: null, cursor: null, ignored: [] };
    const page = await runSearch({ type: "Condition", query: { ...base, count: 10, bounds: {} }, filter: { missionIds: null }, hash: "h", ctx, sources: [a.source, o.source] });
    expect(page.resources.every((r) => r.resourceType === "Condition")).toBe(true);
    expect(page.resources).toHaveLength(2);
    expect((await runSearch({ type: "Condition", query: { ...base, count: 0, bounds: {} }, filter: { missionIds: null }, hash: "h", ctx, sources: [a.source] })).resources).toHaveLength(0);
    expect((await runSearch({ type: "Condition", query: { ...base, count: 5, bounds: { lower: 2, upper: 1 } }, filter: { missionIds: null }, hash: "h", ctx, sources: [a.source] })).resources).toHaveLength(0);
  });
});
