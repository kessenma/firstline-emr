// apps/web/components/auth/SetUpAgainBanner.tsx
"use client";

// After a sign-in with a backup code (D10 in
// docs/features/two-factor-recovery-plan.md): a line across the top of every
// signed-in page, "Set up your authenticator again by <date>." with "Set up
// now", until the person sets it up (or signs in with the authenticator or a
// passkey again). When the days are over, every page goes to the profile's
// two-factor part first. The state comes from GET /api/user/recovery-codes
// (`setUpAgain`), read on each page change and after a setup in the profile.

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { ShieldAlert } from "lucide-react";
import {
  SET_UP_AGAIN_BUTTON,
  parseSetUpAgainStatus,
  setUpAgainText,
  type SetUpAgainStatus,
} from "@firstline/shared/2fa";
import { buttonVariants } from "@/components/ui/button";
import { isPatientRoute } from "@/components/org/patientRoutes";
import {
  TWO_FACTOR_CHANGED_EVENT,
  setUpAgainProfilePath,
} from "@/components/user-profile/twoFactorNotice";

const PROFILE_PATH = "/my-profile";

export function SetUpAgainBanner() {
  const { status } = useSession();
  const pathname = usePathname() ?? "";
  const [state, setState] = useState<SetUpAgainStatus | null>(null);
  // The profile already shows the same notice when opened from a link.
  const [profileNotice, setProfileNotice] = useState(false);
  const [checks, setChecks] = useState(0);

  const skip =
    status !== "authenticated" ||
    isPatientRoute(pathname) ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/oidc");

  useEffect(() => {
    const recheck = () => setChecks((n) => n + 1);
    window.addEventListener(TWO_FACTOR_CHANGED_EVENT, recheck);
    return () => window.removeEventListener(TWO_FACTOR_CHANGED_EVENT, recheck);
  }, []);

  useEffect(() => {
    setProfileNotice(
      pathname === PROFILE_PATH && new URLSearchParams(window.location.search).has("twoFactor"),
    );
    if (skip) {
      setState(null);
      return;
    }
    let cancelled = false;
    fetch("/api/user/recovery-codes")
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!cancelled) setState(parseSetUpAgainStatus(body?.setUpAgain));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [skip, pathname, checks]);

  // The days are over: set up first (Q6), like after a temporary code.
  useEffect(() => {
    if (state?.overdue && pathname !== PROFILE_PATH) {
      window.location.replace(setUpAgainProfilePath(state));
    }
  }, [state, pathname]);

  if (skip || !state || profileNotice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-set-up-again={state.overdue ? "overdue" : "open"}
      className="sticky top-0 z-[60] flex w-full flex-wrap items-center justify-center gap-3 border-b border-primary/30 bg-primary/10 px-3 py-2 text-center text-sm text-foreground"
    >
      <ShieldAlert className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <span>{setUpAgainText(state)}</span>
      {/* A full page load, so the profile opens its two-factor part. */}
      <a href={setUpAgainProfilePath(state)} className={`${buttonVariants({ size: "sm" })} text-sm`}>
        {SET_UP_AGAIN_BUTTON}
      </a>
    </div>
  );
}
