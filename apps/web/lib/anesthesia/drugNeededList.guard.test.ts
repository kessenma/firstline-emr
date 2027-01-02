// lib/anesthesia/drugNeededList.guard.test.ts
// Phase DR4 of "Drugs on a mission" (names to tick, and a list to pack from) adds files around
// the drugs sheet. The sheet's own guard (drugSheetNumbers.guard.test.ts) holds `shortBy` the
// one function that works anything out of a sheet number; it reads a fixed list of files and
// is left as it is. This file reads the NEW files with that guard's own reader and fails when
//   - any of them adds, subtracts, compares, sorts by or rounds a sheet number, in code or in
//     SQL (none may: the one figure of the list is asked of the shared `shortBy`);
//   - a second `shortBy` appears, or a name says something else was worked out;
//   - the list to pack from gets its figure anywhere but from the shared function;
//   - a save built from a ticked name can carry a number;
//   - the names route asks anything but the sheet's one rule, answers a caller who does not
//     hold its move `keep`, or writes.
//
// What it cannot see: arithmetic on a number after it was copied into a variable whose name
// says nothing about it, and code outside the files listed below.
//
// Importing the sheet's guard runs its tests in this file as well: the same reader, unchanged.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { declarationsOf, findArithmetic, namesIn } from "./drugSheetNumbers.guard.test";

const REPO = join(import.meta.dir, "../../../..");
const read = (file: string) => readFileSync(join(REPO, file), "utf8");

const LIST = "apps/web/components/anesthesia-drugs/neededList.ts";
const LIST_VIEW = "apps/web/components/anesthesia-drugs/NeededListView.tsx";
const NAMES_LIB = "apps/web/lib/anesthesia/drugNames.ts";
const NAMES_ROUTE = "apps/web/app/api/anesthesia/drug-names/route.ts";
const TICKS = "apps/web/components/anesthesia-drugs/addNames.ts";

/** Every file the phase adds: code that is not a test. */
const NEW_FILES = [
  "packages/shared/src/anesthesia/drugNames.ts",
  "packages/shared/src/csv/write.ts",
  NAMES_LIB,
  NAMES_ROUTE,
  TICKS,
  "apps/web/components/anesthesia-drugs/AddNamesView.tsx",
  LIST,
  LIST_VIEW,
];

/** The same names the sheet's guard refuses; `shortBy` is the one that may exist, in the shared file. */
const WORKED_OUT_NAME = /^(shortfall|isShort|short|enough|isEnough|remaining|leftOver|surplus|totalAmount|sumAmount|amountTotal|amountSum|difference|diff|total|sum|subtotal)$/i;

