// lib/anesthesia/caseShape.guard.test.ts
// A case's staffing mode and monitors are null while the case list planned the case
// (docs/features/my-cases/contract.md). What a reader reads then is decided in one file,
// packages/shared/src/anesthesia/caseShape.ts. This test keeps it so for the shared record and
// the web: it parses every source file of the record and counts where the two fields are named.
// A file that starts naming them, or names them more or less often than listed here, fails
// until its line below is looked at again. That is the moment to ask: does this code decide
// something from a field that may be null? Then it reads the case through caseShape.ts.
//
// What it cannot see: a whole row passed on unnamed (`{ ...row }`, `select()`), and code
// outside the folders below. The phone's reader (apps/mobile) is not covered yet; it moves onto
// caseShape.ts in a later phase and its folders are added here then.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const REPO = join(import.meta.dir, "../../../..");

/** The folders that hold the record's shared logic and its web side. */
const ROOTS = [
  "packages/shared/src/anesthesia",
  "apps/web/lib/anesthesia",
  "apps/web/lib/export",
  "apps/web/app/api/anesthesia",
  "apps/web/components/patient-chart/anesthesia",
];

const FIELDS = ["staffingMode", "monitors", "staffing_mode"];

type Kind = "seam" | "decides-non-null" | "writes" | "passes-on" | "shape" | "shows-view-model";

/** Every file that names the fields: how often, and what it does with them. */
const NAMED: Record<string, { count: number; kind: Kind; why: string }> = {
  "packages/shared/src/anesthesia/caseShape.ts": {
    count: 20,
    kind: "seam",
    why: "the one place that answers for a case whose fields are null",
  },
  "packages/shared/src/anesthesia/webRecord.ts": {
    count: 10,
    kind: "passes-on",
    why: "hands the case to caseShape (list line, header, monitor lines, Missing list) and shows the header's monitor lines",
  },
  "packages/shared/src/anesthesia/missing.ts": {
    count: 8,
    kind: "decides-non-null",
    why: "the Missing rules; they take a mode and monitors that are never null (the caller went through caseShape)",
  },
  "packages/shared/src/anesthesia/rounds.ts": {
    count: 5,
    kind: "decides-non-null",
    why: "a round's fields from monitors that are never null (the phone's start screen and round panel)",
  },
  "packages/shared/src/anesthesia/setup.ts": {
    count: 20,
    kind: "writes",
    why: "the start-a-case form: its draft and what it sends; nothing stored is read",
  },
  "packages/shared/src/anesthesia/api.ts": {
    count: 8,
    kind: "shape",
    why: "the row's and the input's types, and the validator of POST /cases, which refuses a case without both",
  },
  "packages/shared/src/anesthesia/shortCase.ts": {
    count: 14,
    kind: "writes",
    why: "the reader of POST /cases for a short case: neither is asked for there, and both are stored null unless sent, as on a planned case; nothing stored is read",
  },
  "packages/shared/src/anesthesia/types.ts": {
    count: 2,
    kind: "shape",
    why: "the prototype's AnesCase type, where both are never null",
  },
  "apps/web/lib/anesthesia/rows.ts": {
    count: 4,
    kind: "passes-on",
    why: "database row to the shape the routes send; both go through as stored, null included",
  },
  "apps/web/lib/anesthesia/service.ts": {
    count: 4,
    kind: "writes",
    why: "createCase stores what the validator let through",
  },
  "apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx": {
    count: 2,
    kind: "shows-view-model",
    why: "prints header.monitors, the lines webRecord.ts prepared",
  },
  "apps/web/components/patient-chart/anesthesia/CaseRecordView.tsx": {
    count: 1,
    kind: "shows-view-model",
    why: "shows header.monitors, the lines webRecord.ts prepared",
  },
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      // Builders for tests only.
      if (name !== "testing" && name !== "__fixtures__") out.push(...sourceFiles(path));
    } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      out.push(path);
    }
  }
  return out;
}

/** How often the fields are named in code: identifiers and quoted keys, never comments. */
function countNamed(text: string, fileName = "probe.tsx"): number {
  const file = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let count = 0;
  const visit = (node: ts.Node) => {
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && FIELDS.includes(node.text)) count += 1;
    ts.forEachChild(node, visit);
  };
  visit(file);
  return count;
}

describe("the counter", () => {
  test("counts a property read, a key and a quoted key; a comment or another word does not count", () => {
    expect(countNamed("const a = c.staffingMode;")).toBe(1);
    expect(countNamed("const a = { monitors: x, 'staffingMode': y };")).toBe(2);
    expect(countNamed('row["staffing_mode"]')).toBe(1);
    expect(countNamed("// c.staffingMode and monitors\n/* monitors */ const MONITORS = emptyMonitors();")).toBe(0);
    expect(countNamed("const a = <p data-x={header.monitors.length}>monitors of the case</p>;")).toBe(1);
  });
});

describe("who names a case's staffing mode and monitors", () => {
  const found = new Map<string, number>();
  for (const root of ROOTS) {
    for (const path of sourceFiles(join(REPO, root))) {
      const count = countNamed(readFileSync(path, "utf8"), path);
      if (count > 0) found.set(relative(REPO, path), count);
    }
  }

  test("every file that names them is listed, with the count it has today", () => {
    const today = Object.fromEntries([...found].sort(([a], [b]) => a.localeCompare(b)));
    const listed = Object.fromEntries(
      Object.entries(NAMED)
        .map(([file, entry]) => [file, entry.count] as const)
        .sort(([a], [b]) => a.localeCompare(b)),
    );
    expect(today).toEqual(listed);
  });

  test("only caseShape.ts answers for a null field: nobody else falls back on a mode or on empty monitors", () => {
    for (const [file] of found) {
      if (NAMED[file]?.kind === "seam") continue;
      const code = readFileSync(join(REPO, file), "utf8").replace(/\/\/.*$/gm, "");
      expect({ file, fallsBack: /(staffingMode|monitors)\s*\?\?/.test(code) }).toEqual({ file, fallsBack: false });
      expect({ file, emptyMonitors: /emptyMonitors\(\)/.test(code) }).toEqual({ file, emptyMonitors: false });
    }
  });

  test("every listed line says what the file does with them", () => {
    for (const [file, entry] of Object.entries(NAMED)) {
      expect({ file, why: entry.why.length > 20 }).toEqual({ file, why: true });
    }
    expect(Object.values(NAMED).filter((e) => e.kind === "seam")).toHaveLength(1);
  });
});
