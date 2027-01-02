// components/adminDashboard/sections/database-backups/plainBackup.ts
// What the Create Server Backup card says before a backup without a passphrase, and when it asks
// for the extra click. Without a passphrase the server stores the backup as a plain .json file
// in its own file storage (app/api/admin/POST/backups/create-server, under backups/server/).
// The words live in @firstline/shared/backup, so the phone's Database Backups section says the
// same (docs/features/admin-parity, M5b).
export {
  PLAIN_BACKUP_BACK,
  PLAIN_BACKUP_CONFIRM,
  PLAIN_BACKUP_TITLE,
  isPlainBackup,
  plainBackupWarning,
} from "@firstline/shared/backup";
