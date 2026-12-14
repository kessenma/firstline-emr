import { describe, expect, spyOn, test } from "bun:test";
import { codeSearchReply, SEARCH_MAX_LIMIT } from "./searchRequest";
import type { Queryable } from "./search";
import { ICD10CM_SYSTEM, LOINC_SYSTEM, RXNORM_SYSTEM } from "./systems";

function fakeClient(rows: unknown[] = [], fail = false) {
  const calls: { text: string; values?: unknown[] }[] = [];
  const client: Queryable = {
    query: async (text, values) => {
      calls.push({ text, values });
      if (fail) throw new Error("db down");
      return { rows };
    },
  };
  return { client, calls };
}

const session = { userId: "u1" };
const params = (q: Record<string, string>) => new URLSearchParams(q);

describe("GET /api/codes/search rules", () => {
  test("401 without a session, before touching the database", async () => {
    const { client, calls } = fakeClient();
    const r = await codeSearchReply(null, params({ system: "loinc", q: "hemo" }), client);
    expect(r.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  test("400 for a missing or unknown system, listing the ones that work", async () => {
    const { client, calls } = fakeClient();
    for (const system of [undefined, "snomed", "http://snomed.info/sct", "constructor"]) {
      const r = await codeSearchReply(session, params(system ? { system, q: "hemo" } : { q: "hemo" }), client);
      expect(r.status).toBe(400);
      if (r.status === 400) expect(r.body.systems).toContain(LOINC_SYSTEM);
    }
    expect(calls).toHaveLength(0);
  });

  test("system by name or URI; short queries return nothing without a query", async () => {
    const { client, calls } = fakeClient();
    const r = await codeSearchReply(session, params({ system: RXNORM_SYSTEM, q: "m" }), client);
    expect(r).toEqual({ status: 200, body: { system: RXNORM_SYSTEM, results: [] } });
    const r2 = await codeSearchReply(session, params({ system: "icd10cm", q: " " }), client);
    expect(r2).toEqual({ status: 200, body: { system: ICD10CM_SYSTEM, results: [] } });
    expect(calls).toHaveLength(0);
  });

  test("searches the named system with a capped limit", async () => {
    const { client, calls } = fakeClient([{ code: "4548-4", display: "Hemoglobin A1c/Hemoglobin.total in Blood" }]);
    const r = await codeSearchReply(session, params({ system: "LOINC", q: "hemoglobin a1c", limit: "500" }), client);
    expect(r.status).toBe(200);
    if (r.status === 200) {
      expect(r.body.system).toBe(LOINC_SYSTEM);
      expect(r.body.results[0].code).toBe("4548-4");
    }
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.values?.[0]).toBe(LOINC_SYSTEM);
      expect(c.values?.[2]).toBe(SEARCH_MAX_LIMIT);
    }
  });

  test("500 when the database fails", async () => {
    const { client } = fakeClient([], true);
    const quiet = spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await codeSearchReply(session, params({ system: "rxnorm", q: "metformin" }), client);
      expect(r.status).toBe(500);
      expect(quiet).toHaveBeenCalled();
    } finally {
      quiet.mockRestore();
    }
  });
});
