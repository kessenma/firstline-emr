import { describe, expect, test } from "bun:test";
import {
  BACKUP_CODES_FILE_NAME,
  BACKUP_CODES_SAVE_HINT_PHONE,
  BACKUP_CODES_SAVE_HINT_WEB,
  backupCodesFileText,
} from "./backupCodesFile";

describe("backup codes file (D11)", () => {
  test("a .txt file with one code per line", () => {
    expect(BACKUP_CODES_FILE_NAME).toEndWith(".txt");
    const text = backupCodesFileText(["abcdefghjk", "BCDEF-GHJKL"], "huda@example.org");
    expect(text.split("\n")).toEqual([
      "Backup codes for two-factor sign-in (huda@example.org)",
      "Each code works once.",
      "",
      "ABCDE-FGHJK",
      "BCDEF-GHJKL",
      "",
    ]);
    expect(backupCodesFileText([])).toStartWith("Backup codes for two-factor sign-in\n");
  });

  test("the hints Kyle asked for", () => {
    expect(BACKUP_CODES_SAVE_HINT_PHONE).toBe(
      "Save the file, or take a screenshot and add it to Favorites in Photos.",
    );
    expect(BACKUP_CODES_SAVE_HINT_WEB).toBe("Save the file, or take a screenshot.");
  });
});
