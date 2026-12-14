// apps/web/components/units/MeasureValue.tsx
"use client";
// A stored height, weight or temperature as the viewer reads it (Q74): in their units, with the
// value as entered on hover, and on tap (tap again to go back). Values in the viewer's own units
// show as they are. `displayMeasure` (packages/shared visits/units.ts) holds the rules.
import React, { useState } from "react";
import { displayMeasure, type UnitSystem } from "@firstline/shared/visits";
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
  if (!d) return <span className={className}>{fallback ?? `${value}${unit ? ` ${unit}` : ""}`}</span>;
  if (!d.converted) return <span className={className}>{d.text}</span>;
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
      {showOriginal ? `${d.original} (as entered)` : d.text}
    </button>
  );
}

export default MeasureValue;
