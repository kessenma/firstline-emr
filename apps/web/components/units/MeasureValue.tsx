// apps/web/components/units/MeasureValue.tsx
"use client";
// A stored height, weight or temperature as the viewer reads it (Q74): in their units, with the
// value as entered on hover, and on tap (tap again to go back). Values in the viewer's own units
// show as they are. `displayMeasure` (packages/shared visits/units.ts) holds the rules.
import React, { useState } from "react";
import { displayMeasure, type UnitSystem } from "@firstline/shared/visits";
import { Clinical } from "@firstline/shared/i18n/react";
import { cn } from "@/utils/classNames";

export function MeasureValue({
  value,
  unit,
  system,
  fallback,
  className,
}: {
  value: number;
  unit: string | null | undefined;
  system: UnitSystem;
  /** Shown for units the helper doesn't convert. */
  fallback?: string;
  className?: string;
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const d = displayMeasure(value, unit, system);
  // The number and its unit are one left-to-right run in every language.
  if (!d) {
    return (
      <span className={className}>
        <Clinical>{fallback ?? `${value}${unit ? ` ${unit}` : ""}`}</Clinical>
      </span>
    );
  }
  if (!d.converted) {
    return (
      <span className={className}>
        <Clinical>{d.text}</Clinical>
      </span>
    );
  }
  return (
    <button
      type="button"
      title={`Entered as ${d.original}`}
      aria-label={showOriginal ? `${d.original}, as entered` : `${d.text}, entered as ${d.original}`}
      onClick={(e) => {
        e.stopPropagation();
        setShowOriginal((s) => !s);
      }}
      className={cn(
        "cursor-help bg-transparent p-0 text-left font-inherit underline decoration-dotted decoration-muted-foreground underline-offset-4",
        className,
      )}
      data-converted="true"
    >
      {showOriginal ? `${d.original} (as entered)` : <Clinical>{d.text}</Clinical>}
    </button>
  );
}

export default MeasureValue;
