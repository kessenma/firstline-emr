// apps/web/components/user-profile/twoFactorNotice.ts
// What the profile says after a sign-in with a recovery code. The sign-in
// form sends people to /my-profile?twoFactor=setup (an administrator's
// temporary code) or ?twoFactor=backup&left=N (a backup code).

export interface TwoFactorNotice {
  kind: "setup" | "backup";
  text: string;
}

/** The sign-in form's link to the profile after a recovery code sign-in. */
export function profilePathAfterRecovery(result: { setUpAgain: boolean; remaining: number }): string {
  return result.setUpAgain
    ? "/my-profile?twoFactor=setup"
    : `/my-profile?twoFactor=backup&left=${Math.max(0, Math.floor(result.remaining))}`;
}

export function twoFactorNoticeFromSearch(search: string): TwoFactorNotice | null {
  const params = new URLSearchParams(search);
  const kind = params.get("twoFactor");
  if (kind === "setup") {
    return {
      kind,
      text: "Your two-factor sign-in was reset. Set up your authenticator app again below, then make new backup codes.",
    };
  }
  if (kind === "backup") {
    const left = Number.parseInt(params.get("left") ?? "", 10);
    const count = Number.isFinite(left) && left >= 0 ? left : null;
    const leftText =
      count === null ? "" : count === 1 ? " You have 1 left." : ` You have ${count} left.`;
    return {
      kind,
      text: `You signed in with a backup code.${leftText} If your phone is lost or replaced, set up your authenticator app again and make a new set of codes.`,
    };
  }
  return null;
}
