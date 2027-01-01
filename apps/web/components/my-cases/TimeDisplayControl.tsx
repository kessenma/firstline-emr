// apps/web/components/my-cases/TimeDisplayControl.tsx
"use client";
//
// The Day view's time control (Q33): 12 or 24 hour, and which zone times show in. A change
// shows at once; when it differs from the person's default, a small popup offers to save it
// as the default and says where to change it later (user settings, Time display).

import Link from "next/link";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { ZONE_WORDS, prefsWords, type TimeZoneMode } from "./dayTimes";
import { TIME_SETTINGS_HREF, type TimePrefsState } from "./useTimePrefs";
import { t as tr } from "@firstline/shared/i18n";

export function TimeDisplayControl({ t, missionZone }: { t: TimePrefsState; missionZone: string | null | undefined }) {
  const { prefs } = t;
  const homeZone = prefs.homeTimeZone ?? t.saved.homeTimeZone;
  const zones: TimeZoneMode[] = homeZone ? ["mission", "device", "home"] : ["mission", "device"];
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <Clock className="h-4 w-4" aria-hidden />
        Times
      </span>
      <ToggleGroup
        label="Clock"
        value={prefs.timeFormat === "auto" ? null : prefs.timeFormat}
        options={[
          { value: "12h", label: "12 h" },
          { value: "24h", label: "24 h" },
        ]}
        onValueChange={(clock) => t.change({ ...prefs, timeFormat: clock })}
      />
      <div className="w-56">
        <Select value={prefs.timeZoneMode === "home" && !homeZone ? "device" : prefs.timeZoneMode} onValueChange={(zone) => t.change({ ...prefs, timeZoneMode: zone as TimeZoneMode, homeTimeZone: homeZone })}>
          <SelectTrigger aria-label="Time zone" className="h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {zones.map((z) => (
              <SelectItem key={z} value={z}>
                {z === "mission" && missionZone ? `${ZONE_WORDS[z]} (${missionZone})` : z === "home" && homeZone ? `${ZONE_WORDS[z]} (${homeZone})` : ZONE_WORDS[z]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <SaveTimeDefaultDialog t={t} />
    </div>
  );
}

/** "Save this as your default?" after a change in a view. */
export function SaveTimeDefaultDialog({ t }: { t: TimePrefsState }) {
  const choice = t.asking;
  return (
    <Dialog open={!!choice} onOpenChange={(o) => !o && t.keepForNow()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Show times this way from now on?</DialogTitle>
          <DialogDescription>{choice ? tr("{choice}.", { choice: prefsWords(choice) }) : ""}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-foreground">
          {"Save it as your default and every list shows times like this. You can change it any time in "}
          <Link href={TIME_SETTINGS_HREF} className="font-medium underline">
            Settings, Time display
          </Link>
          {"."}
        </p>
        <DialogFooter>
          <Button type="button" intent="outline" onClick={t.keepForNow} disabled={t.saving}>
            Only here for now
          </Button>
          <Button type="button" intent="primary" onClick={t.saveDefault} loading={t.saving}>
            Save as my default
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
