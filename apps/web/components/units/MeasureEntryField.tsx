// apps/web/components/units/MeasureEntryField.tsx
"use client";
// A height, weight or temperature field with its unit toggle (Q74). It starts in the person's
// units (the caller builds the entry with `emptyMeasureEntry(kind, system)`); flipping the toggle
// converts the number typed so far. Heights in "ft/in" take two numbers and are stored as total
// inches. The value is saved in whichever unit the toggle shows (`readMeasureEntry`).
import React from "react";
import {
  ENTRY_UNITS,
  FEET_INCHES,
  switchEntryUnit,
  type MeasureEntry,
  type MeasureKind,
} from "@firstline/shared/visits";
import { Input } from "@/components/ui/input";
import { ClinicalRow } from "@/components/i18n/ClinicalRow";
import { UnitToggle } from "./UnitToggle";

export function MeasureEntryField({
  id,
  label,
  kind,
  entry,
  onChange,
  units,
  disabled,
  autoFocus,
}: {
  id: string;
  /** What is measured ("Height"): names the inputs and the toggle. */
  label: string;
  kind: MeasureKind;
  entry: MeasureEntry;
  onChange: (next: MeasureEntry) => void;
  /** Toggle choices; defaults to `ENTRY_UNITS[kind]`. A stored unit not in the list is added. */
  units?: readonly string[];
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const base = units ?? ENTRY_UNITS[kind];
  const choices = entry.unit && !base.includes(entry.unit) ? [...base, entry.unit] : base;
  return (
    <ClinicalRow className="flex flex-wrap items-center gap-2">
      {entry.unit === FEET_INCHES ? (
        <>
          <div className="flex items-center gap-1">
            <div className="w-16">
              <Input
                id={id}
                inputMode="decimal"
                aria-label={`${label} feet`}
                value={entry.feet ?? ""}
                disabled={disabled}
                autoFocus={autoFocus}
                onChange={(e) => onChange({ ...entry, feet: e.target.value })}
              />
            </div>
            <span className="text-sm text-muted-foreground">ft</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-16">
              <Input
                id={`${id}-inches`}
                inputMode="decimal"
                aria-label={`${label} inches`}
                value={entry.inches ?? ""}
                disabled={disabled}
                onChange={(e) => onChange({ ...entry, inches: e.target.value })}
              />
            </div>
            <span className="text-sm text-muted-foreground">in</span>
          </div>
        </>
      ) : (
        <div className="w-28">
          <Input
            id={id}
            inputMode="decimal"
            aria-label={label}
            value={entry.value}
            disabled={disabled}
            autoFocus={autoFocus}
            onChange={(e) => onChange({ ...entry, value: e.target.value })}
          />
        </div>
      )}
      <UnitToggle
        units={choices}
        value={entry.unit}
        label={label}
        disabled={disabled}
        onChange={(unit) => onChange(switchEntryUnit(entry, unit))}
      />
    </ClinicalRow>
  );
}

export default MeasureEntryField;
