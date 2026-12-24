// apps/mobile/src/utils/backupCodesFile.ts
//
// Keeping backup codes as a file (D11 in docs/features/two-factor-recovery-plan.md): the codes
// go into a .txt file in the app's temporary folder, then
// - iPhone: the share sheet with the file, so "Save to Files" shows;
// - Android: a copy in Downloads (MediaStore);
// and when that fails, the share sheet with the text. The file is removed afterwards. Pure: the
// native parts are passed in (BackupCodesSection), so the steps can be tested.

import { BACKUP_CODES_FILE_NAME, backupCodesFileText } from '@firstline/shared/2fa';

export interface SaveFileDeps {
  platform: string;
  tempDir: string;
  writeFile: (path: string, text: string) => Promise<void>;
  removeFile: (path: string) => Promise<void>;
  /** iPhone: the share sheet with this file. */
  shareFile: (path: string) => Promise<void>;
  /** Android: copy the file into Downloads under this name. */
  saveToDownloads: (path: string, name: string) => Promise<void>;
  /** Fallback: the share sheet with the text. */
  shareText: (text: string) => Promise<void>;
}

/** How the codes left the app: a file in the share sheet, a file in Downloads, or as text. */
export type SaveFileOutcome = 'shared' | 'downloads' | 'text';

export const SAVED_TO_DOWNLOADS = `Saved to Downloads as ${BACKUP_CODES_FILE_NAME}.`;

export function tempFilePath(tempDir: string): string {
  return `${tempDir.replace(/\/+$/, '')}/${BACKUP_CODES_FILE_NAME}`;
}

export async function saveBackupCodesFile(
  codes: readonly string[],
  account: string | undefined,
  deps: SaveFileDeps,
): Promise<SaveFileOutcome> {
  const text = backupCodesFileText(codes, account);
  const path = tempFilePath(deps.tempDir);
  let written = false;
  try {
    await deps.writeFile(path, text);
    written = true;
    if (deps.platform === 'ios') {
      await deps.shareFile(path);
      return 'shared';
    }
    await deps.saveToDownloads(path, BACKUP_CODES_FILE_NAME);
    return 'downloads';
  } catch {
    await deps.shareText(text);
    return 'text';
  } finally {
    // The share sheet is closed by now (the promise settles when it is dismissed).
    if (written) await deps.removeFile(path).catch(() => {});
  }
}
