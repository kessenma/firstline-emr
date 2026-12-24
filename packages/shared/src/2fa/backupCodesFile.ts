// packages/shared/src/2fa/backupCodesFile.ts
// Keeping backup codes (D11 in docs/features/two-factor-recovery-plan.md): the
// phone shares them as a .txt file (so iPhone shows "Save to Files"), the web
// downloads the same file, and both say how else to keep them.

import { formatRecoveryCode } from "./recovery";

export const BACKUP_CODES_FILE_NAME = "backup-codes.txt";

/** Under the codes on the phone. */
export const BACKUP_CODES_SAVE_HINT_PHONE =
  "Save the file, or take a screenshot and add it to Favorites in Photos.";

/** Under the codes on the web. */
export const BACKUP_CODES_SAVE_HINT_WEB = "Save the file, or take a screenshot.";

/** What the file holds: a heading, then one code per line. */
export function backupCodesFileText(codes: readonly string[], account?: string): string {
  const head = account
    ? `Backup codes for two-factor sign-in (${account})`
    : "Backup codes for two-factor sign-in";
  return [head, "Each code works once.", "", ...codes.map(formatRecoveryCode), ""].join("\n");
}
