// apps/mobile/src/utils/setUpAgain.ts
//
// After a sign-in with a backup code the server asks to set up the authenticator again within
// SET_UP_AGAIN_DAYS (D10 in docs/features/two-factor-recovery-plan.md). The home screen shows a
// notice with "Set up now" (opens the authenticator sheet) until that is done, reading the state
// from GET /api/user/recovery-codes (`setUpAgain`). When the days are over, the sheet opens by
// itself before anything else. Pure (fetch is passed in), so the wording can be tested.

import {
  SET_UP_AGAIN_BUTTON,
  SET_UP_AGAIN_FOUND_PHONE,
  formatSetUpBy,
  setUpAgainText,
  type SetUpAgainStatus,
} from '@firstline/shared/2fa';
import { fetchBackupCodesStatus, type BackupCodesDeps } from './backupCodes';

export interface SetUpAgainCard {
  text: string;
  detail: string;
  button: string;
  overdue: boolean;
}

/** The home screen's notice, or null when nothing is asked. */
export function setUpAgainCard(
  status: SetUpAgainStatus | null | undefined,
  formatDate: (iso: string) => string = formatSetUpBy,
): SetUpAgainCard | null {
  if (!status) return null;
  return {
    text: setUpAgainText(status, formatDate),
    detail: SET_UP_AGAIN_FOUND_PHONE,
    button: SET_UP_AGAIN_BUTTON,
    overdue: status.overdue,
  };
}

/**
 * Open the authenticator sheet without a tap: only when the days are over, once per visit of
 * the home screen, and not over another sheet (the first sign-in's data settings).
 */
export function openSheetAtOnce(
  status: SetUpAgainStatus | null | undefined,
  opts: { openedBefore: boolean; otherSheetShown: boolean },
): boolean {
  return !!status?.overdue && !opts.openedBefore && !opts.otherSheetShown;
}

export type SetUpAgainRead = { ok: true; status: SetUpAgainStatus | null } | { ok: false };

/** Read the state. `ok: false` (offline, older server, signed out) keeps what was shown before. */
export async function loadSetUpAgain(
  apiBase: string,
  authToken: string,
  deps: BackupCodesDeps = {},
): Promise<SetUpAgainRead> {
  const result = await fetchBackupCodesStatus(apiBase, authToken, deps);
  if (!result.ok) return { ok: false };
  return { ok: true, status: result.status.setUpAgain ?? null };
}
