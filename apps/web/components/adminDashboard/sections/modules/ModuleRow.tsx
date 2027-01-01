// apps/web/components/adminDashboard/sections/modules/ModuleRow.tsx
//
// One module in Admin → Modules: its name, what it shows to staff, who switched it last, and the
// switch. Laid out like a Beta feature's row (beta-features/BetaFeatureRow.tsx) and greyscale. A
// Beta module (the anesthesia record) has no switch here: one switch, one place, so the row
// says where it is switched and offers a way there. On a demo the switch is shown and locked.
//
// Kept apart from the view and its view model so it can be drawn with made-up values.
"use client"

import { Loader2 } from "lucide-react"
import { betaBadgeLabelFor, betaNoteFor } from "@firstline/shared/beta-features"
import { betaModuleLine, moduleChangeLine, type ModuleSwitchState } from "@firstline/shared/modules"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { DEMO_SECTION_NOTE } from "@/lib/demo/adminSections"

/** "3 Jan 2027, 14:05" in the viewer's own clock. */
export function formatWhen(iso: string): string {
  const when = new Date(iso)
  const date = when.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
  const time = when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  return `${date}, ${time}`
}

/** The small greyscale Beta mark, the same look as the Beta features section's badge. */
function BetaMark({ moduleKey }: { moduleKey: string }) {
  const note = betaNoteFor(moduleKey)
  return (
    <span
      data-beta-badge
      title={note ?? undefined}
      className="inline-flex shrink-0 items-center rounded-full border border-foreground/40 bg-muted px-2 py-0.5 text-xs font-semibold text-foreground"
    >
      {betaBadgeLabelFor(moduleKey)}
    </span>
  )
}

export function ModuleRow({
  module: m,
  demo,
  waiting,
  onChange,
  onOpenBeta,
}: {
  module: ModuleSwitchState
  /** True on a demo server: the switch is shown and can't be moved. */
  demo: boolean
  waiting: boolean
  onChange: (enabled: boolean) => void
  /** Opens Beta features (for a Beta module's row). */
  onOpenBeta?: () => void
}) {
  // A switch that is on while a module it needs is off (the anesthesia record with surgery off).
  const heldOff = m.enabled && !m.on
  return (
    <div
      className="flex items-start justify-between gap-4 rounded-lg border border-border p-4"
      data-module={m.key}
      data-module-on={m.on ? "yes" : "no"}
      data-module-locked={demo ? "yes" : undefined}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2" data-module-name>
          <span className="text-sm font-medium text-foreground">{m.title}</span>
          {m.beta && <BetaMark moduleKey={m.key} />}
        </span>
        <span className="text-sm text-muted-foreground">{m.description}</span>
        {m.beta ? (
          <span className="text-xs text-muted-foreground" data-module-beta-line>
            {betaModuleLine(m)}
          </span>
        ) : demo ? (
          <span className="text-xs font-medium text-foreground" data-module-demo-line>
            {DEMO_SECTION_NOTE}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground" data-module-changed>
            {moduleChangeLine(m, formatWhen)}
          </span>
        )}
        {heldOff && (
          <span className="text-xs font-medium text-foreground" data-module-held-off>
            Counts as off while a module it needs is off.
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-1">
        {waiting && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Switching" />}
        <span className="text-xs text-muted-foreground" data-module-state>
          {m.on ? "On" : "Off"}
        </span>
        {m.beta ? (
          onOpenBeta && (
            <Button type="button" intent="outline" size="sm" onClick={onOpenBeta}>
              Beta features
            </Button>
          )
        ) : (
          <Switch
            checked={m.enabled}
            disabled={waiting || demo}
            aria-label={`${m.title}: ${m.enabled ? "on" : "off"}`}
            onCheckedChange={onChange}
          />
        )}
      </div>
    </div>
  )
}
