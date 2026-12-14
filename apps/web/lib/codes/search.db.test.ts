// Runs against a real Postgres only when CODES_TEST_DATABASE_URL points at a scratch database
// built with `bun scripts/check-migrations.ts --apply` (it needs the code_concepts table). It loads
// the bundled ICD-10-CM list there, so never point it at a shared or deployed database.
//
//   CODES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/codes
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { buildCodeIndex, searchCodeIndex } from "@firstline/shared/clinical";
import { bundledPath, loadConcepts, readCodeFile } from "./load";
import { searchCodes } from "./search";
import { CODE_LISTS, ICD10CM_SYSTEM } from "./systems";

const url = process.env.CODES_TEST_DATABASE_URL;
const SYSTEM = ICD10CM_SYSTEM;

describe.skipIf(!url)("code search on a scratch database", () => {
  let pool: Pool;
  let rowCount = 0;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    const parsed = readCodeFile(bundledPath(CODE_LISTS.icd10cm));
    await loadConcepts(pool, SYSTEM, parsed.concepts, "missing-only");
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM code_concepts WHERE system = $1",
      [SYSTEM],
    );
    rowCount = rows[0].n;
  });

  afterAll(async () => {
    await pool?.end();
  });

  const codes = async (q: string) =>
    (await searchCodes(pool, q, { system: SYSTEM })).map((r) => r.code);

  test("the list is loaded (70,000+ rows)", () => {
    expect(rowCount).toBeGreaterThan(70_000);
  });

  test("code prefix", async () => {
    const found = await codes("E11");
    expect(found.length).toBe(50);
    expect(found.every((c) => c.startsWith("E11"))).toBe(true);
    expect(found[0]).toBe("E11.00");
  });

  test("a code with the dot and without", async () => {
    const dotted = await codes("E11.9");
    const bare = await codes("E119");
    expect(dotted[0]).toBe("E11.9");
    expect(bare).toEqual(dotted);
  });

  test("two words out of order", async () => {
    const results = await searchCodes(pool, "mellitus type 2", { system: SYSTEM });
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      const d = r.display.toLowerCase();
      expect(d).toContain("mellitus");
      expect(d).toMatch(/\btype\b/);
    }
    expect(results.map((r) => r.code)).toContain("E11.9");
  });

  test("word prefixes: diab finds diabetes", async () => {
    const results = await searchCodes(pool, "diab", { system: SYSTEM });
    expect(results.length).toBe(50);
    expect(results.every((r) => /\bdiab/i.test(r.display))).toBe(true);
  });

  test("no match and too-short queries return nothing", async () => {
    expect(await codes("zzzzqqq")).toEqual([]);
    expect(await codes("d")).toEqual([]);
  });

  test("other systems are not searched", async () => {
    const found = await searchCodes(pool, "diab", { system: "http://example.org/none" });
    expect(found).toEqual([]);
  });

  test("the phone's in-memory search ranks the full list exactly like this one (Q42)", async () => {
    const index = buildCodeIndex(readCodeFile(bundledPath(CODE_LISTS.icd10cm)).concepts);
    const queries = [
      "diab", "E11", "E119", "e11.9", "mellitus type 2", "type 2 diabetes", "fracture right tibia",
      "S82.201A", "pain", "B12", "covid", "malaria", "asthma", "chest pain", "J45", "I10",
      "otitis media", "o24", "burn", "hypert", "z34", "Sjögren", "low back", "e1", "un",
    ];
    for (const q of queries) {
      const server = (await searchCodes(pool, q, { system: SYSTEM })).map((r) => r.code);
      const phone = searchCodeIndex(index, q).map((r) => r.code);
      expect({ q, codes: phone }).toEqual({ q, codes: server });
    }
  });

  test("searches finish well under a second", async () => {
    const queries = ["diab", "E11", "E119", "mellitus type 2", "un", "fracture right tibia", "S82.201A", "pain"];
    // Warm the cache once, as a running server would be.
    for (const q of queries) await codes(q);
    const timings: Record<string, number> = {};
    for (const q of queries) {
      const runs: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        await codes(q);
        runs.push(performance.now() - t0);
      }
      runs.sort((a, b) => a - b);
      timings[q] = Math.round(runs[2] * 10) / 10;
    }
    console.log(`[codes timing] ${rowCount} rows, median ms per query:`, JSON.stringify(timings));
    for (const ms of Object.values(timings)) expect(ms).toBeLessThan(250);
  });
});
