// apps/web/components/user-profile/settings/view/UnitsSetting.tsx
"use client";
// The person's units for heights, weights and temperatures (Q74). Every chart, form and the PDF
// show values in these units; every entry field starts in them and has its own toggle. Values
// stay stored as entered, so changing this never changes a record.
import React, { useEffect, useState } from "react";
import { Ruler } from "lucide-react";
import { UNIT_SYSTEMS, UNIT_SYSTEM_LABELS, type UnitSystem } from "@firstline/shared/visits";
import { useUnitSystem } from "@/hooks/useUnitSystem";
import { UnitToggle } from "@/components/units/UnitToggle";

export default function UnitsSetting() {
  const { unitSystem, setUnitSystem, isLoading } = useUnitSystem();
  const [pending, setPending] = useState<UnitSystem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = pending ?? unitSystem;

  // Drop the optimistic choice once the saved settings say the same.
  useEffect(() => {
    if (pending !== null && pending === unitSystem) setPending(null);
  }, [pending, unitSystem]);

  return (
    <section
      aria-labelledby="units-setting-heading"
      className="mt-4 flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="units-setting-heading" className="flex items-center gap-2 text-lg font-medium">
          <Ruler className="h-5 w-5 text-primary" aria-hidden />
          Units
        </h3>
        <UnitToggle
          units={UNIT_SYSTEMS}
          value={shown}
          label="Units"
          disabled={isLoading || pending !== null}
          labelFor={(u) => UNIT_SYSTEM_LABELS[u as UnitSystem]}
          onChange={(u) => {
            const next = u as UnitSystem;
            setPending(next);
            setError(null);
            setUnitSystem(next, {
              onError: () => {
                setPending(null);
                setError("Couldn't save your units. Try again.");
              },
            });
          }}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Heights, weights and temperatures are shown in these units, and forms start in them. Each
        field still has its own switch. Values are kept as they were entered; a converted value
        shows the original when you hover over it or tap it.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

