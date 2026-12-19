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

describe("BackupJsonScanner record layout", () => {
  function layouts(text: string, step?: number) {
    const s = new BackupJsonScanner();
    const bytes = enc.encode(text);
    if (!step) s.write(bytes);
    else for (let i = 0; i < bytes.length; i += step) s.write(bytes.subarray(i, i + step));
    const summary = s.end();
    return { bytes, summary, layout: (name: string) => s.layoutOf(name) };
  }

  test("gives the byte range of each table's records at every chunk boundary", () => {
    const text = JSON.stringify(doc, null, 1);
    for (const step of [undefined, 1, 3, 7, 64]) {
      const { bytes, layout } = layouts(text, step);
      const slice = (name: string) => {
        const span = layout(name)!.records!;
        return JSON.parse(new TextDecoder().decode(bytes.subarray(span.start, span.end)));
      };
      expect(slice("patients")).toEqual(doc.tables.patients.records);
      expect(slice("notes")).toEqual([]);
      expect(slice("users")).toEqual(doc.tables.users.records);
    }
  });

  test("tells a table that is null, has no records, or has records that are not a list", () => {
    const { layout } = layouts(
      JSON.stringify({
        version: 1,
        tables: {
          gone: null,
          off: false,
          bare: {},
          nullRecords: { records: null },
          weird: { records: { id: "x" } },
          withNull: { records: [{ id: "a" }, null] },
          twice: { records: [{ id: "old" }], again: 1 },
        },
      }).replace('"again":1', '"records":[{"id":"new1"},{"id":"new2"}]'),
    );
    expect(layout("gone")!.missing).toBe(true);
    expect(layout("off")!.missing).toBe(true);
    expect(layout("bare")).toMatchObject({ missing: false, records: null, recordsNotList: false });
    expect(layout("nullRecords")).toMatchObject({ records: null, recordsNotList: false });
    expect(layout("weird")).toMatchObject({ records: null, recordsNotList: true });
    expect(layout("withNull")!.nullRecord).toBe(true);
    expect(layout("bare")!.nullRecord).toBe(false);
    // A repeated key counts the last value, as JSON.parse does.
    expect(layout("twice")!.records!.end - layout("twice")!.records!.start).toBe(
      '[{"id":"new1"},{"id":"new2"}]'.length,
    );
    expect(layout("nothere")).toBeNull();
  });

  test("hands every record to onRecord, parsed, at every chunk boundary", () => {
    const text = JSON.stringify(doc, null, 1);
    for (const step of [undefined, 1, 2, 5, 64]) {
      const got: [string, unknown][] = [];
      const s = new BackupJsonScanner({ onRecord: (t, v) => got.push([t.tableName, v]) });
      const bytes = enc.encode(text);
      if (!step) s.write(bytes);
      else for (let i = 0; i < bytes.length; i += step) s.write(bytes.subarray(i, i + step));
      s.end();
      expect(got).toEqual([
        ["patients", doc.tables.patients.records[0]],
        ["patients", doc.tables.patients.records[1]],
        ["users", doc.tables.users.records[0]],
      ]);
    }
  });
});
