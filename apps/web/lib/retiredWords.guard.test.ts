// The words retired on 1 Jan 2027 stay retired (board questions Q81 and Q82, Kyle's picks).
//
//   Q81  A mission's two marks were renamed: a head of anesthesia and a head of surgery, in
//        place of the two "leads". The labels are in one file
//        (packages/shared/src/my-cases/missionRoleLabels.ts). The old labels must not come
//        back in the web app, the phone app or the shared package. The word "lead" stays for a
//        patient's care team ("Surgeon (Lead)", "Yield Lead"): that is another thing, and this
//        test does not look at it.
//   Q82  The anesthesia record's badge reads "In review" and its sentence is "Built from
//        research. Not yet reviewed by an anesthesiologist."
//        (packages/shared/src/beta-features/betaNotes.ts). The old sentence, the old foot of the
//        printed page and the old line of the settings page must not come back. The admin
//        section is still called Beta Features, and another feature's badge may still say Beta.
//
// The old words are put together from parts below, so this file does not hold them as written.
//
// What is read:
//   1. The text of every source file, comments included: the old labels as they were written
//      on screens, and the old sentences of the record.
//   2. The code outside comments of every source file that is not a test: the old labels in
//      any case, as a hand-typed sentence would hold them ("the ... plans anesthesia only"),
//      and the record's name with its old mark after it.
//      A comment may still describe the marker in the words of its code name; the marker keys
//      (`anesthesia_lead`, `surgical_lead`) are unchanged.
//
//   3. The docs pages people read (apps/docs/content/docs): the old labels in any case and the
//      old sentences. How often the new labels stand on each page is held by
//      lib/missionRoleLabels.guard.test.ts.
//
// Not read: the dated history pages (apps/docs/content/history), the changelog and the plan
// folders under docs/features, which are a record of what was said at the time.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_BETA_NOTE, ANESTHESIA_BETA_PRINT_NOTE } from "@firstline/shared/beta-features";
import { LEAD_ROLES, MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";

const WEB = join(import.meta.dir, "..");
const REPO = join(WEB, "..", "..");
const SOURCE_ROOTS = ["apps/web", "apps/mobile/src", "packages/shared/src"];
const DOCS_PAGES_ROOT = "apps/docs/content/docs";
const SKIP_DIRS = new Set(["node_modules", ".next", ".turbo", "public", "coverage", "dist", "build", "out", "ios", "android"]);

function filesUnder(dir: string, pattern: RegExp, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) filesUnder(full, pattern, out);
    else if (pattern.test(name)) out.push(full);
  }
  return out;
}
const rel = (file: string) => relative(REPO, file);
/** A file's text on one line: words broken over two lines still read as the words. */
const oneLine = (text: string) => text.replace(/\s+/g, " ");
/** The text without its comments. A `//` counts as a comment at the start of a line or after a space. */
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|\s)\/\/.*$/gm, " ");
const isTest = (file: string) => /\.test\.[cm]?[jt]sx?$/.test(file) || /[\\/]__tests__[\\/]/.test(file);

// The old words, from parts.
const LEAD_WORD = ["le", "ad"].join("");
const OLD_LABELS = [`Anesthesia ${LEAD_WORD}`, `Surgical ${LEAD_WORD}`];
const OLD_MARK = ["Be", "ta"].join("");
const OLD_SENTENCES = [
  `${OLD_MARK}. Not yet reviewed by an anesthesiologist.`,
  `Recorded with Firstline's anesthesia record (${OLD_MARK.toLowerCase()}).`,
];
/** The old line of the settings page and the old name on the phone's chart bar, as a screen would hold them. */
const OLD_NAMES = [`Anesthesia record (${OLD_MARK})`, `Anesthesia record ${OLD_MARK}`];
/** The slip a sentence built with the old label's article would make: "an" before "head of". */
const WRONG_ARTICLE = new RegExp(`\\b${["a", "n"].join("")} head of\\b`, "i");

const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const AS_WRITTEN = new RegExp([...OLD_LABELS, ...OLD_SENTENCES].map(escaped).join("|"));
const ANY_CASE = new RegExp(OLD_LABELS.map(escaped).join("|"), "i");
const NAMED = new RegExp(OLD_NAMES.map(escaped).join("|"));
/** What the code outside comments must not hold. */
const inCode = (code: string) => ANY_CASE.test(code) || NAMED.test(code);

/**
 * Files whose code still holds the old words in lower case, with the reason. Each is a place
 * no person reads on a screen. Nothing else may join without a reason of that kind.
 */
const NOT_ON_A_SCREEN: Record<string, string> = {
  "apps/mobile/src/services/powersync/uploadRoutes.ts":
    "Two reasons in the table of upload routes, written to the developer log when a row is skipped. The phone's sync thread owns the file.",
};

const files = SOURCE_ROOTS.flatMap((root) => filesUnder(join(REPO, root), /\.(ts|tsx|js|jsx|mjs|cjs)$/));
const docs = filesUnder(join(REPO, DOCS_PAGES_ROOT), /\.(mdx?|json)$/);
/** In the docs: the record's name, as words or as a link, with the old mark in brackets after it. */
const IN_BRACKETS = new RegExp(`anesthesia record(\\]\\([^)]*\\))? \\(${OLD_MARK}\\)`, "i");
/** In the docs: the title of a page about the record that ends with the old mark in brackets. */
const OLD_TITLE = new RegExp(`\\(${OLD_MARK}\\)\\s*"?\\s*$`, "i");
const titlesOf = (text: string) => [...text.matchAll(/^\s*"?title"?:\s*(.+?),?\s*$/gm)].map((m) => m[1]);
const isAboutTheRecord = (file: string) => /anesthesia/i.test(rel(file));

