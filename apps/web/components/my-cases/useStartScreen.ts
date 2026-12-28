// apps/web/components/my-cases/useStartScreen.ts
"use client";
//
// The Start screen setting (D14, user_settings.start_screen): `my_cases` opens My cases after
// signing in; `dashboard` keeps the web's usual landing page. Checked once per browser tab
// session, so Home stays reachable afterwards.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUserSettings } from "@/components/user-profile/settings/UserSettingsViewModel";

const DONE_KEY = "fl_start_screen_done";

export function startScreenPath(startScreen: unknown): string | null {
  return startScreen === "my_cases" ? "/my-cases" : null;
}

export function useStartScreen(): void {
  const router = useRouter();
  const { settings, isLoading } = useUserSettings();
  useEffect(() => {
    if (isLoading || !settings?.id) return;
    let done = false;
    try {
      done = window.sessionStorage.getItem(DONE_KEY) === "1";
      window.sessionStorage.setItem(DONE_KEY, "1");
    } catch {
      done = true;
    }
    const path = startScreenPath(settings.startScreen);
    if (!done && path) router.replace(path);
  }, [isLoading, settings?.id, settings?.startScreen, router]);
}
