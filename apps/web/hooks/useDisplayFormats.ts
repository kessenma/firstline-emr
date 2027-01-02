// apps/web/hooks/useDisplayFormats.ts
"use client";
// The signed-in person's display formats (docs/features/languages README D21): how clinical
// numbers, dates and times are shown to them. Stored with the account (`user_settings`), like
// the units; the browser keeps a copy in the cookie `fl_formats` so the server draws the first
// HTML of each page with them. After a change the page is drawn again from the server
// (router.refresh), which keeps what is open and typed.
import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUserSettings } from "@/components/user-profile/settings/UserSettingsViewModel";
import {
  FORMATS_COOKIE,
  FORMATS_COOKIE_MAX_AGE_S,
  formatsCookieValue,
  formatsFromSettings,
  type PersonFormats,
} from "@/lib/i18n/formatsCookie";

function cookieValueNow(): string | null {
  if (typeof document === "undefined") return null;
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${FORMATS_COOKIE}=`));
  return hit ? decodeURIComponent(hit.slice(FORMATS_COOKIE.length + 1)) : null;
}

/** Writes the cookie; true when it changed. No cookie counts as the defaults. */
export function writeFormatsCookie(f: PersonFormats): boolean {
  const value = formatsCookieValue(f);
  const now = cookieValueNow();
  if (now === value) return false;
  if (now === null && value === formatsCookieValue(formatsFromSettings(null))) return false;
  document.cookie = `${FORMATS_COOKIE}=${encodeURIComponent(value)}; path=/; max-age=${FORMATS_COOKIE_MAX_AGE_S}; samesite=lax`;
  return true;
}

export function useDisplayFormats(): {
  formats: PersonFormats;
  setFormats: (next: Partial<PersonFormats>, opts?: { onError?: (e: unknown) => void }) => void;
  isLoading: boolean;
} {
  const router = useRouter();
  const { settings, updateSettings, isLoading } = useUserSettings();
  const formats = formatsFromSettings(settings);
  const setFormats = useCallback(
    (next: Partial<PersonFormats>, opts?: { onError?: (e: unknown) => void }) => {
      const merged = { ...formats, ...next };
      updateSettings(
        { settings: { numberFormat: merged.number, dateFormat: merged.date, timeFormat: merged.time } },
        {
          onError: opts?.onError,
          onSuccess: () => {
            if (writeFormatsCookie(merged)) router.refresh();
          },
        },
      );
    },
    [formats, updateSettings, router],
  );
  return { formats, setFormats, isLoading };
}

/**
 * Keeps the cookie in step with the account: a change made on another device or the phone
 * reaches this browser when its settings load. Draws nothing.
 */
export function FormatsCookieSync(): null {
  const router = useRouter();
  const { settings, isLoading } = useUserSettings();
  const value = settings ? formatsCookieValue(formatsFromSettings(settings)) : null;
  useEffect(() => {
    if (isLoading || !settings || value === null) return;
    if (writeFormatsCookie(formatsFromSettings(settings))) router.refresh();
    // `value` stands for the three settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, value]);
  return null;
}
