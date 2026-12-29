// Every *.db.test.ts file runs in CI only when the job finds the variable it reads
// (.github/workflows/tests.yml, "apps/web *.db.test.ts, one database per file"). The job takes
// the first name its pattern finds in the file's text and sets that one. The pattern takes
// capital letters and underscores only, so a name with a digit is cut short: the job sets
// another name, the file skips every test, and the job stays green.
//
// This test reads the pattern from the workflow and holds every file to it.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..");
const WORKFLOW = readFileSync(join(WEB, "..", "..", ".github", "workflows", "tests.yml"), "utf8");

function dbTestFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === ".next") return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return dbTestFiles(path);
    return entry.name.endsWith(".db.test.ts") ? [path] : [];
  });
}

/** The name the CI job would set for a file: its pattern's matches, sorted, the first one. */
function nameCiSets(text: string, pattern: RegExp): string | undefined {
  return [...new Set(text.match(pattern) ?? [])].filter((name) => name !== "DATABASE_URL").sort()[0];
}

describe("the variable each database test reads is one the CI job can find", () => {
  const found = /grep -oE '(\[A-Z_\]\+_DATABASE_URL)' "\$f"/.exec(WORKFLOW);
  const files = dbTestFiles(WEB);

  test("the workflow still picks the name with the pattern this test knows", () => {
    expect(found?.[1]).toBe("[A-Z_]+_DATABASE_URL");
    expect(files.length).toBeGreaterThan(50);
  });

  test("every file reads exactly the name the job sets for it", () => {
    const pattern = new RegExp(found![1], "g");
    const wrong: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      const read = [...new Set([...text.matchAll(/process\.env\.([A-Za-z0-9_]*DATABASE_URL)\b/g)].map((m) => m[1]))].filter((n) => n !== "DATABASE_URL");
      const set = nameCiSets(text, pattern);
      // The job sets one name: the file must read that one and no other of its own.
      if (read.length !== 1 || read[0] !== set) wrong.push(`${relative(WEB, file)}: reads ${read.join(", ") || "none"}; the job sets ${set ?? "none"}`);
    }
    expect(wrong).toEqual([]);
  });

  test("a name with a digit is the trap: the job would set the part after the digit", () => {
    const pattern = new RegExp(found![1], "g");
    expect(nameCiSets("const url = process.env.SOME_PART2_TEST_DATABASE_URL;", pattern)).toBe("_TEST_DATABASE_URL");
    expect(nameCiSets("const url = process.env.SOME_PART_TWO_TEST_DATABASE_URL;", pattern)).toBe("SOME_PART_TWO_TEST_DATABASE_URL");
  });
});
