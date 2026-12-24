// apps/web/components/user-profile/twoFactorNotice.ts
// What the profile says after a sign-in with a recovery code, or when the
// set-up-again banner (components/auth/SetUpAgainBanner.tsx) sends people here:
// - ?twoFactor=setup: an administrator's temporary code (D5).
// - ?twoFactor=backup&left=N[&by=ISO]: a backup code; set up the
//   authenticator again by that time (D10).
// - ?twoFactor=again[&by=ISO]: the banner's "Set up now"; without `by` the
//   days after the backup code are over.
import {
  SET_UP_AGAIN_FOUND_PHONE,
  formatSetUpBy,
  setUpAgainText,
  type RecoveryCodeSignIn,
  type SetUpAgainStatus,
} from "@firstline/shared/2fa";

export interface TwoFactorNotice {
  kind: "setup" | "backup" | "again";
  text: string;
}

/** Sent on window after an authenticator is set up in the profile (the banner checks again). */
export const TWO_FACTOR_CHANGED_EVENT = "firstline:two-factor-changed";

/** The profile address for setting up again (the banner's "Set up now"). */
export function setUpAgainProfilePath(status: SetUpAgainStatus): string {
  return status.overdue
    ? "/my-profile?twoFactor=again"
    : `/my-profile?twoFactor=again&by=${encodeURIComponent(status.setUpBy)}`;
}

/** The sign-in form's link to the profile after a recovery code sign-in. */
export function profilePathAfterRecovery(
  result: Pick<RecoveryCodeSignIn, "setUpAgain" | "remaining"> & Partial<RecoveryCodeSignIn>,
): string {
  const left = Math.max(0, Math.floor(result.remaining));
  if (result.setUpAgain && result.setUpBy) {
    return `/my-profile?twoFactor=backup&left=${left}&by=${encodeURIComponent(result.setUpBy)}`;
  }
  if (result.setUpAgain) {
    return result.kind === "backup" ? "/my-profile?twoFactor=again" : "/my-profile?twoFactor=setup";
  }
  return `/my-profile?twoFactor=backup&left=${left}`;
}

function byFrom(params: URLSearchParams): string | null {
  const by = params.get("by");
  return by && !Number.isNaN(Date.parse(by)) ? by : null;
}

export function twoFactorNoticeFromSearch(
  search: string,
  formatDate: (iso: string) => string = formatSetUpBy,
): TwoFactorNotice | null {
  const params = new URLSearchParams(search);
  const kind = params.get("twoFactor");
  const by = byFrom(params);
  if (kind === "setup") {
    return {
      kind,
      text: "Your two-factor sign-in was reset. Set up your authenticator app again below, then make new backup codes.",
    };
  }
  if (kind === "again") {
    const status: SetUpAgainStatus = by
      ? { setUpBy: by, overdue: false }
      : { setUpBy: "", overdue: true };
    return {
      kind,
      text: `${setUpAgainText(status, formatDate)} ${SET_UP_AGAIN_FOUND_PHONE}`,
    };
  }
  if (kind === "backup") {
    const left = Number.parseInt(params.get("left") ?? "", 10);
    const count = Number.isFinite(left) && left >= 0 ? left : null;
    const leftText =
      count === null ? "" : count === 1 ? " You have 1 left." : ` You have ${count} left.`;
    const next = by
      ? ` Set up your authenticator app again by ${formatDate(by)}, and make a new set of codes.`
      : " If your phone is lost or replaced, set up your authenticator app again and make a new set of codes.";
    return {
      kind,
      text: `You signed in with a backup code.${leftText}${next}`,
    };
  }
  return null;
}
