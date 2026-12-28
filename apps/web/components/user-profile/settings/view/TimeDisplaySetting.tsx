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
  type ClockStyle,
  type TimePrefs,
  type ZoneChoice,
} from "@/components/my-cases/dayTimes";
import { prefsFromSettings, settingsFromPrefs } from "@/components/my-cases/useTimePrefs";
import { useUserSettings } from "../UserSettingsViewModel";

const CLOCKS: ClockStyle[] = ["auto", "12", "24"];
const ZONES: ZoneChoice[] = ["mission", "device", "home"];

function allZones(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (list && list.length) return list;
  } catch {
    // Older browsers: fall back to a short list.
  }
  return ["UTC", "Europe/London", "Europe/Berlin", "Asia/Amman", "Africa/Nairobi", "Asia/Kolkata", "America/New_York", "America/Los_Angeles"];
}

export default function TimeDisplaySetting() {
  const { settings, updateSettings, isLoading } = useUserSettings();
  const saved = prefsFromSettings(settings as unknown as Record<string, unknown>);
  const [pending, setPending] = useState<TimePrefs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = pending ?? saved;
  const zones = useMemo(allZones, []);
  const device = deviceZone();

  const save = (next: TimePrefs) => {
    if (next.zone === "home" && !next.homeZone) next = { ...next, homeZone: device };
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
    const instant = wallToInstant("2027-01-27", 9 * 60 + 30, "Asia/Amman");
    const zone = shown.zone === "device" ? device : shown.zone === "home" && shown.homeZone ? shown.homeZone : "Asia/Amman";
    return formatClock(instant, zone, shown.clock);
  }, [shown.clock, shown.zone, shown.homeZone, device]);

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
          value={shown.clock}
          options={CLOCKS.map((v) => ({ value: v, label: CLOCK_WORDS[v], disabled: busy }))}
          onValueChange={(clock) => clock !== shown.clock && save({ ...shown, clock })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-medium">Time zone</span>
        <ToggleGroup
          label="Time zone"
          value={shown.zone}
          options={ZONES.map((v) => ({ value: v, label: ZONE_WORDS[v], disabled: busy }))}
          onValueChange={(zone) => zone !== shown.zone && save({ ...shown, zone })}
        />
      </div>
      {shown.zone === "home" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium">Home time zone</span>
          <div className="w-64">
            <Select value={shown.homeZone ?? device} onValueChange={(homeZone) => save({ ...shown, homeZone })} disabled={busy}>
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
        {`Mission time is the mission's own zone; This device is ${device}. A case at 09:30 in Amman shows as ${example}.`}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
