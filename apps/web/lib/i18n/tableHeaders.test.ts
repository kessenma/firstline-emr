// Every `header: "..."` of a table's columns is marked in tableHeaders.ts, so that the list of
// texts has a row for it. This test reads the code of components/ and app/.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createI18n, setActiveI18n } from "@firstline/shared/i18n";
import { isMarkedHeader, shownHeader } from "./tableHeaders";

const WEB = join(import.meta.dir, "..", "..");
const HEADER = /\bheader:\s*(['"])((?:(?!\1).)+)\1/g;

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

describe("table headers", () => {
  test("every header written in the code is marked", () => {
    const missing: string[] = [];
    let seen = 0;
    for (const top of ["components", "app"]) {
      for (const file of files(join(WEB, top))) {
        for (const m of readFileSync(file, "utf8").matchAll(HEADER)) {
          if (!/[A-Za-z]/.test(m[2])) continue;
          seen += 1;
          if (!isMarkedHeader(m[2])) missing.push(`${relative(WEB, file)}: ${m[2]}`);
        }
      }
    }
    expect(seen).toBeGreaterThan(100);
    expect(missing).toEqual([]);
  });

  test("English reads as written; another language gets its word; other text is left alone", () => {
    expect(shownHeader("Approval Date")).toBe("Approval Date");
    setActiveI18n(createI18n("de", { "Approval Date": "H1", "Omar Khalil": "WRONG" }));
    try {
      expect(shownHeader("Approval Date")).toBe("H1");
      expect(shownHeader("Email")).toBe("Email"); // no row yet: the English
      expect(shownHeader("Omar Khalil")).toBe("Omar Khalil"); // data is never looked up
    } finally {
      setActiveI18n(null);
    }
  });
});
