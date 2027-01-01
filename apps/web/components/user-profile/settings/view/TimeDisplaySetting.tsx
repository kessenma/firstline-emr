// apps/web/components/user-profile/settings/view/TimeDisplaySetting.tsx
"use client";
// Time display (Q33): how clock times show on the case lists, on the web and the phone. 12 or
// 24 hour or the device's own habit; in the mission's time zone, this device's, or a home zone.
// The Day view can change this for a while and offers to save it here.
import React, { useMemo, useState } from "react";
import { Clock } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  CLOCK_WORDS,
  ZONE_WORDS,
  deviceZone,
  formatClock,
  wallToInstant,
  type TimePrefs,
} from "@/components/my-cases/dayTimes";
import { useDeviceZone } from "@/components/my-cases/useDeviceZone";
import { prefsFromSettings, settingsFromPrefs } from "@/components/my-cases/useTimePrefs";
import { TIME_FORMATS, TIME_ZONE_MODES } from "@firstline/shared/my-cases";
import { useUserSettings } from "../UserSettingsViewModel";

const CLOCKS = TIME_FORMATS;
const ZONES = TIME_ZONE_MODES;

function allZones(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (list && list.length) return list;
  } catch {
    // Older browsers: fall back to a short list.
  }
  return ["UTC", "Europe/London", "Europe/Berlin", "Asia/Amman", "Africa/Nairobi", "Asia/Kolkata", "America/New_York", "America/Los_Angeles"];
}

/**
 * The line under the choices. Without the browser's zone (server render, hydration) it leaves the
 * zone and the example out, so server and browser write the same text.
 */
export function timeDisplayNote(device: string | null, example: string | null): string {
  if (!device || !example) return "Mission time is the mission's own zone; This device is the zone this browser is set to.";
  return `Mission time is the mission's own zone; This device is ${device}. A case at 09:30 in Amman shows as ${example}.`;
}

export default function TimeDisplaySetting() {
  const { settings, updateSettings, isLoading } = useUserSettings();
  const saved = prefsFromSettings(settings);
  const [pending, setPending] = useState<TimePrefs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = pending ?? saved;
  const zones = useMemo(allZones, []);
  // Null on the server and while the page hydrates: the words and the example below depend on
  // this browser (its zone, and its clock habit for "Automatic"), so they show once it's known.
  const device = useDeviceZone();

  const save = (next: TimePrefs) => {
    if (next.timeZoneMode === "home" && !next.homeTimeZone) next = { ...next, homeTimeZone: device ?? deviceZone() };
    setPending(next);
    setError(null);
    updateSettings(
      { settings: settingsFromPrefs(next) },
      {
        onSettled: () => setPending(null),
        onError: () => setError("Couldn't save how times show. Try again."),
      },
    );
  };

  // A case at 09:30 in Amman, as these choices show it (made-up example).
  const example = useMemo(() => {
    if (!device) return null;
    const instant = wallToInstant("2027-01-27", 9 * 60 + 30, "Asia/Amman");
    const zone = shown.timeZoneMode === "device" ? device : shown.timeZoneMode === "home" && shown.homeTimeZone ? shown.homeTimeZone : "Asia/Amman";
    return formatClock(instant, zone, shown.timeFormat);
  }, [shown.timeFormat, shown.timeZoneMode, shown.homeTimeZone, device]);

  const busy = isLoading || pending !== null;
  return (
    <section id="time-display" aria-labelledby="time-display-heading" className="flex scroll-mt-24 flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <h3 id="time-display-heading" className="flex items-center gap-2 text-lg font-medium">
        <Clock className="h-5 w-5 text-primary" aria-hidden />
        Time display
      </h3>
      <p className="text-sm text-muted-foreground">How times show on the case lists. The Day view can change this for a while and asks before saving it here.</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-medium">Clock</span>
        <ToggleGroup
          label="Clock"
          value={shown.timeFormat}
          options={CLOCKS.map((v) => ({ value: v, label: CLOCK_WORDS[v], disabled: busy }))}
          onValueChange={(clock) => clock !== shown.timeFormat && save({ ...shown, timeFormat: clock })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-medium">Time zone</span>
        <ToggleGroup
          label="Time zone"
          value={shown.timeZoneMode}
          options={ZONES.map((v) => ({ value: v, label: ZONE_WORDS[v], disabled: busy }))}
          onValueChange={(zone) => zone !== shown.timeZoneMode && save({ ...shown, timeZoneMode: zone })}
        />
      </div>
      {shown.timeZoneMode === "home" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium">Home time zone</span>
          <div className="w-64">
            <Select value={shown.homeTimeZone ?? device ?? undefined} onValueChange={(homeZone) => save({ ...shown, homeTimeZone: homeZone })} disabled={busy}>
              <SelectTrigger aria-label="Home time zone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {zones.map((z) => (
                  <SelectItem key={z} value={z}>
                    {z}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        {timeDisplayNote(device, example)}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
