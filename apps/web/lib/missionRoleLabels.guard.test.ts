// A lead's label is spelled in one file (docs/features/anesthesia, round 2: leads are visible
// on a mission). packages/shared/src/my-cases/missionRoleLabels.ts holds the words for each
// marker of a mission; every screen reads them there, so a rename is one edit.
//
// This test reads the text of the files (comments included) and holds two things:
//
//   1. No source file of the web app, the phone app, the command line or the shared package
//      spells a lead's label or its plural, but the labels file itself.
//   2. The docs pages cannot read the file, so each page that carries the words is listed
//      below with how often. After a rename the list is every place left to change; a page
//      that gains or loses a mention fails here until its number is brought up to date.
//
// What it cannot see: the words inside a sentence in lower case ("the anesthesia lead plans
// anesthesia only"). Source files are held to the label as it is written on screens; the docs
// count is not case sensitive, so there it sees those too.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { LEAD_ROLES, MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";

const WEB = join(import.meta.dir, "..");
const REPO = join(WEB, "..", "..");
const LABELS_FILE = "packages/shared/src/my-cases/missionRoleLabels.ts";
const SOURCE_ROOTS = ["apps/web", "apps/mobile/src", "apps/cli/src", "packages/shared/src"];
const DOCS_ROOT = "apps/docs/content";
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
/** A file's text on one line: a label broken over two lines still reads as the label. */
const textOf = (file: string) => readFileSync(file, "utf8").replace(/\s+/g, " ");
const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const WORDS = LEAD_ROLES.flatMap((role) => [MISSION_ROLE_LABELS[role].label, MISSION_ROLE_LABELS[role].plural]);
const AS_WRITTEN = new RegExp(WORDS.map(escaped).join("|"));
/**
 * Each lead's label or its plural, in any case; each mention counts once. (The plural is named
 * too since 1 Jan 2027: "Heads of ..." does not hold its label inside it, as "... leads" did.)
 */
const ANY_CASE = new RegExp(WORDS.map(escaped).join("|"), "gi");

/** Docs pages that carry a lead's words, and how often (any case). */
const DOCS_PAGES: Record<string, number> = {
  "apps/docs/content/docs/about/roadmap.mdx": 1,
  "apps/docs/content/docs/admin/anesthesia-settings.mdx": 12,
  "apps/docs/content/docs/admin/beta-features.mdx": 2,
  "apps/docs/content/docs/admin/mission-anesthesia-settings.mdx": 18,
  "apps/docs/content/docs/admin/missions.mdx": 19,
  "apps/docs/content/docs/clinicians/anesthesia/after.mdx": 2,
  "apps/docs/content/docs/clinicians/anesthesia/asking-for-anesthesia.mdx": 9,
  "apps/docs/content/docs/clinicians/anesthesia/drips.mdx": 1,
  "apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx": 2,
  "apps/docs/content/docs/clinicians/mobile-app/index.mdx": 3,
  "apps/docs/content/docs/clinicians/mobile-app/notifications-calls-dictation.mdx": 1,
  "apps/docs/content/docs/clinicians/my-cases.mdx": 2,
  "apps/docs/content/docs/developers/access-control.mdx": 13,
  "apps/docs/content/docs/developers/notifications.mdx": 3,
  "apps/docs/content/docs/leadership/roles.mdx": 4,
  "apps/docs/content/history/admin/anesthesia-settings.md": 2,
  "apps/docs/content/history/admin/mission-anesthesia-settings.md": 3,
  "apps/docs/content/history/admin/missions.md": 2,
  "apps/docs/content/history/clinicians/anesthesia/after.md": 2,
  "apps/docs/content/history/clinicians/anesthesia/asking-for-anesthesia.md": 2,
  "apps/docs/content/history/clinicians/mobile-app/index.md": 3,
  "apps/docs/content/history/clinicians/my-cases.md": 2,
  "apps/docs/content/history/developers/access-control.md": 2,
  "apps/docs/content/history/developers/notifications.md": 1,
  "apps/docs/content/history/leadership/roles.md": 2,
};

describe("a lead's label is spelled in one file", () => {
  test("the labels file holds words for every lead", () => {
    expect(existsSync(join(REPO, LABELS_FILE))).toBe(true);
    expect(LEAD_ROLES.length).toBeGreaterThan(0);
    for (const word of WORDS) expect(word.trim().length).toBeGreaterThan(3);
  });

  test("no web, phone, command-line or shared source file spells a lead's label", () => {
    const files = SOURCE_ROOTS.flatMap((root) => filesUnder(join(REPO, root), /\.(ts|tsx|js|jsx|mjs|cjs)$/));
    // The walk found the code: a moved folder must not turn this into a test of nothing.
    expect(files.length).toBeGreaterThan(2000);
    const spelled = files.filter((file) => rel(file) !== LABELS_FILE && AS_WRITTEN.test(textOf(file))).map(rel).sort();
    expect(spelled).toEqual([]);
  });

  test("the docs pages that carry the words are these, this often", () => {
    const found: Record<string, number> = {};
    for (const file of filesUnder(join(REPO, DOCS_ROOT), /\.mdx?$/)) {
      const n = (textOf(file).match(ANY_CASE) ?? []).length;
      if (n > 0) found[rel(file)] = n;
    }
    expect(found).toEqual(DOCS_PAGES);
  });
});
