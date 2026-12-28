// components/adminDashboard/sections/database-backups/plainBackup.ts
// What the Create Server Backup card says before a backup without a passphrase, and when it asks
// for the extra click. Without a passphrase the server stores the backup as a plain .json file
// in its own file storage (app/api/admin/POST/backups/create-server, under backups/server/).
import type { BackupMode } from "@firstline/shared/admin";

/** True when a backup made now would not be encrypted: it then needs the extra confirmation. */
export function isPlainBackup(passphrase: string): boolean {
  return passphrase.length === 0;
}

/** What the file holds, by mode. */
function contents(mode: BackupMode | null): string {
  if (mode === "full_migration") {
    return "every patient record and every staff account and setting";
  }
  if (mode === "clinical") return "every patient record";
  return "every patient record (and, for Full Migration, every staff account)";
}

/** The plain-language warning, shown under the passphrase box and in the confirmation. */
export function plainBackupWarning(mode: BackupMode | null): string {
  return (
    `Without a passphrase the backup file holds ${contents(mode)} unencrypted: names, dates of ` +
    "birth, phone numbers, notes, medications and messages, readable by anyone who opens it. " +
    "It is kept as a plain .json file in this server's file storage (under backups/), next to " +
    "photos and documents, until someone deletes it; anyone who can open that storage, or who " +
    "gets a downloaded copy, can read it."
  );
}

export const PLAIN_BACKUP_TITLE = "Make this backup without a passphrase?";
export const PLAIN_BACKUP_CONFIRM = "Make it without a passphrase";
export const PLAIN_BACKUP_BACK = "Add a passphrase";
