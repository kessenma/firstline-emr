// The account type Evac is offered and accepted nowhere (Kyle's answer Q10 on the sync-rig board).
// The database's account_type list never held it: a form or route that offered it led to a
// server error on save. This reads the web app's source files (scripts included) and the shared package's and fails
// when one names Evac as a value, outside the short list below.
//
// What may still name it, and why:
// - packages/shared/src/user/accountTypes.ts: a session that carries the word is read as
//   "Evac", neither a clinician nor triage (sessionAccountType). No account can have it; the
//   reader is kept so older phones and tests keep their meaning.
// - packages/shared/src/patient/enums.ts: the display word for such a session.
// - packages/shared/src/anesthesia/webClearance.ts: a rule list that names it; it grants
//   nothing to anyone, since no account holds the word.
// Test files may use it as data (a word outside the list).
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const repo = join(import.meta.dir, "../../..");
const ROOTS = [
  "apps/web/app",
  "apps/web/components",
  "apps/web/lib",
  "apps/web/scripts",
  "packages/shared/src",
];
const READERS = new Set([
  "packages/shared/src/user/accountTypes.ts",
  "packages/shared/src/patient/enums.ts",
  "packages/shared/src/anesthesia/webClearance.ts",
]);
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
  test("no source file offers or accepts it, outside the readers listed", () => {
    const found: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(join(repo, root))) {
        const rel = relative(repo, file);
        if (READERS.has(rel)) continue;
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
