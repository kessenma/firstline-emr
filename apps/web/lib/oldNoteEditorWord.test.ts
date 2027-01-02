// notes.last_editor_account_type and note_edits.editor_account_type keep the word that was
// stored when the note was edited: they are history, like the profile log, and the cutover
// leaves them as written (plan docs/features/specialties-and-demo-entry, D22 as amended on
// 2 Jan 2027). So a note edited before the cutover still holds the word from before. This test
// holds that such a note reads right: every place that shows the editor's kind of account,
// on the web and on the phone, shows it through accountTypeWord(), which knows both words.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { accountTypeWord } from "@firstline/shared/patient";
import { getRoleTheme } from "@firstline/shared/theme";
import { CLINICIAN, CLINICIAN_WORDS } from "@firstline/shared/user";

const ROOT = join(import.meta.dir, "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const BEFORE = CLINICIAN_WORDS.find((word) => word !== CLINICIAN)!;

// Every file that shows who edited a note, with the kind of account beside the name.
const SHOWN_IN = [
  "apps/web/components/patient-chart/PatientNotes/previous/PreviousNotesView.tsx",
  "apps/web/components/patient-chart/PatientNotes/NoteContributors.tsx",
  "apps/mobile/src/components/patient-chart/notes/EditHistoryAccordion.tsx",
  "apps/mobile/src/components/patient-chart/notes/NoteContributors.tsx",
];

describe("a note edited before the cutover", () => {
  test("its editor reads as a clinician, under the word from before and under today's", () => {
    expect(accountTypeWord(BEFORE)).toBe("Clinician");
    expect(accountTypeWord(CLINICIAN)).toBe("Clinician");
    expect(getRoleTheme(BEFORE)).toBe(getRoleTheme(CLINICIAN));
  });

  test("every screen that shows a note's editor shows the kind of account through the word map", () => {
    for (const file of SHOWN_IN) {
      const source = read(file);
      // Inside the markup the stored value is only ever handed to accountTypeWord().
      const shown = source.match(/\{[^{}\n]*\b(?:edit|c)\.editorAccountType[^{}\n]*\}/g) ?? [];
      const printed = shown.filter((text) => !/^\{\((?:edit|c)\.editorAccountType \|\| /.test(text));
      expect(`${file}: ${printed.length > 0}`).toBe(`${file}: true`);
      for (const text of printed) {
        expect(`${file}: ${text}`).toContain("accountTypeWord(");
      }
    }
  });

  test("the list of screens is complete: no other screen file names the editor's account type", () => {
    const others = [
      "apps/web/components/patient-chart/PatientNotes",
      "apps/mobile/src/components/patient-chart/notes",
    ];
    const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(join(ROOT, dir))) {
        const rel = `${dir}/${name}`;
        if (statSync(join(ROOT, rel)).isDirectory()) walk(rel);
        else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) && !rel.includes("__tests__")) {
          if (/editorAccountType\b[^:?]/.test(read(rel).replace(/editorAccountType: [^\n]*/g, ""))) found.push(rel);
        }
      }
    };
    others.forEach(walk);
    expect(found.sort()).toEqual([...SHOWN_IN].sort());
  });
});
