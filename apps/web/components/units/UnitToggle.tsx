// apps/web/components/units/UnitToggle.tsx
"use client";
// The small segmented switch beside a height, weight or temperature field (Q74). Flipping it
// converts what was typed (switchEntryUnit), so every field doubles as a converter.
import React from "react";
import { entryUnitLabel } from "@firstline/shared/visits";
import { cn } from "@/utils/classNames";
import { ToggleGroup } from "@/components/ui/toggle-group";

export function UnitToggle({
  units,
  value,
  onChange,
  label,
  disabled,
  labelFor = entryUnitLabel,
  className,
}: {
  units: readonly string[];
  value: string;
  onChange: (unit: string) => void;
  /** What is measured ("Weight"): the group is named "<label> unit". */
  label: string;
  disabled?: boolean;
  labelFor?: (unit: string) => string;
  className?: string;
}) {
  return (
    <ToggleGroup
      label={`${label} unit`}
      value={value}
      onValueChange={(u) => {
        if (u !== value) onChange(u);
      }}
      options={units.map((u) => ({ value: u, label: labelFor(u), disabled }))}
      className={cn("shrink-0", className)}
    />
  );
}

export default UnitToggle;
