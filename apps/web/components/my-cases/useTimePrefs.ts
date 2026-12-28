// apps/web/components/my-cases/useTimePrefs.ts
"use client";
//
// How the viewer wants times shown (Q33): their saved default from user settings (`timeFormat`,
// `timeZoneMode`, `homeTimeZone`, contract "How times show"), and a choice made in a view for
// this browser tab only. When a view's choice differs from the default, the view asks once
// whether to save it as the default (TimeDisplayControl's popup).

import { useCallback, useMemo, useState } from "react";
import { timeFormatOf, timeZoneModeOf } from "@firstline/shared/my-cases";
import { useToast } from "@/components/hooks/useToast";
import { useUserSettings } from "@/components/user-profile/settings/UserSettingsViewModel";
import { samePrefs, type TimePrefs } from "./dayTimes";

const SESSION_KEY = "fl_time_prefs_view";

/** Where people change their default (the settings card's anchor). */
export const TIME_SETTINGS_HREF = "/my-profile#time-display";

/** The saved default from a user settings row (unknown values fall back to the defaults). */
export function prefsFromSettings(settings: { timeFormat?: unknown; timeZoneMode?: unknown; homeTimeZone?: unknown } | null | undefined): TimePrefs {
  const home = settings?.homeTimeZone;
  return {
    timeFormat: timeFormatOf(settings?.timeFormat),
    timeZoneMode: timeZoneModeOf(settings?.timeZoneMode),
    homeTimeZone: typeof home === "string" && home ? home : null,
  };
}

/** The PATCH body's `settings` for a choice. */
export const settingsFromPrefs = (p: TimePrefs): TimePrefs => ({ timeFormat: p.timeFormat, timeZoneMode: p.timeZoneMode, homeTimeZone: p.homeTimeZone });

function readSession(): TimePrefs | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    return raw ? prefsFromSettings(JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function writeSession(p: TimePrefs | null) {
  try {
    if (p) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(settingsFromPrefs(p)));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Not kept: the choice lasts until the page reloads.
  }
}

export function useTimePrefs() {
  const { settings, updateSettings, isLoading } = useUserSettings();
  const { setToast } = useToast();
  const saved = useMemo(() => prefsFromSettings(settings), [settings]);
  const [override, setOverride] = useState<TimePrefs | null>(() => (typeof window === "undefined" ? null : readSession()));
  const [asking, setAsking] = useState<TimePrefs | null>(null);
  const [saving, setSaving] = useState(false);
  const prefs = override ?? saved;

  /** A choice made in a view: shown at once, and the save-as-default question when it differs. */
  const change = useCallback(
    (next: TimePrefs) => {
      setOverride(next);
      writeSession(next);
      setAsking(samePrefs(next, saved) ? null : next);
    },
    [saved],
  );

  const saveDefault = useCallback(() => {
    const next = asking ?? override;
    if (!next) return;
    setSaving(true);
    updateSettings(
      { settings: settingsFromPrefs(next) },
      {
        onSuccess: () => {
          setOverride(null);
          writeSession(null);
          setAsking(null);
          setToast({ title: "Saved as your default", description: "Change it any time in Settings, Time display.", variant: "success" });
        },
        onError: () => setToast({ title: "Couldn't save your default", description: "This view keeps your choice. Try again from Settings.", variant: "destructive" }),
        onSettled: () => setSaving(false),
      },
    );
  }, [asking, override, updateSettings, setToast]);

  const keepForNow = useCallback(() => setAsking(null), []);

  return { prefs, saved, loading: isLoading, asking, saving, change, saveDefault, keepForNow };
}

export type TimePrefsState = ReturnType<typeof useTimePrefs>;
