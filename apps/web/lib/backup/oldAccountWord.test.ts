// A backup made before the cutover still says the word a clinician was stored under then
// (plan docs/features/specialties-and-demo-entry, "Who reads what afterwards", Backups). The
// database's list of account types no longer has that word, so the restore gives such an
// account the word stored today, and nothing else about the record changes.
import { describe, expect, test } from "bun:test";
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE } from "@firstline/shared/user";
import { accountTypeEnum } from "@/db/schema/users";
import { mapRecord } from "./restoreService";

// The word from before the rename, taken from the helper so this file does not spell it.
const BEFORE = CLINICIAN_WORDS.find((word) => word !== CLINICIAN)!;

/** One `users` record as a backup made before the cutover holds it (snake_case, as stored). */
function oldDumpUser(accountType: unknown) {
  return {
    id: "00000000-0000-4000-8000-0000000000a1",
    email: "made.up@example.test",
    first_name: "Made",
    last_name: "Up",
    account_type: accountType,
    authorized: 1,
    is_draft: 0,
  };
}

describe("a backup made before the cutover", () => {
  test("the helper still knows the word such a backup holds, and the database no longer does", () => {
    expect(typeof BEFORE).toBe("string");
    expect(BEFORE).not.toBe(CLINICIAN);
    expect((accountTypeEnum.enumValues as readonly string[]).includes(BEFORE)).toBe(false);
    expect((accountTypeEnum.enumValues as readonly string[]).includes(CLINICIAN)).toBe(true);
  });

  test("a clinician's account comes back under the word stored today", () => {
    const mapped = mapRecord(oldDumpUser(BEFORE), "users");
    expect(mapped?.accountType).toBe(CLINICIAN);
    // Nothing else about the record moved.
    expect(mapped).toMatchObject({
      id: "00000000-0000-4000-8000-0000000000a1",
      email: "made.up@example.test",
      firstName: "Made",
      lastName: "Up",
      authorized: true,
    });
  });

  test("a backup made after the cutover, and a triage account, come back as they are", () => {
    expect(mapRecord(oldDumpUser(CLINICIAN), "users")?.accountType).toBe(CLINICIAN);
    expect(mapRecord(oldDumpUser(TRIAGE), "users")?.accountType).toBe(TRIAGE);
  });

  test("a word that is neither is not turned into a clinician: the database refuses it", () => {
    for (const word of ["Evac", "Nurse", "Admin", "doctor", "clinician", "", null]) {
      const mapped = mapRecord(oldDumpUser(word), "users");
      expect(`${word}: ${mapped?.accountType}`).toBe(`${word}: ${word}`);
    }
  });

  test("only the account type of an account is mapped: the same word elsewhere is data", () => {
    // A note's record of who edited it is history and stays as written.
    const note = mapRecord(
      { id: "00000000-0000-4000-8000-0000000000b1", last_editor_account_type: BEFORE },
      "notes",
    );
    expect(note?.lastEditorAccountType).toBe(BEFORE);
    const edit = mapRecord(
      { id: "00000000-0000-4000-8000-0000000000c1", editor_account_type: BEFORE },
      "note_edits",
    );
    expect(edit?.editorAccountType).toBe(BEFORE);
    // A person whose last name is the word keeps it.
    expect(mapRecord({ ...oldDumpUser(TRIAGE), last_name: BEFORE }, "users")?.lastName).toBe(BEFORE);
  });
});
