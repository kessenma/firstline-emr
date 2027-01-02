// lib/anesthesia/ordersOfMissionShape.test.ts
// The one way an order's typed medicine is set beside a mission's drugs sheet (phase DR6): the
// same name, letter for letter, or nothing. Made-up names; the numbers are test values.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MED_ORDERS_SECTION,
  ORDERS_MISSION_QUERY,
  hintRowOf,
  medOrdersOfMissionPath,
  missionInAddress,
  sheetRowsNamed,
  type SheetHintRow,
} from "./ordersOfMissionShape";

const MISSION = "aaaaaaaa-0000-4000-8000-000000000001";

const rows: SheetHintRow[] = [
  { id: "r1", name: "Testdrug One", strength: null, onSite: "yes" },
  { id: "r2", name: "Testdrug Two", strength: "5 per unit", onSite: "no" },
  { id: "r3", name: "Testdrug Two", strength: "9 per unit", onSite: "not_known" },
  { id: "r4", name: "testdrug three", strength: null, onSite: "yes" },
];
const idsFor = (typed: unknown) => sheetRowsNamed(typed, rows).map((r) => r.id);

describe("a typed name beside the sheet", () => {
  test("the same name is a match; the spaces before and after are not part of a name", () => {
    expect(idsFor("Testdrug One")).toEqual(["r1"]);
    expect(idsFor("  Testdrug One \n")).toEqual(["r1"]);
  });

  test("a drug kept in two strengths is two rows, in the sheet's own order", () => {
    expect(idsFor("Testdrug Two")).toEqual(["r2", "r3"]);
  });

  test("anything else is no match: other capitals, a part of a name, a longer text, another spelling", () => {
    for (const typed of [
      "testdrug one",
      "TESTDRUG ONE",
      "Testdrug",
      "Testdrug One 5 per unit",
      "Testdrug  One",
      "Testdrug-One",
      "Testdrug Oné",
      "Testdrug One.",
      "Testdrug Three",
      "",
      "   ",
    ]) {
      expect({ typed, ids: idsFor(typed) }).toEqual({ typed, ids: [] });
    }
    // The row typed in small letters is matched only by small letters.
    expect(idsFor("testdrug three")).toEqual(["r4"]);
  });

  test("what is not a text is no name", () => {
    for (const typed of [null, undefined, 7, {}, ["Testdrug One"]]) expect(idsFor(typed)).toEqual([]);
  });

  test("an empty sheet matches nothing", () => {
    expect(sheetRowsNamed("Testdrug One", [])).toEqual([]);
  });

  test("a row as the hint keeps it holds its name, strength and on-site word, and no number of the sheet", () => {
    const whole = { id: "r9", name: "Testdrug Nine", strength: "9 per unit", onSite: "yes" as const, amount: 77, neededAmount: 99, amountUnit: "boxes", amountNote: "a note", needed: true, note: "n" };
    const kept = hintRowOf(whole);
    expect(kept).toEqual({ id: "r9", name: "Testdrug Nine", strength: "9 per unit", onSite: "yes" });
    expect(JSON.stringify(kept)).not.toContain("77");
    expect(JSON.stringify(kept)).not.toContain("99");
  });
});

describe("the addresses", () => {
  test("the link from a mission's Drugs page opens the admin's medication orders on that mission", () => {
    expect(medOrdersOfMissionPath(MISSION)).toBe(`/admin?section=medical-orders&mission=${MISSION}`);
    expect(MED_ORDERS_SECTION).toBe("medical-orders");
    expect(missionInAddress(new URL(medOrdersOfMissionPath(MISSION), "http://localhost").search)).toBe(MISSION);
  });

  test("the section the link names is the orders' section of the dashboard", () => {
    const registry = readFileSync(join(import.meta.dir, "../../components/adminDashboard/sectionRegistry.ts"), "utf8");
    expect(registry).toMatch(new RegExp(`id: "${MED_ORDERS_SECTION}",\\s+icon: \\w+,\\s+component: MedOrdersView`));
  });

  test("an address that names no mission, or a text that is no id, picks none", () => {
    expect(missionInAddress("")).toBeNull();
    expect(missionInAddress("?section=medical-orders")).toBeNull();
    expect(missionInAddress("?mission=")).toBeNull();
    expect(missionInAddress("?mission=org")).toBeNull();
    expect(missionInAddress("?mission=not-a-uuid")).toBeNull();
    expect(missionInAddress(`?mission=${MISSION.toUpperCase()}`)).toBe(MISSION);
  });

  test("the route's query is named once, for the page and the server", () => {
    expect(ORDERS_MISSION_QUERY).toBe("missionId");
    const server = readFileSync(join(import.meta.dir, "ordersOfMission.ts"), "utf8");
    expect(server).toContain("searchParams.get(ORDERS_MISSION_QUERY)");
  });
});

