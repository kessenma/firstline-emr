// apps/web/lib/portal/noteSharesBoundary.test.ts
//
// Shared notes stay on the server (docs/features/patient-portal/phases/14-shared-notes.md, P2,
// P5). Source scan, like lib/portal/portalBoundary.test.ts:
//   1. The sharing code never reaches a patient's Telegram chat: no Telegram sender, no
//      deliverToPatient(), no chat store. Patients read shared notes in the portal only.
//   2. The author's notice is built from the note's kind and date only: the notice call in
//      lib/portal/noteShares.ts names no note content.
//   3. A share belongs to its note, and the note to its patient: nothing in the app moves a note
//      to another patient (if that is ever added, it must stop the note's share first).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const webRoot = join(import.meta.dir, "..", "..");

const SHARING_FILES = [
  "lib/portal/noteShares.ts",
  "lib/portal/noteSharingRules.ts",
  "app/api/patient/[id]/note-shares/route.ts",
  "app/api/patient/[id]/notes/[noteId]/share/route.ts",
  "app/api/portal/notes/route.ts",
  "app/api/portal/notes/[id]/route.ts",
  "components/patient-chart/PatientNotes/NoteSharing.tsx",
  "components/patient-portal/documents/NotesSection.tsx",
  "components/patient-portal/documents/NoteScreen.tsx",
];

const read = (file: string) => readFileSync(join(webRoot, file), "utf8");
/** Code without comments, so a sentence about a helper is not a use of it. */
const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const TELEGRAM_PATH =
  /telegram-send|patient-channel\/deliver|telegram-db-helpers|node-telegram-bot-api|\b(?:sendTelegramText|callTelegramBotApi|deliverToPatient|addMessageToThread)\b/;

test("the sharing code never reaches a patient's Telegram chat", () => {
  const offenders = SHARING_FILES.filter((f) => TELEGRAM_PATH.test(code(f)));
  expect(offenders).toEqual([]);
});

test("the author's notice is built without the note's content", () => {
  const src = code("lib/portal/noteShares.ts");
  const call = src.slice(src.indexOf("notificationService.send("));
  const block = call.slice(0, call.indexOf("});"));
  expect(block.length).toBeGreaterThan(50);
  expect(block).not.toMatch(/content|snapshot|sections/i);
  // Title and message are exactly what authorNotice() made from the kind, the date and the sharer.
  expect(block).toMatch(/^\s*title,$/m);
  expect(block).toMatch(/^\s*message,$/m);
  expect(src).toMatch(/const \{ title, message \} = authorNotice\(\{ sharerName: [^}]*noteType: note\.noteType, noteDate: note\.date \}\)/);
});

test("nothing in the app moves a note to another patient", () => {
  const files = [
    ...new Glob("{app,lib,components,scripts,utils}/**/*.{ts,tsx}").scanSync({ cwd: webRoot }),
  ].filter((f) => !/\.test\.tsx?$/.test(f) && !f.includes("node_modules/"));
  expect(files.length).toBeGreaterThan(500);
  const moves = files.filter((f) => {
    const src = code(f);
    return (
      /\bupdate\s+"?notes"?\s+set\b[^;`]*\bpatient_id\b/i.test(src) ||
      /\.update\(\s*notes\s*\)\s*\.set\(\s*\{[^}]*\bpatientId\b/.test(src)
    );
  });
  expect(moves).toEqual([]);
});
