import { describe, expect, test } from "bun:test";
import { BackupJsonScanner, summarizeParsedBackup } from "./jsonScan";

const enc = new TextEncoder();

function scan(text: string, step?: number) {
  const s = new BackupJsonScanner();
  const bytes = enc.encode(text);
  if (!step) s.write(bytes);
  else for (let i = 0; i < bytes.length; i += step) s.write(bytes.subarray(i, i + step));
  return s.end();
}

const doc = {
  version: 1,
  backupMode: "full_migration",
  createdAt: "2026-12-01T10:00:00.000Z",
  deviceInfo: { platform: "server", appVersion: "web", nested: [1, { a: "b" }] },
  tables: {
    patients: {
      columns: ["id", "first_name"],
      records: [
        { id: "p1", first_name: "Amal \"Quote\" \\ back\\slash \u00e9 \n", tags: [[1, 2], []] },
        { id: "p2", first_name: "Basil", extra: { records: [1, 2, 3] } },
      ],
    },
    notes: { columns: ["id"], records: [] },
    users: { records: [{ id: "u1" }] },
  },
  trailing: [true, false, null, -1.5e3],
};

describe("BackupJsonScanner", () => {
  test("summarizes a backup the same way JSON.parse would", () => {
    const text = JSON.stringify(doc);
    expect(scan(text)).toEqual(summarizeParsedBackup(JSON.parse(text)));
    expect(scan(text).tables).toEqual([
      { tableName: "patients", columns: ["id", "first_name"], recordCount: 2 },
      { tableName: "notes", columns: ["id"], recordCount: 0 },
      { tableName: "users", columns: [], recordCount: 1 },
    ]);
    expect(scan(text).deviceInfo).toEqual(doc.deviceInfo);
  });

  test("gives the same result at every chunk boundary", () => {
    const text = JSON.stringify(doc, null, 1);
    const want = scan(text);
    for (const step of [1, 2, 3, 5, 7, 13, 64]) expect(scan(text, step)).toEqual(want);
  });

  test("refuses text that is not JSON", () => {
    for (const bad of [
      "",
      '{"version":1,"tables":{}',
      '{"version":1,"tables":{},}',
      '{"version":1,"tables":{}} x',
      '{"version":1,"tables":{"a":{"records":[1,,2]}}}',
      '{"version":1 "tables":{}}',
      '{"version":tru,"tables":{}}',
      '{"version":1,"tables":{"a":"unterminated}}',
      '{"version":1,"tables":{"a":"bad \\x escape"}}',
      '{"version":1,"tables":{"a":"raw \u0001 control"}}',
      '[1,2]',
    ]) {
      expect(() => scan(bad)).toThrow();
    }
  });

  test("refuses a backup without version or tables", () => {
    expect(() => scan('{"tables":{}}')).toThrow(/missing version or tables/);
    expect(() => scan('{"version":1}')).toThrow(/missing version or tables/);
  });
});
