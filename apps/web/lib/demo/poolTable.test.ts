// apps/web/lib/demo/poolTable.test.ts
//
// The rows lib/demo/poolTable.ts copies into demo_patient_pool: one per case, the test labels
// only in `labels` (never in `text` or `facts`, which visitors' patients are made from), every
// language of the file under `text`, and the "is it current" rule that decides whether a copy
// is written at all.
import { describe, expect, test } from "bun:test";
import { POOL_FILES, poolIsCurrent, poolTableRows } from "./poolTable";
import { SURGICAL_POOL, TELEHEALTH_POOL } from "./pool/pool";

describe("the pool's table rows", () => {
  test("one row per case, keyed by the case id, with the file's kind and version", () => {
    for (const doc of [TELEHEALTH_POOL, SURGICAL_POOL]) {
      const rows = poolTableRows(doc);
      expect(rows.length).toBe(doc.patients.length);
      expect(new Set(rows.map((r) => r.caseKey)).size).toBe(rows.length);
      expect(rows.map((r) => r.caseKey)).toEqual(doc.patients.map((p) => p.id));
      for (const r of rows) {
        expect(r.kind).toBe(doc.pool);
        expect(r.dataVersion).toBe(doc.version);
      }
    }
    expect(Object.keys(POOL_FILES).sort()).toEqual(["surgical", "telehealth"]);
  });

  test("labels sit in `labels` only: text and facts carry none of their fields", () => {
    const labelKeys = ["expectedSpecialty", "acceptableSpecialties", "lookFirst", "dangerSign", "expectNeedsPerson", "rationale", "priorityHint"];
    for (const doc of [TELEHEALTH_POOL, SURGICAL_POOL]) {
      for (const r of poolTableRows(doc)) {
        expect(r.labels).toHaveProperty("expectedSpecialty");
        const outside = JSON.stringify([r.text, r.facts]);
        for (const k of labelKeys) expect(outside.includes(`"${k}"`)).toBe(false);
        expect("labels" in r.facts).toBe(false);
        expect("text" in r.facts).toBe(false);
        expect("id" in r.facts).toBe(false);
      }
    }
  });

  test("every language of the file is a key of `text`, and nothing else", () => {
    for (const doc of [TELEHEALTH_POOL, SURGICAL_POOL]) {
      for (const r of poolTableRows(doc)) expect(Object.keys(r.text).sort()).toEqual([...doc.languages].sort());
    }
  });

  test("current only when the table holds exactly the file's cases at its version", () => {
    const n = TELEHEALTH_POOL.patients.length;
    const v = TELEHEALTH_POOL.version;
    const at = (rows: number, min: number, max: number) => [{ kind: "telehealth", rows, minVersion: min, maxVersion: max }];
    expect(poolIsCurrent(TELEHEALTH_POOL, at(n, v, v))).toBe(true);
    expect(poolIsCurrent(TELEHEALTH_POOL, [])).toBe(false);
    expect(poolIsCurrent(TELEHEALTH_POOL, at(n - 1, v, v))).toBe(false);
    expect(poolIsCurrent(TELEHEALTH_POOL, at(n + 1, v, v))).toBe(false);
    expect(poolIsCurrent(TELEHEALTH_POOL, at(n, v - 1, v))).toBe(false);
    expect(poolIsCurrent(TELEHEALTH_POOL, at(n, v + 1, v + 1))).toBe(false);
    // The other kind's rows say nothing about this one.
    expect(poolIsCurrent(TELEHEALTH_POOL, [{ kind: "surgical", rows: n, minVersion: v, maxVersion: v }])).toBe(false);
  });
});
