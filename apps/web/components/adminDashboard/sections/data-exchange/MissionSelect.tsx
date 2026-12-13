// apps/web/components/adminDashboard/sections/data-exchange/MissionSelect.tsx
// "Mission for … patients (optional)": the one control a file import and a pull from OpenEMR
// both use (Q55). Only patients the run creates get the mission; patients already in Firstline
// keep theirs (lib/fhir/import/patients.ts importedPatientPlacement).
"use client";

import React from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MissionOption } from "./DataExchangeViewModel";

const NO_MISSION = "none";

export function MissionSelect({
  id,
  label,
  value,
  onChange,
  missions,
  disabled,
}: {
  id: string;
  label: string;
  value: string | null;
  onChange: (missionId: string | null) => void;
  missions: readonly MissionOption[];
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? NO_MISSION}
        onValueChange={(v) => onChange(v === NO_MISSION ? null : v)}
        disabled={disabled}
      >
        <SelectTrigger id={id} className="w-full sm:w-[280px]">
          <SelectValue placeholder="No mission" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_MISSION}>No mission</SelectItem>
          {missions.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {m.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        Only new patients get it; patients already in Firstline keep theirs. Status and priority are set as
        for any new patient.
      </p>
    </div>
  );
}