describe("the hint works nothing out", () => {
  const FILES = ["lib/anesthesia/ordersOfMissionShape.ts", "lib/anesthesia/ordersOfMission.ts", "components/anesthesia-drugs/OrdersMission.tsx"];
  /** The code without its comments: a comment may say what is not done. */
  const codeOf = (file: string) =>
    readFileSync(join(import.meta.dir, "../..", file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");

  test("no file of the link reads a number of the sheet or of an order", () => {
    for (const file of FILES) {
      const code = codeOf(file);
      for (const word of ["amount", "Amount", "quantity", "dosage", "shortBy", "parseInt", "parseFloat", "Number("]) {
        expect({ file, word, found: code.includes(word) }).toEqual({ file, word, found: false });
      }
    }
  });

  test("a name is compared in one place, by ===, and never folded, cut or searched", () => {
    const shape = codeOf(FILES[0]);
    expect(shape.match(/row\.name\.trim\(\) === name/g)).toHaveLength(1);
    for (const file of FILES) {
      const code = codeOf(file);
      for (const loose of ["toLowerCase()", "toUpperCase()", "toLocaleLowerCase", "localeCompare", ".includes(", "startsWith", "endsWith", "indexOf", "normalize(", "RegExp", ".match(", ".test(", "ilike", "like("]) {
        // The mission's id is put in small letters (an id, not a name): the one place it is allowed.
        const text = loose === "toLowerCase()" ? code.replace(/asked\.toLowerCase\(\)/g, "") : code;
        expect({ file, loose, found: text.includes(loose) }).toEqual({ file, loose, found: false });
      }
    }
  });

  test("the sheet is read through the sheet's own route, and the filter adds a condition and no check", () => {
    const page = codeOf(FILES[2]);
    // Two reads: the admin's missions route and the sheet's route (loadSheet). No other.
    expect(page.match(/fetch\(/g)).toHaveLength(1);
    expect(page).toContain("fetch(ADMIN_MISSIONS_PATH");
    expect(page.match(/loadSheet\(/g)).toHaveLength(1);
    expect(page).not.toContain("DRUG_SHEET_PATH");
    const api = readFileSync(join(import.meta.dir, "../../components/anesthesia-drugs/drugSheetApi.ts"), "utf8");
    expect(api).toMatch(/export function loadSheet\([^)]*\)[^{]*\{\s*return call\(`\$\{DRUG_SHEET_PATH\}\?missionId=/);
    const sheetRoute = readFileSync(join(import.meta.dir, "../../app/api/anesthesia/drug-sheet/route.ts"), "utf8");
    expect(sheetRoute).toContain("readDrugSheet(missionId, gate.session)");
    const sheet = readFileSync(join(import.meta.dir, "drugSheet.ts"), "utf8");
    expect(sheet).toMatch(/export async function readDrugSheet\([^)]*\)[^{]*\{\s*const access = await sheetAccess\(db, missionId, session\);\s*if \(!access\) return null;/);
    // The server's part of the filter names no session check, no admin and no right of its own.
    const server = codeOf(FILES[1]);
    for (const word of ["isAdmin", "requireAdmin", "verifySession", "sheetAccess", "accountType", "session"]) expect({ word, found: server.includes(word) }).toEqual({ word, found: false });
  });
});