describe("the words retired on 1 Jan 2027 stay retired", () => {
  test("the words in use are not the retired ones", () => {
    // The labels themselves are spelled in one file only (lib/missionRoleLabels.guard.test.ts
    // fails when any other file, this one included, spells them), so they are not repeated here.
    for (const role of LEAD_ROLES) {
      const { label, plural } = MISSION_ROLE_LABELS[role];
      for (const words of [label, plural]) {
        expect({ words, old: ANY_CASE.test(words) }).toEqual({ words, old: false });
        expect({ words, noun: new RegExp(`\\b${LEAD_WORD}s?\\b`, "i").test(words) }).toEqual({ words, noun: false });
      }
    }
    expect(ANESTHESIA_BADGE_LABEL).toBe("In review");
    expect(ANESTHESIA_BETA_NOTE).toBe("Built from research. Not yet reviewed by an anesthesiologist.");
    expect(ANESTHESIA_BETA_PRINT_NOTE).toBe("Recorded with Firstline's anesthesia record (in review).");
  });

  test("the walk finds the code", () => {
    // A moved folder must not turn this into a test of nothing.
    expect(files.length).toBeGreaterThan(2000);
    for (const root of SOURCE_ROOTS) expect(files.some((file) => rel(file).startsWith(`${root}/`))).toBe(true);
  });

  test("no source file spells a mission mark's old label or the record's old sentences", () => {
    const spelled = files.filter((file) => AS_WRITTEN.test(oneLine(readFileSync(file, "utf8")))).map(rel).sort();
    expect(spelled).toEqual([]);
  });

  test("no sentence in the code holds a mission mark's old words in any case, or the record's name with its old mark", () => {
    const found = files
      .filter((file) => !isTest(file))
      .filter((file) => inCode(oneLine(withoutComments(readFileSync(file, "utf8")))))
      .map(rel)
      .sort();
    expect(found).toEqual(Object.keys(NOT_ON_A_SCREEN).sort());
    for (const reason of Object.values(NOT_ON_A_SCREEN)) expect(reason.length).toBeGreaterThan(40);
  });

  test('no sentence puts "an" before "head of"', () => {
    const found = [...files, ...docs].filter((file) => WRONG_ARTICLE.test(oneLine(readFileSync(file, "utf8")))).map(rel).sort();
    expect(found).toEqual([]);
  });

  test("no docs page holds a mission mark's old words, the record's old sentences or its name with the old mark", () => {
    // The walk found the pages.
    expect(docs.length).toBeGreaterThan(100);
    const found = docs
      .filter((file) => {
        const raw = readFileSync(file, "utf8");
        const text = oneLine(raw);
        const oldTitle = isAboutTheRecord(file) && titlesOf(raw).some((title) => OLD_TITLE.test(title));
        return ANY_CASE.test(text) || AS_WRITTEN.test(text) || NAMED.test(text) || IN_BRACKETS.test(text) || oldTitle;
      })
      .map(rel)
      .sort();
    expect(found).toEqual([]);
  });

  test("what the comment reader drops and keeps", () => {
    const old = OLD_LABELS[0].toLowerCase();
    expect(ANY_CASE.test(withoutComments(`// the ${old} plans\nconst a = 1;`))).toBe(false);
    expect(ANY_CASE.test(withoutComments(`/** The ${old}. */\nconst a = 1;`))).toBe(false);
    expect(ANY_CASE.test(withoutComments(`const a = "the ${old} plans"; // why`))).toBe(true);
    expect(ANY_CASE.test(withoutComments(`const a = \`see https://example.test/x the ${old}\`;`))).toBe(true);
    expect(ANY_CASE.test(withoutComments(`<p>The ${old} {name}</p>`))).toBe(true);
    expect(inCode(withoutComments(`label: "${OLD_NAMES[0]}", // the line`))).toBe(true);
    expect(inCode(withoutComments(`// ${OLD_NAMES[0]}: the chart shows its bar\nconst a = 1;`))).toBe(false);
    // The docs: a title of a page, a meta file's title, and the record's name as a link.
    expect(titlesOf(`---\ntitle: After surgery (${OLD_MARK.toLowerCase()})\n---`).some((t) => OLD_TITLE.test(t))).toBe(true);
    expect(titlesOf(`{\n  "title": "Anesthesia record (${OLD_MARK.toLowerCase()})",\n`).some((t) => OLD_TITLE.test(t))).toBe(true);
    expect(titlesOf(`---\ntitle: After surgery (in review)\n---`).some((t) => OLD_TITLE.test(t))).toBe(false);
    expect(IN_BRACKETS.test(`the [anesthesia record](/clinicians/anesthesia/) (${OLD_MARK.toLowerCase()}), to learn`)).toBe(true);
    // The Anesthesia specialty field keeps its own mark in the demo's questions.
    expect(IN_BRACKETS.test(`**Anesthesia** (${OLD_MARK})`)).toBe(false);
  });
});
