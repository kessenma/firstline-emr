// A server backup without a passphrase: the Create Server Backup card says before it is made that
// the file holds every record unencrypted and where it is kept, and making it takes a second,
// deliberate click in a confirmation.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isPlainBackup, plainBackupWarning } from "./plainBackup";

const view = readFileSync(join(import.meta.dir, "DatabaseBackupsView.tsx"), "utf8");

describe("backup without a passphrase", () => {
  test("only an empty passphrase makes a plain backup", () => {
    expect(isPlainBackup("")).toBe(true);
    expect(isPlainBackup("a passphrase of 12+")).toBe(false);
  });

  test.each([null, "clinical", "full_migration"] as const)("the warning (%p) says unencrypted, every record and where", (mode) => {
    const text = plainBackupWarning(mode);
    expect(text).toContain("unencrypted");
    expect(text).toContain("every patient record");
    expect(text).toContain("plain .json file in this server's file storage (under backups/)");
  });

  test("Full Migration names the staff accounts too", () => {
    expect(plainBackupWarning("full_migration")).toContain("every staff account");
  });

  test("both create buttons ask first; only the confirmation's button makes a plain backup", () => {
    expect(view).toContain('onClick={() => requestServerBackup("clinical")}');
    expect(view).toContain('onClick={() => requestServerBackup("full_migration")}');
    // Direct calls: the passphrase path in requestServerBackup, and the confirmation.
    expect(view.match(/vm\.handleCreateServerBackup\(/g)?.length).toBe(2);
    expect(view).toMatch(/if \(isPlainBackup\(vm\.createPassphrase\)\) setPlainBackupMode\(mode\);\s*else vm\.handleCreateServerBackup\(mode\);/);
    const confirm = view.indexOf("{PLAIN_BACKUP_CONFIRM}");
    const call = view.lastIndexOf("vm.handleCreateServerBackup(mode)", confirm);
    expect(call).toBeGreaterThan(view.indexOf("data-plain-backup-confirm"));
  });

  test("the warning shows under the passphrase box while it is empty, before any click", () => {
    expect(view).toMatch(/\{isPlainBackup\(vm\.createPassphrase\) && \(\s*<div\s+role="note"\s+data-plain-backup-warning/);
  });
});
