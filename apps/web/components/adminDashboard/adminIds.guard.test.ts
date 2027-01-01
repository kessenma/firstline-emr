// No admin screen reads `_id`. Rows from the admin routes carry `id` (Postgres); `_id` is left
// over from the Mongo days and is always undefined, which made buttons send empty ids (denied
// users, follow-up emails, the licence button) and made every row share one checkbox or one
// "expanded" flag. This scans components/adminDashboard for `_id` property reads, `_id` table
// column keys and `_id` fields in row types.
//
// ALLOWED: a file that must keep one, with the reason (none today).

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

const WEB_ROOT = join(import.meta.dir, "../..");
const ROOT = join(WEB_ROOT, "components/adminDashboard");

const ALLOWED: Record<string, string> = {};

/** `x._id`, `x?._id`, `x["_id"]`, `key: "_id"` (a table column), `_id: string` (a row type). */
const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "property read", re: /\??\.\s*_id\b/g },
  { name: "bracket read", re: /\[\s*["'`]_id["'`]\s*\]/g },
  { name: "column key", re: /\bkey\s*:\s*["'`]_id["'`]/g },
  { name: "type field", re: /^\s*_id\??\s*:/gm },
];

function idReads(source: string): { name: string; line: number; text: string }[] {
  const hits: { name: string; line: number; text: string }[] = [];
  for (const { name, re } of PATTERNS) {
    for (const m of source.matchAll(re)) {
      const line = source.slice(0, m.index).split("\n").length;
      hits.push({ name, line, text: source.split("\n")[line - 1].trim() });
    }
  }
  return hits;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(path);
  }
  return out;
}

describe("admin screens read `id`, never `_id`", () => {
  test("the patterns catch the reads and leave look-alikes alone", () => {
    const caught = [
      "user._id",
      "user?._id?.toString()",
      "row['_id']",
      'key: "_id",',
      "    _id: string",
      "  _id?: string;",
    ];
    for (const s of caught) expect({ s, hits: idReads(s).length }).toEqual({ s, hits: 1 });
    const fine = ["user.id", "user_id", "userId", "Verify APNs key_id and team_id", "key: 'id'", "const ids = x.map((u) => u.id)"];
    for (const s of fine) expect({ s, hits: idReads(s).length }).toEqual({ s, hits: 0 });
  });

  test("no file under components/adminDashboard reads `_id`", () => {
    const found: string[] = [];
    for (const file of sourceFiles(ROOT)) {
      const rel = relative(WEB_ROOT, file);
      if (ALLOWED[rel]) continue;
      for (const hit of idReads(readFileSync(file, "utf-8"))) found.push(`${rel}:${hit.line} (${hit.name}) ${hit.text}`);
    }
    expect(found).toEqual([]);
  });

  test("every allowed file still exists and still needs its entry", () => {
    for (const rel of Object.keys(ALLOWED)) {
      const source = readFileSync(join(WEB_ROOT, rel), "utf-8");
      expect({ rel, hits: idReads(source).length > 0 }).toEqual({ rel, hits: true });
    }
  });
});
