// apps/web/components/units/UnitToggle.tsx
"use client";
// The small segmented switch beside a height, weight or temperature field (Q74). Flipping it
// converts what was typed (switchEntryUnit), so every field doubles as a converter.
import React from "react";
import { entryUnitLabel } from "@firstline/shared/visits";
import { cn } from "@/utils/classNames";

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
    <div
      role="group"
      aria-label={`${label} unit`}
      className={cn("inline-flex shrink-0 overflow-hidden rounded-md border border-input", className)}
    >
      {units.map((u, i) => {
        const on = u === value;
        return (
          <button
            key={u}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => {
              if (!on) onChange(u);
            }}
            className={cn(
              "h-9 px-2.5 text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
              i > 0 && "border-l border-input",
              on ? "bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-accent/40",
            )}
          >
            {labelFor(u)}
          </button>
        );
      })}
    </div>
  );
}

export default UnitToggle;