describe("the new files of phase DR4 work nothing out of a sheet number", () => {
  test("every new file is read", () => {
    for (const file of NEW_FILES) expect({ file, exists: existsSync(join(REPO, file)) }).toEqual({ file, exists: true });
    // The numbers are really named in the files that carry them to the page and the file.
    expect(/\bneededAmount\b/.test(read(LIST)) && /\bamount\b/.test(read(LIST))).toBe(true);
    expect(/\bneededAmount\b/.test(read(TICKS))).toBe(true);
  });

  test("no new file adds, subtracts, compares, sorts by or rounds a sheet number: nobody is let through", () => {
    const found = NEW_FILES.flatMap((file) => findArithmetic(file, read(file), []));
    expect(found).toEqual([]);
  });

  test("the reader does see it when a new file starts to: a sum, a difference of its own, an order by a number", () => {
    const list = read(LIST);
    const summed = `${list}\nexport const all = (rows: { neededAmount: number }[]) => rows.reduce((n, r) => n + r.neededAmount, 0);`;
    expect(findArithmetic(LIST, summed, []).map((f) => f.what)).toEqual(["reduce() over a sheet number", "+ on a sheet number"]);
    const own = list.replace("shortBy(row),", "row.neededAmount! - row.amount!,");
    expect(own).not.toBe(list);
    expect(findArithmetic(LIST, own, []).map((f) => f.what)).toEqual(["- on a sheet number"]);
    const ordered = `${list}\nexport const byNumber = (rows: { neededAmount: number }[]) => rows.sort((a, b) => a.neededAmount - b.neededAmount);`;
    expect(findArithmetic(LIST, ordered, []).length).toBe(2);
  });

  test("shortBy is declared in no new file, and only the list's file asks it", () => {
    for (const file of NEW_FILES) expect({ file, declared: declarationsOf("shortBy", file, read(file)) }).toEqual({ file, declared: 0 });
    expect(NEW_FILES.filter((file) => namesIn(file, read(file)).includes("shortBy"))).toEqual([LIST]);
    // It is the shared function, imported, and asked once: for the file's Short by column.
    const list = read(LIST);
    expect(list).toMatch(/import \{ shortBy, type DrugSheetRowView, type OnSite \} from "@firstline\/shared\/anesthesia";/);
    expect((list.match(/\bshortBy\(/g) ?? []).length).toBe(1);
    // The page has the sheet's own part draw the line, and works nothing out itself.
    const view = read(LIST_VIEW);
    expect(view).toContain("<ShortByLine row={row} now={now} onPaper />");
    expect(namesIn(LIST_VIEW, view)).not.toContain("shortBy");
  });

  test("no name in a new file says something was worked out of the numbers", () => {
    for (const file of NEW_FILES) {
      const named = namesIn(file, read(file)).filter((name) => WORKED_OUT_NAME.test(name));
      expect({ file, named }).toEqual({ file, named: [] });
    }
    expect(namesIn("probe.ts", "const total = 1; // sum\nconst words = 'no total';").filter((name) => WORKED_OUT_NAME.test(name))).toEqual(["total"]);
  });

  test("a save built from a tick names the needed number only to send null or the row's own value back", () => {
    const ticks = read(TICKS);
    const uses = ticks.split("\n").filter((line) => /\bneededAmount\b/.test(line) && !line.trim().startsWith("//"));
    expect(uses.map((line) => line.trim())).toEqual([
      "needed: { needed: true, neededAmount: null, neededNote: null, typedAt, seen: null },",
      "neededAmount: row.neededAmount,",
      "seen: { needed: row.needed, neededAmount: row.neededAmount, neededNote: row.neededNote },",
    ]);
    // It never sends the on-site part, and holds no digit that could be a quantity.
    expect(namesIn(TICKS, ticks)).not.toContain("onSite");
    expect(ticks.replace(/\/\/.*$/gm, "")).not.toMatch(/\d/);
  });
});

describe("the names route answers the sheet's keepers through the sheet's one rule and writes nothing", () => {
  const lib = read(NAMES_LIB);
  const route = read(NAMES_ROUTE);

  test("the lists are read only after sheetAccess answered and listed the move keep", () => {
    const body = lib.slice(lib.indexOf("export async function readDrugNames"));
    const asked = body.indexOf("await sheetAccess(db, missionId, session)");
    expect(asked).toBeGreaterThan(-1);
    // Nobody the rule does not answer, then nobody who does not keep the sheet: in that order, before any read.
    expect(body.slice(asked)).toMatch(
      /^await sheetAccess\(db, missionId, session\);\s*if \(!access\) return \{ ok: false, why: "not_found" \};\s*if \(!access\.may\.includes\("keep"\)\) return \{ ok: false, why: "not_allowed" \};\s*const list = await listInUse\(\);/,
    );
    // The move is read from the rule's own answer: the file names no other move and works none out.
    expect((lib.replace(/\/\/.*$/gm, "").match(/\.may\b/g) ?? []).length).toBe(1);
    // Nothing is read before it.
    expect(body.slice(0, asked)).not.toMatch(/listInUse\(|templatesInUse\(|earlierNames\(|\.select\(/);
    // One exported function, so there is no second way in.
    expect((lib.match(/^export (async )?function /gm) ?? []).length).toBe(1);
    // The rule is the sheet's own, imported: this file holds no rule of its own.
    expect(lib).toContain('import { sheetAccess } from "./drugSheet";');
    expect(lib).not.toMatch(/isAdmin|isCurrentMember|mission_roles|missionRoles|teamMembers|holdsAnesthesia/);
  });

  test("the route answers a GET and nothing else, behind the record's gate, and a refusal is a mission that is not there", () => {
    expect((route.match(/^export async function (\w+)/gm) ?? []).map((m) => m.split(" ").pop())).toEqual(["GET"]);
    expect(route.indexOf("await featureGate(request)")).toBeLessThan(route.indexOf("searchParams"));
    expect(route).toContain('if (!read.ok) return read.why === "not_found" ? NOT_FOUND() : refuse("not_allowed", SHEET_KEEP_REFUSED_MESSAGE);');
    // The refusal is the sheet's save's own: its helper and its sentence, imported. No sentence is written here.
    expect(route).toContain('import { SHEET_KEEP_REFUSED_MESSAGE, isUuid, type DrugNamesResponse } from "@firstline/shared/anesthesia";');
    const sheetRoute = read("apps/web/app/api/anesthesia/drug-sheet/route.ts");
    expect(sheetRoute).toContain('refuse("not_allowed", SHEET_KEEP_REFUSED_MESSAGE)');
    expect(route.replace(/\/\/.*$/gm, "")).not.toMatch(/"[A-Z][a-z]+ [a-z]+ [a-z]+[^"]*\."/);
    expect(route).toContain("if (id !== null && !isUuid(id)) return NOT_FOUND();");
  });

  test("neither file writes to the database", () => {
    for (const code of [lib, route]) expect(code.replace(/\/\/.*$/gm, "")).not.toMatch(/\.insert\(|\.update\(|\.delete\(|\btransaction\(/);
  });

  test("of what was used, only names leave the file: no sum, no unit and no count of cases", () => {
    const earlier = lib.slice(lib.indexOf("async function earlierNames"), lib.indexOf("export async function readDrugNames"));
    expect(earlier).toContain("await usedOnMission(mission.id, session)");
    expect(earlier.replace(/\/\/.*$/gm, "")).not.toMatch(/line\.(sum|unit|cases)\b/);
    // Completed missions only.
    expect(earlier).toContain('eq(missions.status, "completed")');
  });
});
