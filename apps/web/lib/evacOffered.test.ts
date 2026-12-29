// The account type Evac is offered, accepted and read nowhere (Kyle's answers Q10 on the sync-rig
// board and PR-Q10 on the open-prs board). The database's account_type list never held it: a
// form or route that offered it led to a server error on save, and the session readers that
// kept the word are gone too (an old session that says it is read as "Unknown", no rights).
// This reads the web app's source files (scripts included), the phone's and the shared
// package's, and fails when one names Evac as a value. Test files may use it as data (a word
// outside the list).
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const repo = join(import.meta.dir, "../../..");
const ROOTS = [
  "apps/web/app",
  "apps/web/components",
  "apps/web/lib",
  "apps/web/scripts",
  "apps/mobile/src",
  "packages/shared/src",
];
// The word on its own, in any capitalisation; not medEvac, med-evac or evacuation.
const WORD = /(?<![A-Za-z-])evac(?![A-Za-z-])/i;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe("the account type Evac", () => {
  test("no source file offers, accepts or reads it", () => {
    const found: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(join(repo, root))) {
        const rel = relative(repo, file);
        readFileSync(file, "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (WORD.test(line)) found.push(`${rel}:${i + 1}  ${line.trim()}`);
          });
      }
    }
    expect(found).toEqual([]);
  });

  test("the scan finds the word where it is written", () => {
    expect(WORD.test(`accountType === "Evac"`)).toBe(true);
    expect(WORD.test(`setEvacFormCompleted(true)`)).toBe(false);
    expect(WORD.test(`{accountType === 'Evac' && (`)).toBe(true);
    expect(WORD.test(`Create clinician, triage, or evac accounts`)).toBe(true);
    expect(WORD.test(`medEvacBackground`)).toBe(false);
    expect(WORD.test(`"/med-evac-home"`)).toBe(false);
  });
});
